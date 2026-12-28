import { dateKey, dayDistance } from "./model";
export const markets = { JP: "日本", CN: "中国" };
export const platforms = [
  {
    id: "r-agent",
    country: "JP",
    name: "R-Agent",
    url: "https://mypage.r-agent.com/",
    phase: "使用中",
  },
  {
    id: "linkedin-jp",
    country: "JP",
    name: "LinkedIn",
    url: "https://www.linkedin.com/jobs/",
    phase: "待启动",
  },
  {
    id: "mynavi-jp",
    country: "JP",
    name: "Mynavi",
    url: "https://job.mynavi.jp/",
    phase: "待启动",
  },
  {
    id: "guopin-cn", country: "CN", name: "国聘网", url: "https://www.iguopin.com/", phase: "待启动",
  },
  {
    id: "linkedin-cn",
    country: "CN",
    name: "LinkedIn",
    url: "https://www.linkedin.com/jobs/",
    phase: "待启动",
  },
  {
    id: "doda-jp",
    country: "JP",
    name: "doda",
    url: "https://doda.jp/",
    phase: "待启动",
  },
];
export function getPlatforms(state) {
  const saved = state.platforms || [];
  return [
    ...platforms.map((p) => saved.find((c) => c.id === p.id) || p),
    ...saved.filter((c) => !platforms.some((p) => p.id === c.id)),
  ];
}
export const stages = {
  to_review: "待评估",
  to_apply: "待申请",
  registering: "注册中",
  resume_in_progress: "材料准备中",
  applied: "已投递",
  waiting_for_response: "等待回复",
  assessment: "笔试",
  interviewing: "面试",
  offer: "Offer",
  rejected: "未通过",
  abandoned: "已放弃",
};
const closed = new Set(["offer", "abandoned", "rejected"]);
export function urgency(day, now) {
  if (!day) return "";
  const n = dayDistance(day, now);
  return n < 0 ? "past" : n <= 3 ? "urgent" : n <= 7 ? "soon" : "";
}
export function summarize(jobs, verified = new Set(), now) {
  const companies = new Set(),
    interviews = new Set(),
    offers = new Set();
  let roles = 0,
    last = "",
    due = 0,
    submitted = 0,
    deadline = "";
  for (const j of jobs) {
    const has = (status) =>
      j.status === status || j.events.some((e) => e.status === status);
    const confirmed = has("applied");
    const agent = j.r_agent;
    const sent =
      confirmed ||
      j.applied_date ||
      j.requested_at ||
      agent?.observed === "requested" ||
      verified.has(agent?.platform_id) ||
      ["assessment", "interviewing", "waiting_for_response", "offer"].some(has);
    if (
      !j.is_archived &&
      !closed.has(j.status) &&
      j.deadline &&
      (!agent || (!sent && agent.observed !== "closed"))
    ) {
      const u = urgency(j.deadline, now);
      if (u === "soon" || u === "urgent") due++;
      if (u !== "past" && (!deadline || deadline > j.deadline))
        deadline = j.deadline;
    }
    if (!sent) continue;
    const key = j.company.normalize("NFKC").replace(/\s/g, "").toLowerCase();
    if (key !== "待补充") companies.add(key);
    roles++;
    if (confirmed) submitted++;
    if (key !== "待补充" && has("interviewing")) interviews.add(key);
    if (key !== "待补充" && has("offer")) offers.add(key);
    const dates = [
      j.requested_at,
      ...j.events.filter((e) => e.status === "applied").map((e) => e.at),
    ]
      .filter(Boolean)
      .sort();
    const day =
      j.applied_date || (dates.length ? dateKey(new Date(dates[0])) : "");
    if (day > last) last = day;
  }
  return {
    companies: companies.size,
    roles,
    interviews: interviews.size,
    offers: offers.size,
    last,
    submitted,
    due,
    deadline,
  };
}
