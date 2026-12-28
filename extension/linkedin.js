import { discover } from "./linkedinSearch.js";
// These functions run in Chrome's isolated world and must be self-contained.
export async function searchCards() {
  if (
    location.hostname !== "www.linkedin.com" ||
    !/^\/jobs\/(search|collections|search-results)(\/|$)/.test(
      location.pathname,
    )
  )
    return [];
  const rows = new Map();
  const modern = '[role="button"][componentkey^="job-card-component-ref-"]';
  const selector = document.querySelector(modern)
    ? modern
    : 'a[href*="/jobs/view/"],[data-occludable-job-id],[data-job-id]';
  const first = document.querySelector(selector);
  if (!first) return [];
  let panel = first.parentElement;
  while (
    panel &&
    panel !== document.body &&
    !(
      panel.scrollHeight > panel.clientHeight + 10 &&
      /(auto|scroll)/.test(getComputedStyle(panel).overflowY)
    )
  )
    panel = panel.parentElement;
  if (!panel || panel === document.body) panel = document.scrollingElement;
  const start = panel.scrollTop;
  try {
    for (let step = 0; step < 32; step++) {
      panel.scrollTop = step * Math.max(200, panel.clientHeight * 0.75);
      await new Promise((r) => setTimeout(r, 350));
      for (const el of document.querySelectorAll(selector)) {
        if (el.matches(modern)) {
          const id = el.getAttribute("componentkey").split("-").pop();
          if (!/^\d{1,20}$/.test(id)) continue;
          const [role, company, place] = [...el.querySelectorAll("p")].map(
            (p) => p.innerText.trim().split("\n").pop().trim(),
          );
          if (role)
            rows.set(id, {
              id,
              role,
              company,
              location: place,
              easy: /easy apply|簡単応募|一键申请/i.test(el.innerText),
            });
          continue;
        }
        if (
          el.closest(
            ".jobs-search__job-details--container,.jobs-details,.job-details-jobs-unified-top-card,aside",
          )
        )
          continue;
        const card =
          el.closest(
            "[data-occludable-job-id],li,.job-card-container,[data-job-id]",
          ) || el;
        const link = card.querySelector('a[href*="/jobs/view/"]') || el;
        const id =
          card.dataset.occludableJobId ||
          card.dataset.jobId ||
          link.pathname?.match(/^\/jobs\/view\/(?:[^/]*-)?(\d+)\/?$/)?.[1];
        if (!/^\d{1,20}$/.test(id)) continue;
        const text = (n) => n?.innerText?.trim().split("\n")[0].trim() || "";
        const old = rows.get(id);
        rows.set(id, {
          id,
          role:
            text(link.querySelector("strong,[aria-hidden=true]")) ||
            text(link.matches("a") ? link : null) ||
            old?.role ||
            "",
          company:
            text(
              card.querySelector(
                ".artdeco-entity-lockup__subtitle,.job-card-container__primary-description,.job-card-container__company-name",
              ),
            ) ||
            old?.company ||
            "",
          location:
            text(
              card.querySelector(
                ".artdeco-entity-lockup__caption,.job-card-container__metadata-item",
              ),
            ) ||
            old?.location ||
            "",
          easy:
            old?.easy || /easy apply|簡単応募|一键申请/i.test(card.innerText),
        });
      }
      if (panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 2) break;
    }
  } finally {
    panel.scrollTop = start;
  }
  return [...rows.values()].slice(0, 100);
}
export async function readPosting(id) {
  if (
    location.hostname !== "www.linkedin.com" ||
    !new RegExp("^/jobs/view/(?:[^/]*-)?" + id + "/?$").test(location.pathname)
  )
    return { blocked: true };
  const text = (selector) =>
    document.querySelector(selector)?.innerText?.trim() || "";
  for (let i = 0; i < 8; i++) {
    if (
      document.querySelector(
        'form[action*="login"],iframe[src*="captcha"],.authwall',
      )
    )
      return { blocked: true };
    const heading = [...document.querySelectorAll("h2,h3,[role=heading]")].find(
      (h) =>
        /^(about the job|この求人について|仕事について|职位简介|关于此职位|职位描述|關於此職缺)$/i.test(
          h.innerText.trim(),
        ),
    );
    const body = heading?.parentElement?.parentElement;
    const jd =
      text("#job-details") ||
      text(".jobs-description__content .jobs-box__html-content") ||
      text(".show-more-less-html__markup") ||
      text(".jobs-description-content__text") ||
      (body?.innerText || "")
        .slice(heading?.innerText.length)
        .replace(/…\s*(more|更多|さらに表示)\s*$/i, "")
        .trim();
    if (jd)
      return {
        jd: jd.slice(0, 100000),
        role: text("h1"),
        company: text(
          ".job-details-jobs-unified-top-card__company-name,.topcard__org-name-link",
        ),
        location: text(
          ".job-details-jobs-unified-top-card__primary-description-container .tvm__text:first-child,.topcard__flavor--bullet",
        )
          .split("·")[0]
          .trim(),
        easy: /easy apply|簡単応募|一键申请/i.test(text(".jobs-apply-button")),
      };
    await new Promise((r) => setTimeout(r, 400));
  }
  return {};
}
let scanning = false;
export function connectLinkedIn(port) {
  if (
    port.name !== "linkedin-search" ||
    port.sender?.origin !== "http://127.0.0.1:5174" ||
    port.sender.frameId !== 0
  )
    return;
  let stopped = false,
    started = false;
  port.onDisconnect.addListener(() => {
    stopped = true;
  });
  const send = (data) => {
    if (!stopped) port.postMessage(data);
  };
  port.onMessage.addListener(async (msg) => {
    if (msg.stop) {
      stopped = true;
      return;
    }
    if (started) return;
    started = true;
    if (scanning) return send({ done: true, error: "已有抓取任务" });
    scanning = true;
    let detail,
      expected,
      error = "";
    const execute = async (tabId, func, args = []) =>
      (
        await chrome.scripting.executeScript({ target: { tabId }, func, args })
      )[0]?.result;
    try {
      async function* current() {
        const tabs = await chrome.tabs.query({
          url: "https://www.linkedin.com/jobs/*",
        });
        const search = tabs
          .filter((t) =>
            /^https:\/\/www\.linkedin\.com\/jobs\/(search|collections|search-results)(\/|[?#]|$)/.test(
              t.url,
            ),
          )
          .sort((a, b) => b.lastAccessed - a.lastAccessed)[0];
        if (!search)
          throw Error(
            "请在同一 Chrome 中打开 LinkedIn 职位搜索结果，再开始抓取。",
          );
        send({ progress: "读取搜索页 · " + search.title });
        const cards = await execute(search.id, searchCards);
        if (!cards?.length)
          throw Error("没有读到岗位，请检查登录状态和搜索结果。");
        yield { cards, label: "当前页" };
      }
      const pages = msg.plans
        ? discover(msg.plans, execute, send, () => stopped, searchCards)
        : current();
      const skip = new Set(msg.known || []);
      for await (const { cards, plan, term, label } of pages) {
        if (stopped) break;
        for (const [index, card] of cards.entries()) {
          if (stopped) break;
          send({
            progress:
              label +
              " · " +
              (index + 1) +
              " / " +
              cards.length +
              " · " +
              (card.company || card.id),
          });
          if (skip.has(card.id)) {
            send({ skip: true });
            continue;
          }
          skip.add(card.id);
          if (plan) {
            const matches = (values, text) =>
              values.some(
                (v) => v && text.toLowerCase().includes(v.toLowerCase()),
              );
            if (
              matches(plan.exclude || [], card.role || "") ||
              matches(plan.companies || [], card.company || "")
            ) {
              send({ excluded: true });
              continue;
            }
          }
          if (detail) {
            const previous = await chrome.tabs.get(detail.id);
            if (
              previous.url !== expected ||
              previous.active ||
              previous.pendingUrl
            )
              throw Error("详情标签已切换，抓取暂停。");
          }
          expected = "https://www.linkedin.com/jobs/view/" + card.id + "/";
          if (!detail)
            detail = await chrome.tabs.create({ url: expected, active: false });
          else await chrome.tabs.update(detail.id, { url: expected });
          let info = {};
          for (let n = 0; n < 25 && !stopped; n++) {
            await new Promise((r) => setTimeout(r, 600));
            const live = await chrome.tabs.get(detail.id);
            if (live.status !== "complete" || live.pendingUrl) continue;
            if (live.url !== expected && n < 2) continue;
            if (!live.url?.startsWith("https://www.linkedin.com/jobs/view/"))
              throw Error("请检查 LinkedIn 登录或验证提示，已停止。");
            if (live.active) throw Error("详情标签已切换，抓取暂停。");
            info = (await execute(detail.id, readPosting, [card.id])) || {};
            if (!info.blocked) expected = live.url;
            break;
          }
          if (info.blocked)
            throw Error("请核对 LinkedIn 登录状态或岗位地址，已停止。");
          if (plan?.easy && !card.easy && !info.easy) {
            send({ excluded: true });
            continue;
          }
          send({
            row: {
              ...card,
              country: plan?.country,
              term,
              role: info.role || card.role,
              company: info.company || card.company,
              location: card.location || info.location,
              easy: card.easy || info.easy,
              jd: info.jd || "",
            },
          });
        }
      }
    } catch (e) {
      error = e.message;
    } finally {
      if (detail)
        await chrome.tabs
          .get(detail.id)
          .then((t) => {
            if (!t.active && !t.pendingUrl && t.url === expected)
              return chrome.tabs.remove(t.id);
          })
          .catch(() => {});
      scanning = false;
      send({ done: true, error });
    }
  });
}
