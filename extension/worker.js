import {connectGuopin} from "./guopin.js";
import {connectLinkedIn} from "./linkedin.js";
import { salaryEligibility } from "./salary.js";
import { searches, searchUrl, newest, selectBatch } from "./search.js";
import { scan } from "./scan.js";
const root = "https://mypage.r-agent.com";
let busy = false;
async function read(id, expected) {
  const [frame] = await chrome.scripting.executeScript({
    target: { tabId: id },
    func: scan,
    args: [expected],
  });
  return frame.result;
}
// Retry only tab creation for read-only scans. Never retry an application.
async function createSearchTab(options) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await chrome.tabs.create(options);
    } catch (e) {
      if (
        attempt >= 4 ||
        !/Tabs cannot be edited right now|dragging a tab/i.test(e.message)
      )
        throw e;
      await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
    }
  }
}
export async function collect(progress, full = false, conditions = {}) {
  const memberships = new Map();
  const groups = [],
    errors = [];
  for (let i = 0; i < searches.length; i++) {
    const [keyword] = searches[i];
    progress({
      progress:
        (full ? "全量搜索 " : "按新着顺搜索 ") +
        (i + 1) +
        "/" +
        searches.length +
        " · " +
        keyword,
    });
    let tab;
    try {
      tab = await createSearchTab({
        url: searchUrl(searches[i], conditions),
        active: false,
      });
      let rows;
      for (let attempt = 0; attempt < 16; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        const live = await chrome.tabs.get(tab.id);
        if (live.status !== "complete") continue;
        if (!live.url?.startsWith(root + "/job_search?"))
          throw Error("请检查 R-Agent 登录或验证提示");
        const [sort] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: newest,
        });
        if (!sort.result) continue;
        rows = await read(tab.id, "list");
        if (
          rows?.length ||
          (rows?.length === 0 &&
            (
              await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                func: () =>
                  /(?:^|\n)0\s*件|該当する求人がありません/.test(
                    document.body.innerText,
                  ),
              })
            )[0].result)
        )
          break;
        rows = null;
      }
      if (!rows)
        throw Error(keyword + " 未能确认新着结果，请检查登录、排序或页面布局");
      // Only the daily incremental scan may stop at the first older page.
      while (rows.length && (full || rows.every((r) => r.isNew))) {
        const [more] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => {
            if (location.pathname !== "/job_search") return false;
            const button = [...document.querySelectorAll("button")].find(
              (b) => b.innerText.trim() === "さらに表示する",
            );
            if (!button) return false;
            button.click();
            return true;
          },
        });
        if (!more.result) break;
        progress({ progress: keyword + " · 继续加载岗位" });
        const size = rows.length;
        for (let wait = 0; wait < 10 && rows.length === size; wait++) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
          rows = await read(tab.id, "list");
        }
        if (!rows || rows.length <= size)
          throw Error(keyword + " 加载更多失败，未完成");
      }
      for (const { platform_id } of rows) {
        if (!memberships.has(platform_id)) memberships.set(platform_id, new Set());
        memberships.get(platform_id).add(i + 1);
      }
      groups.push(full ? rows : rows.filter((r) => r.isNew));
    } catch (e) {
      errors.push(keyword + " " + e.message);
    } finally {
      if (tab) {
        const live = await chrome.tabs.get(tab.id).catch(() => null);
        if (live && !live.active && live.url?.startsWith(root + "/job_search?"))
          await chrome.tabs.remove(tab.id).catch(() => {});
      }
    }
  }
  const fresh = new Set(
    groups
      .flat()
      .filter((r) => r.isNew)
      .map((r) => r.platform_id),
  );
  const unique = selectBatch(groups, []).map((r) => ({
    ...r,
    precisionGroups: [...memberships.get(r.platform_id)],
    isNew: fresh.has(r.platform_id),
  }));
  const pending = unique.filter(
    (row) => salaryEligibility(row.salary) !== "exclude",
  );
  const results = [];
  for (const [index, row] of pending.entries()) {
    progress({
      progress: "核对详情 " + (index + 1) + "/" + pending.length,
    });

    let tab;
    try {
      tab = await createSearchTab({ url: row.job_link, active: false });
      let detail;
      for (let i = 0; i < 12; i++) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        const current = await chrome.tabs.get(tab.id);
        if (current.status !== "complete") continue;
        if (!current.url?.startsWith(root + "/joboffers/"))
          throw Error("请检查登录或验证提示");
        detail = await read(tab.id, row.platform_id);
        if (detail) break;
      }
      if (!detail) throw Error("未识别详情");
      results.push({ ...row, ...detail });
    } catch (e) {
      errors.push(row.platform_id + " " + e.message);
      results.push({ ...row, observed: "review" });
    } finally {
      if (tab) {
        const current = await chrome.tabs.get(tab.id).catch(() => null);
        if (
          current &&
          !current.active &&
          current.url?.startsWith(root + "/joboffers/")
        )
          await chrome.tabs.remove(tab.id).catch(() => {});
      }
    }
  }
  return {
    full,
    rows: results,
    errors,
    groups: groups.length,
    total: searches.length,
    salaryExcluded: unique.length - pending.length,
  };
}
const day = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
const app = "http://127.0.0.1:5174";
let progress = "";
const filterVersion = "precision-v1";

