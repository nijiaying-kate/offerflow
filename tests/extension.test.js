import { it, expect, vi, afterEach } from "vitest";
import { scan } from "../extension/scan";
import { ready } from "../src/mypage";
import { importRagent } from "../src/ragent";
import { blankState } from "../src/model";
afterEach(() => vi.unstubAllGlobals());
it("reads visible cards, queues only available jobs and never submits", () => {
  const origin = "https://mypage.r-agent.com";
  const page = { origin, pathname: "/job_search" };
  vi.stubGlobal("location", page);
  const click = vi.fn();
  const cards = [1, 2, 3, 4].map((n) => ({
    href: origin + "/joboffers/" + n + "?generation_no=1",
    innerText: "Example\nAI\n年収\n350〜600万\n勤務地\n東京",
    getClientRects: () => [1],
    click,
  }));
  const body = {};
  vi.stubGlobal("document", { querySelectorAll: () => cards, body });
  const rows = scan("list");
  expect(rows).toHaveLength(4);
  const details = rows.map((row, i) => {
    page.pathname = "/joboffers/" + row.platform_id;
    body.innerText =
      ["応募する", "応募済み", "募集終了", "追加質問"][i] +
      "\n仕事内容\n金融 機械学習 研究開発\n求める能力・経験\n博士";
    return { ...row, ...scan(row.platform_id) };
  });
  const { jobs } = importRagent(blankState(), [...rows, ...details], {}).state;
  expect(jobs.filter(ready).map((j) => j.r_agent.platform_id)).toEqual(["1"]);
  expect(jobs[0].r_agent.analysis.score).toBeGreaterThanOrEqual(55);
  expect(scan("1")).toBeNull();
  expect(click).not.toHaveBeenCalled();
});

import { selectBatch, newest } from "../extension/search";
it("balances searches, skips processed IDs and deduplicates new results", () => {
  const row = (platform_id) => ({ platform_id });
  expect(
    selectBatch(
      [
        [row(1), row(2), row(3)],
        [row(2), row(4)],
      ],
      [1],
      2,
    ),
  ).toEqual([row(2), row(4)]);
  expect(selectBatch([[], []], [])).toEqual([]);
});
it("only changes the newest radio on search pages", () => {
  const click = vi.fn();
  const location = {
    origin: "https://mypage.r-agent.com",
    pathname: "/job_search",
  };
  vi.stubGlobal("location", location);
  const radio = { labels: [{ innerText: "新着順" }], click, checked: false };
  vi.stubGlobal("document", { querySelectorAll: () => [radio] });
  expect(newest()).toBe(false);
  radio.checked = true;
  expect(newest()).toBe(true);
  location.pathname = "/joboffers/123";
  expect(newest()).toBe(false);
  expect(click).toHaveBeenCalledTimes(1);
});

import { searches, searchUrl } from "../extension/search";
it("uses structured nationwide filters and retains both finance occupations", () => {
  const urls = searches.map((row) => new URL(searchUrl(row)).searchParams);
  for (const q of urls) {
    expect(q.get("sort")).toBe("newest");
    expect(q.get("inc")).toBe("004");
    expect(q.has("fw")).toBe(true);
    const i = urls.indexOf(q) + 1;
    expect(q.getAll("occ_lv1")).toEqual(
      (i >= 9 && i <= 15 && i !== 13) || (i >= 21 && i <= 24) || i >= 29
        ? ["110"]
        : ["110", "120"],
    );
    expect(q.getAll("cc")).toEqual(["0101", "0207", "0301", "0506"]);
    expect(q.has("ind_lv1")).toBe([1, 3, 5, 7, 8].includes(i));
  }
  const q = urls.find((x) => x.get("fw") === "金融 データサイエンティスト");
  expect(q.getAll("occ_lv1")).toEqual(["110", "120"]);
  expect(q.get("ind_lv1")).toBe("2500");
  expect(q.get("cc")).toBe("0101");
  expect(urls.find((x) => x.get("fw") === "AI 博士").has("ind_lv1")).toBe(
    false,
  );
});

it("keeps all 45 conditions and evaluates every unique job above the old limits", () => {
  expect(new Set(searches.map(searchUrl)).size).toBe(45);
  const rows = Array.from({ length: 125 }, (_, i) => ({
    platform_id: String(i),
  }));
  const result = selectBatch([rows, rows.slice(5), rows.slice(80)], ["23"]);
  expect(result).toHaveLength(124);
  expect(new Set(result.map((r) => r.platform_id)).size).toBe(124);
  expect(result).toContainEqual({ platform_id: "124" });
});

