import { applicationBlocks, excludesJapanese, salaryEligibility } from "./ragent";
export function offerId(link) {
  return /^https:\/\/mypage\.r-agent\.com\/joboffers\/(\d+)\/?(?:\?|$)/.exec(
    link,
  )?.[1];
}
export function card(link, lines) {
  const platform_id = offerId(link);
  const i = lines.indexOf("年収"),
    k = lines.indexOf("勤務地");
  if (!platform_id || i < 2 || k <= i + 1 || !lines[k + 1]) return;
  return {
    platform_id,
    job_link: link,
    company: lines[i - 2],
    role: lines[i - 1],
    salary: lines.slice(i + 1, k).join(""),
    location: lines[k + 1],
    holidayDays: Number(lines[lines.indexOf("休日")+1]?.match(/^(\d{2,3})日$/)?.[1]) || undefined,
    description: "",
  };
}
export function readPage(data, jobs) {
  const text = data.getData("text/plain");
  const lines = text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (lines.includes("仕事内容") && lines.includes("求める能力・経験")) {
    const norm = (s) => s.normalize("NFKC").replace(/\s/g, "");
    const header = norm(lines.slice(0, lines.indexOf("年収")).join(""));
    const matches = jobs.filter(
      (j) => j.r_agent && header.endsWith(norm(j.company + j.role)),
    );
    if (matches.length !== 1)
      throw Error("无法唯一匹配详情，请先复制搜索结果，再复制完整详情。");
    const j = matches[0];
    const start = lines.indexOf("仕事内容");
    const end = lines.findIndex(
      (s, i) =>
        i > start && /^(学歴|その他勤務条件|勤務条件|給与|勤務地)$/.test(s),
    );
    const pre = lines.slice(0, start);
    return [
      {
        company: j.company,
        role: j.role,
        location: j.location,
        job_link: j.job_link,
        platform_id: j.r_agent.platform_id,
        salary: j.r_agent.salary,
        evidence: lines.filter(x => /土曜|日曜|土日|週休|年間休日|正社員|契約社員|派遣社員|休日出勤|休日勤務|^\d{2,3}日$/.test(x)).join("\n"),
        description: lines.slice(start, end < 0 ? undefined : end).join("\n"),
        observed: pre.includes("応募済み")
          ? "requested"
          : pre.some((x) => /募集終了|掲載終了/.test(x))
            ? "closed"
            : pre.includes("応募する")
              ? "open"
              : "review",
      },
    ];
  }
  const template = document.createElement("template");
  template.innerHTML = data.getData("text/html");
  const rows = [];
  for (const a of template.content.querySelectorAll("a[href]")) {
    const walker = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
    const parts = [];
    while (walker.nextNode())
      parts.push(
        ...walker.currentNode.data
          .split(/\r?\n/)
          .map((x) => x.trim())
          .filter(Boolean),
      );
    const row = card(a.getAttribute("href"), parts);
    if (row) rows.push(row);
  }
  if (!rows.length)
    throw Error(
      /ログイン|セッション/.test(text)
        ? "请重新登录 R-Agent"
        : "未识别到带链接的岗位，请用 Chrome 全选复制原搜索页。",
    );
  return rows;
}
export function ready(j) {
  return (
    !!offerId(j.job_link) &&
    !applicationBlocks(j).length &&
    salaryEligibility(j.r_agent?.salary) === "pass" &&
    !excludesJapanese(
      j.role + "\n" + (j.r_agent?.description || j.notes || ""),
    ) &&
    j.r_agent?.observed === "open" &&
    !j.is_archived &&
    ["to_review", "to_apply"].includes(j.status) &&
    !j.events.some((e) => e.status === "applied") &&
    j.r_agent.analysis?.eligibility === "pass"
  );
}

export const jobViews = [
  ["today", "本日新着"],
  ["screened", "全部已筛选"],
  ["requested", "已应募"],
  ["skipped", "已跳过"],
  ["pending", "待核实"],
];

export function inJobView(job, view, todayIds) {
  const agent = job.r_agent;
  const applied =
    agent?.observed === "requested" ||
    job.status === "applied" ||
    job.events.some((event) => event.status === "applied");
  if (applied) return view === "requested";
  if (job.status === "abandoned") return view === "skipped";
  if (view === "excluded") return job.analysis.eligibility === "exclude" || agent?.observed === "closed" || job.is_archived;
  if (view === "pending")
    return (
      !job.is_archived &&
      ["to_review", "to_apply"].includes(job.status) &&
      agent?.observed !== "closed" &&
      job.analysis.eligibility !== "exclude" &&
      (job.analysis.eligibility === "unknown" ||
        !agent?.observed ||
        agent.observed === "review" ||
        !offerId(job.job_link))
    );
  return (
    ready(job) &&
    (view === "screened" ||
      (view === "today" && todayIds.has(agent.platform_id)))
  );
}

export function canFavorite(job) {
  return (
    Boolean(job.r_agent?.platform_id) &&
    !["requested", "closed"].includes(job.r_agent.observed) &&
    job.status !== "applied" &&
    !job.events?.some((e) => e.status === "applied")
  );
}