async function run(full, conditions) {
  if (busy) return;
  busy = true;
  const date = day();
  try {
    progress = "正在搜索";
    const data = await collect((msg) => {
      progress = msg.progress;
    }, full, conditions);
    if (full || date === day())
      await chrome.storage.local.set({
        snapshot: {
          ...data,
          filterVersion,
          date: day(),
          started: date,
          time: Date.now(),
        },
      });
  } finally {
    progress = "";
    busy = false;
  }
}
// Remove the old daily timer on upgrade. Only explicit refresh messages start scans.
chrome.alarms.clear?.("daily");
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.origin !== app || sender.frameId !== 0) return;
  if (msg.type === "refresh" || msg.type === "refresh-new") {
    run(msg.type === "refresh", msg.conditions);
    reply({ progress: progress || "正在连接" });
    return;
  }
  if (msg.type !== "status") return;
  chrome.storage.local.get("snapshot").then(({ snapshot }) => {
    if (snapshot && snapshot.filterVersion !== filterVersion) chrome.storage.local.remove("snapshot");
    reply({
      manualOnly: true,
      conditionSearch: true,
      historyCheck: true,
      graduateOnly: true,
      supportsFull: true,
      total: searches.length,
      progress,
      snapshot:
        !progress &&
        snapshot?.filterVersion === filterVersion &&
        snapshot.total === searches.length &&
        snapshot?.date === day() &&
        snapshot.time !== msg.time
          ? snapshot
          : null,
    });
  });
  return true;
});

// Read one existing offer per request. Never invoke the application workflow.
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type !== "history-check" || ![app,"http://127.0.0.1:5173"].includes(sender.origin) || sender.frameId !== 0) return;
  const id = String(msg.id);
  if (!/^\d+$/.test(id) || busy) { reply({error:"busy"}); return; }
  busy = true;
  (async () => {
    let tab;
    try {
      tab = await createSearchTab({url:root+"/joboffers/"+id+"?job_referral=jobSearch",active:false});
      for (let n=0;n<25;n++) {
        await new Promise(resolve=>setTimeout(resolve,800));
        const live = await chrome.tabs.get(tab.id);
        if (live.status !== "complete") continue;
        if (!live.url?.startsWith(root+"/joboffers/"+id)) return {error:"login"};
        const row = await read(tab.id,id);
        if (row) return {...row,id};
      }
      return {error:"unavailable"};
    } finally {
      busy = false;
      if (tab) {
        const live = await chrome.tabs.get(tab.id).catch(()=>null);
        if (live && !live.active && live.url?.startsWith(root+"/joboffers/"+id))
          await chrome.tabs.remove(tab.id).catch(()=>{});
      }
    }
  })().then(reply,()=>reply({error:"unavailable"}));
  return true;
});