import { clickApplication } from "../extension/apply";
it.each(["受付終了", "応募受付終了", "この求人は募集を終了しました。"])(
  "skips %s without needing a JD",
  (msg) => {
    vi.stubGlobal("location", {
      origin: "https://mypage.r-agent.com",
      pathname: "/joboffers/8",
    });
    vi.stubGlobal("document", { body: { innerText: msg } });
    expect(scan("8")).toEqual({ observed: "closed" });
  },
);
it("manual action checks job, description, closure and ambiguity before clicking a mock", () => {
  const button = {
    innerText: "応募する",
    closest: () => null,
    getClientRects: () => [1],
    getAttribute: () => null,
    click: vi.fn(),
  };
  const body = { innerText: "応募する\n仕事内容\nAI" };
  const list = [button];
  vi.stubGlobal("location", {
    origin: "https://mypage.r-agent.com",
    pathname: "/joboffers/8",
  });
  vi.stubGlobal("document", {
    body,
    querySelectorAll: (sel) => (sel === "main button" ? list : []),
  });
  expect(clickApplication("9", "仕事内容")).toBe(false);
  expect(clickApplication("8", "仕事内容\nOther")).toBe(false);
  list.push(button);
  expect(clickApplication("8", "仕事内容")).toBe(false);
  list.pop();
  expect(clickApplication("8", "仕事内容\nAI")).toBe("opened");
  body.innerText = "受付終了\n" + body.innerText;
  expect(clickApplication("8", "仕事内容")).toBe(false);
  expect(button.click).toHaveBeenCalledTimes(1);
});
it("manual new-only search scans 45 groups without alarms or automatic retries", async () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2026-12-17T01:00:00Z"));
    const message = vi.fn(),
      clear = vi.fn(),
      installed = vi.fn(),
      createAlarm = vi.fn(),
      alarm = vi.fn(),
      tabs = [],
      cache = {},
      listener = { addListener: vi.fn() };
    const details = [];
    let locked = true;
    const cards = ["1", "2", "3"].map((platform_id) => ({
      platform_id,
      job_link: "https://mypage.r-agent.com/joboffers/" + platform_id,
      isNew: true,
    }));
    cards.push({ platform_id: "5", isNew: true, salary: "301〜399万" });
    cards.push({ platform_id: "4", isNew: false });
    vi.stubGlobal("chrome", {
      runtime: {
        onInstalled: { addListener: installed },
        onStartup: listener,
        onMessage: { addListener: message },
        onConnect: listener,
      },
      alarms: { clear, create: createAlarm, onAlarm: { addListener: alarm } },
      storage: {
        local: {
          get: async () => cache,
          set: async (data) => Object.assign(cache, data),
        },
      },
      tabs: {
        create: async (opts) => {
          if (locked) {
            locked = false;
            throw Error("Tabs cannot be edited right now");
          }
          tabs.push(opts);
          return { id: tabs.length - 1 };
        },
        get: async (id) => ({ ...tabs[id], status: "complete" }),
        remove: async () => {},
      },
      scripting: {
        executeScript: async ({ func, args }) => {
          if (func === newest) return [{ result: true }];
          if (func !== scan) throw Error("unexpected action");
          const [id] = args;
          if (id === "list") return [{ result: cards }];
          details.push(id);
          return [
            {
              result:
                id === "1"
                  ? { observed: "closed" }
                  : id === "2"
                    ? null
                    : { observed: "open" },
            },
          ];
        },
      },
    });
    await import("../extension/worker");
    expect(clear).toHaveBeenCalledWith("daily");
    expect(createAlarm).not.toHaveBeenCalled();
    expect(alarm).not.toHaveBeenCalled();
    expect(installed).not.toHaveBeenCalled();
    const send = (type) =>
      message.mock.calls[0][0](
        { type },
        { origin: "http://127.0.0.1:5174", frameId: 0 },
        vi.fn(),
      );
    send("status");
    await vi.runAllTimersAsync();
    expect(tabs).toHaveLength(0);
    send("refresh-new");
    await vi.runAllTimersAsync();
    expect(cache.snapshot.full).toBe(false);
    expect(tabs).toHaveLength(searches.length + 3);
    expect(cache.snapshot.groups).toBe(45);
    expect(cache.snapshot.salaryExcluded).toBe(1);
    expect(cache.snapshot.rows.map((r) => r.observed)).toEqual([
      "closed",
      "review",
      "open",
    ]);
    expect(details.at(-1)).toBe("3");
    vi.advanceTimersByTime(86400000);
    send("status");
    await vi.runAllTimersAsync();
    expect(tabs).toHaveLength(searches.length + 3);
  } finally {
    vi.useRealTimers();
  }
});

