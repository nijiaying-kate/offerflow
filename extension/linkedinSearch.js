const regions = { JP: ["101355337", "Japan"], CN: ["102890883", "China"] };
export function searchUrl(plan, keyword, page) {
  const [geoId, location] = regions[plan.country];
  const params = new URLSearchParams({
    keywords: keyword,
    geoId,
    location,
    sortBy: "DD",
  });
  if (page) params.set("start", String(page * 25));
  if ([1, 3, 7, 30].includes(plan.days))
    params.set("f_TPR", "r" + plan.days * 86400);
  if (plan.easy) params.set("f_AL", "true");
  for (const [key, value, allowed] of [
    ["f_JT", plan.type, ["F", "I", "C"]],
    ["f_WT", plan.work, ["1", "2", "3"]],
    ["f_E", plan.level, ["1", "2", "3", "4"]],
  ]) {
    if (allowed.includes(value)) params.set(key, value);
  }
  return "https://www.linkedin.com/jobs/search/?" + params;
}
export function pageState() {
  const nodes = [
    ...document.querySelectorAll(
      "button[aria-label],li[data-test-pagination-page-btn] button",
    ),
  ];
  return {
    blocked: !!document.querySelector(
      'form[action*="login"],iframe[src*="captcha"],.authwall',
    ),
    empty:
      /no (matching )?(jobs|results) found|没有找到符合|一致する求人はありません|^0 results$/im.test(
        document.body.innerText,
      ),
    cards: !!document.querySelector(
      '[componentkey^="job-card-component-ref-"],[data-occludable-job-id],[data-job-id],a[href*="/jobs/view/"]',
    ),
    next: nodes.some(
      (n) =>
        !n.disabled &&
        n.getAttribute("aria-disabled") !== "true" &&
        /^(next( page)?|次へ|下一页)$/i.test(n.getAttribute("aria-label")),
    ),
  };
}
// Some LinkedIn redirects discard the requested offset. Only click a numbered result page.
export function selectPage(number) {
  const target = [
    ...document.querySelectorAll(
      "button[aria-label],li[data-test-pagination-page-btn] button",
    ),
  ].find(
    (b) =>
      [
        "Page " + number,
        "第 " + number + " 页",
        number + "ページ",
        "第" + number + "页",
      ].includes(b.getAttribute("aria-label")) ||
      (b.closest("li[data-test-pagination-page-btn]") &&
        b.innerText.trim() === String(number)),
  );
  if (!target || target.disabled) return false;
  if (target.getAttribute("aria-current") !== "true") target.click();
  return true;
}
const pause = () => new Promise((resolve) => setTimeout(resolve, 550));
export async function* discover(plans, execute, send, cancelled, readCards) {
  if (!Array.isArray(plans) || plans.length > 2) throw Error("地区配置无效");
  const queries = [];
  for (const p of plans) {
    if (
      !Object.hasOwn(regions, p.country) ||
      ![25, 50, 100].includes(p.limit) ||
      !Array.isArray(p.groups) ||
      p.groups.length > 30
    )
      throw Error("每个地区最多 30 组");
    for (const term of new Set(p.groups)) {
      if (typeof term !== "string" || !term.trim() || term.length > 120)
        throw Error("请检查搜索词长度");
      queries.push([p, term]);
    }
  }
  if (!queries.length) throw Error("请启用搜索组");
  for (const [i, [p, term]] of queries.entries()) {
    const seen = new Set();
    for (let page = 0; page < p.limit / 25; page++) {
      if (cancelled()) return;
      const url = searchUrl(p, term, page),
        requested = new URL(url).searchParams;
      const label =
        i +
        1 +
        "/" +
        queries.length +
        " · " +
        p.country +
        " · " +
        term +
        " · 第 " +
        (page + 1) +
        " 页";
      send({ progress: label });
      const tab = await chrome.tabs.create({ url, active: false });
      let clicked = false,
        owned = false,
        rows = [],
        meta;
      try {
        for (let tries = 0; tries < 32; tries++) {
          if (cancelled()) return;
          await pause();
          const live = await chrome.tabs.get(tab.id);
          if (live.active) throw Error("搜索标签已接管，已停止");
          if (live.pendingUrl || live.status !== "complete") continue;
          if (!live.url?.startsWith("https://www.linkedin.com/jobs/"))
            throw Error("请检查 LinkedIn 登录或验证，已停止");
          const actual = new URL(live.url).searchParams;
          if (
            actual.get("keywords") !== term ||
            actual.get("geoId") !== regions[p.country][0]
          ) {
            if (tries < 5) continue;
            throw Error("搜索词或地区未生效，已暂停，请检查搜索页");
          }
          owned = true;
          meta = await execute(tab.id, pageState);
          if (meta?.blocked) {
            owned = false;
            throw Error("请完成 LinkedIn 登录或验证");
          }
          if (!meta?.cards) {
            if (meta?.empty && tries >= 4) break;
            continue;
          }
          if (page && Number(actual.get("start") || 0) !== page * 25) {
            if (!clicked)
              clicked = await execute(tab.id, selectPage, [page + 1]);
            if (!clicked && tries >= 6) break;
            continue;
          }
          const dropped = [
            ["f_TPR", "发布时间"],
            ["f_JT", "职位类型"],
            ["f_E", "经验"],
            ["f_WT", "工作形式"],
            ["f_AL", "Easy Apply"],
          ]
            .filter(
              ([key]) =>
                requested.has(key) && requested.get(key) !== actual.get(key),
            )
            .map((x) => x[1]);
          if (dropped.length)
            send({ warning: "网站未确认筛选：" + dropped.join("、") });
          rows = (await execute(tab.id, readCards)) || [];
          if (rows.length) break;
        }
        if (!rows.length && page && meta?.cards) {
          send({ warning: "已到末页或翻页未生效" });
          break;
        }
        if (!rows.length && !meta?.empty)
          throw Error("未能读取搜索结果，请检查 LinkedIn 页面");
      } finally {
        await chrome.tabs
          .get(tab.id)
          .then((live) => {
            if (
              live.active ||
              live.pendingUrl ||
              !live.url?.startsWith("https://www.linkedin.com/jobs/")
            )
              return;
            const params = new URL(live.url).searchParams;
            if (
              (owned || cancelled()) &&
              params.get("keywords") === term &&
              params.get("geoId") === regions[p.country][0]
            )
              return chrome.tabs.remove(tab.id);
          })
          .catch(() => {});
      }
      if (cancelled() || !rows.length) break;
      const fresh = rows
        .filter((r) => !seen.has(r.id))
        .slice(0, p.limit - seen.size);
      if (!fresh.length) {
        send({ warning: "网站返回重复页，已结束该组" });
        break;
      }
      fresh.forEach((r) => seen.add(r.id));
      yield { cards: fresh, plan: p, term, label };
      if (seen.size >= p.limit || (!meta.next && rows.length < 25)) break;
    }
  }
}