import { clickApplication } from "./apply.js";
const pause = () => new Promise((resolve) => setTimeout(resolve, 1000));
export async function applyOne(row, connected) {
  const id = row.platform_id;
  if (
    !/^\d+$/.test(id) ||
    !new RegExp(
      "^https://mypage\\.r-agent\\.com/joboffers/" + id + "/?(?:[?]|$)",
    ).test(row.job_link) ||
    !row.description
  )
    return "review";
  const tab = await chrome.tabs.create({ url: row.job_link, active: false });
  let phase = "",
    close = false;
  try {
    for (let i = 0; i < 12 && connected(); i++) {
      await pause();
      const live = await chrome.tabs.get(tab.id);
      if (live.status !== "complete") continue;
      const detail = await read(tab.id, id);
      if (!detail) continue;
      if (["closed", "requested"].includes(detail.observed)) {
        close = true;
        return detail.observed;
      }
      if (
        !connected() ||
        detail.observed !== "open" ||
        detail.description !== row.description
      )
        return "review";

      const [out] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: clickApplication,
        args: [id, row.description],
      });
      phase = out.result;
      if (!phase) return "review";
      break;
    }
    if (phase)
      for (let i = 0; i < 10; i++) {
        await pause();
        if (
          (await read(tab.id, "done:" + id)) ||
          (await read(tab.id, id))?.observed === "requested"
        ) {
          close = true;
          return "requested";
        }
        if (phase === "opened" && connected()) {
          const [step] = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: clickApplication,
            args: [id, row.description, "confirm"],
          });
          if (!step.result) return "review";
          if (step.result === "submitted") {
            phase = "submitted";
            i = -1;
          }
        }
      }
    return "review";
  } finally {
    if (close) await chrome.tabs.remove(tab.id).catch(() => {});
  }
}
chrome.runtime.onConnect.addListener(connectLinkedIn);
chrome.runtime.onConnect.addListener((port) => {
  if (
    port.name !== "manual-apply-v2" ||
    port.sender.origin !== app ||
    port.sender.frameId !== 0
  )
    return;
  let connected = true,
    started = false;
  port.onDisconnect.addListener(() => {
    connected = false;
  });
  port.onMessage.addListener(async (rows) => {
    if (started) return;
    started = true;
    if (busy || !Array.isArray(rows)) {
      port.postMessage({ error: "已有任务运行，请稍后重试" });
      port.disconnect();
      return;
    }
    busy = true;
    try {
      for (const row of selectBatch([rows], [])) {
        if (!connected) break;
        const observed = await applyOne(row, () => connected).catch(
          () => "review",
        );
        if (connected) port.postMessage({ id: row.platform_id, observed });
      }
    } finally {
      busy = false;
      if (connected) port.disconnect();
    }
  });
});

import { interestStar } from "./interest.js";
async function saveInterest(id,group) {
  const url = searches[Number(group)-1] ? searchUrl(searches[Number(group)-1]) : root+"/joboffers/"+id+"?job_referral=jobSearch";
  const tab = await createSearchTab({active:false, url});
  let clicked = false, saved = false;
  try {
    for (let i=0; i<16; i++) {
      await pause();
      if ((await chrome.tabs.get(tab.id)).status !== "complete") continue;
      const [frame] = await chrome.scripting.executeScript({
        target:{tabId:tab.id}, func:interestStar, args:[id,!clicked],
      });
      if(frame.result==="unavailable"){
        await chrome.tabs.remove(tab.id).catch(()=>{});
        return {error:"已应募或已截止，未收藏"};
      }
      if (frame.result === "clicked") {
        clicked = true;
        await pause();
        await pause();
        await chrome.tabs.reload(tab.id);
      }
      if (frame.result === "saved") {
        saved = true;
        return {saved};
      }
    }
    return {error:"未确认收藏状态，请查看保留的官网页面"};
  } finally {
    if (saved) await chrome.tabs.remove(tab.id).catch(()=>{});
  }
}
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if (sender.origin !== app || sender.frameId !== 0 || msg.type !== "save-interest" ||
      !/^\d+$/.test(msg.id)) return;
  if (busy) { reply({error:"请等当前任务结束再收藏"}); return; }
  busy = true;
  saveInterest(msg.id,msg.group).then(reply,()=>reply({error:"收藏未确认，请检查官网"}))
    .finally(()=>{busy=false;});
  return true;
});

connectGuopin();