it("handles a pre-open consent dialog and a two-step batch without repeating a click", async () => {
  vi.useFakeTimers();
  try {
    vi.resetModules();
    const origin = "https://mypage.r-agent.com";
    const description = "仕事内容\nAI\n求める能力・経験\nPython";
    const location = { origin, pathname: "" };
    const body = { innerText: "" };
    let id,
      shown,
      extra = false;
    const clicks = [];
    const btn = (innerText, click) => ({
      innerText,
      click,
      closest: () => null,
      getClientRects: () => [1],
      getAttribute: () => null,
    });
    const opener = btn("２タップで完了!\n\n応募する", () => {
      clicks.push(id + " open");
      shown = true;
    });
    const submit = btn("応募する", () => {
      clicks.push(id + " submit");
      shown = false;
      location.pathname += "/recommend";
      body.innerText = "応募手続きが完了しました。";
    });
    const dialog = {
      ...btn(
        "利用規約・リクルートID規約・Indeed利用規約・プライバシーポリシー・応募企業に対するご登録情報の提供についてに同意して応募しますか？\nキャンセル\n応募する",
      ),
      querySelector: () => extra,
      querySelectorAll: () => [submit],
    };
    vi.stubGlobal("location", location);
    vi.stubGlobal("document", {
      body,
      querySelectorAll: (s) =>
        s === "main button" ? [opener, opener, opener] : shown ? [dialog] : [],
    });
    let connect;
    const listener = { addListener: () => {} };
    vi.stubGlobal("chrome", {
      runtime: {
        onInstalled: listener,
        onStartup: listener,
        onMessage: listener,
        onConnect: { addListener: (f) => (connect = f) },
      },
      alarms: { onAlarm: listener },
      tabs: {
        create: async ({ url }) => {
          location.pathname = new URL(url).pathname;
          id = location.pathname.split("/").pop();
          shown = id !== "2";
          extra = id === "3";
          body.innerText =
            (id === "4" ? "応募済み" : "応募する") + "\n" + description;
          return { id: 1 };
        },
        get: async () => ({ status: "complete" }),
        remove: async () => {},
      },
      scripting: {
        executeScript: async ({ func, args }) => [{ result: func(...args) }],
      },
    });
    await import("../extension/worker");
    async function attempt(ids) {
      let run;
      const results = [];
      connect({
        name: "manual-apply-v2",
        sender: { origin: "http://127.0.0.1:5174", frameId: 0 },
        onDisconnect: listener,
        onMessage: { addListener: (f) => (run = f) },
        disconnect: () => {},
        postMessage: (r) => results.push(r.observed),
      });
      const done = run(
        ids.map((platform_id) => ({
          platform_id,
          description,
          job_link: origin + "/joboffers/" + platform_id + "?a=1",
        })),
      );
      await vi.runAllTimersAsync();
      await done;
      return results;
    }
    expect(await attempt(["1"])).toEqual(["requested"]);
    expect(await attempt(["2", "2", "3", "4"])).toEqual([
      "requested",
      "review",
      "requested",
    ]);
    expect(clicks).toEqual(["1 submit", "2 open", "2 submit"]);
  } finally {
    vi.useRealTimers();
  }
});

it("full scans continue past old cards, deduplicate across all pages and retain new flags", async () => {
  vi.useFakeTimers();
  try {
    vi.resetModules();
    const listener = { addListener: () => {} },
      tabs = [],
      expanded = new Set(),
      details = [];
    const card = (id, isNew = false, salary = "500〜900万") => ({
      platform_id: id,
      isNew,
      salary,
      job_link: "https://mypage.r-agent.com/joboffers/" + id,
    });
    vi.stubGlobal("chrome", {
      runtime: {
        onInstalled: listener,
        onStartup: listener,
        onMessage: listener,
        onConnect: listener,
      },
      alarms: { onAlarm: listener },
      tabs: {
        create: async (opts) => {
          tabs.push(opts);
          return { id: tabs.length - 1 };
        },
        get: async (id) => ({ ...tabs[id], status: "complete" }),
        remove: async () => {},
      },
      scripting: {
        executeScript: async ({ target: { tabId }, func, args }) => {
          if (func.name === newest.name) return [{ result: true }];
          if (func.name === scan.name) {
            if (args[0] === "list")
              return [
                {
                  result: [
                    card("1", tabId === 2),
                    card("2"),
                    ...(expanded.has(tabId)
                      ? [card("3"), card("4", false, "301〜399万")]
                      : []),
                  ],
                },
              ];
            details.push(args[0]);
            return [{ result: { observed: "open" } }];
          }
          if (!func.toString().includes("button.click"))
            throw Error("unexpected action");
          const more = !expanded.has(tabId);
          expanded.add(tabId);
          return [{ result: more }];
        },
      },
    });
    const { collect } = await import("../extension/worker");
    const task = collect(() => {}, true);
    await vi.runAllTimersAsync();
    const data = await task;
    expect(data.groups, data.errors[0]).toBe(45);
    expect(expanded.size).toBe(45);
    expect(data.errors).toEqual([]);
    expect(details).toEqual(["1", "2", "3"]);
    expect(data.rows.filter((r) => r.isNew).map((r) => r.platform_id)).toEqual([
      "1",
    ]);
    expect(data.salaryExcluded).toBe(1);
  } finally {
    vi.useRealTimers();
  }
});
