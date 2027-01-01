import { jobFacts, pastCutoff, localTime } from "./lifecycle";
import { queueRow } from "./queueRules";
import { assess, channel, indexJobs } from "./deskRules";
import { stages } from "./journeyStages";
import { relationships } from "./relations";
import { preferenceMatch } from "./knowledge";

export const goals = {
  auto: "智能安排",
  fit: "只评估匹配",
  research: "只做企业研究",
  briefing: "调研并准备面试",
  resume: "定制简历",
  apply: "准备投递",
  practice: "面试准备",
  full: "完整七步",
};
export const kinds = [
  "brief",
  "fit",
  "research",
  "strategy",
  "prepare",
  "apply",
  "practice",
];
export const stageName = (kind) => stages[kinds.indexOf(kind)];
export function schedule(
  job,
  goal = "auto",
  observed,
  state,
  clock = localTime(Date.now()),
  observations,
  mode = "normal",
) {
  const info = jobFacts(job, observed);
  const ai = job.journey?.ai || {};

  const plan = (steps, reason) => ({ steps, reason });
  if (
    job.is_archived ||
    ["rejected", "abandoned", "offer"].includes(job.status)
  )
    return plan([], "岗位已结束，保留历史结果");
  if (!job.journey?.jd?.trim()) return plan([], "先补充岗位描述");
  if (goal === "research")
    return plan(["research"], "仅联网核实企业信息，只使用公司和岗位名称");
  if (goal === "briefing")
    return plan(
      ["research", "practice"],
      "先核实企业动态，再结合岗位和对应简历准备面试",
    );
  const check = kinds.slice(0, 2);
  if (goal === "fit") return plan(check, "只核对岗位要求和个人经历");
  const invited =
    goal === "auto" &&
    state?.mail?.some(
      (m) =>
        m.jobId === job.id &&
        m.actions.some(
          (a) => a.kind === "interview" && !a.done && !a.uncertain,
        ),
    );
  if (goal === "practice" || info.submitted || invited)
    return plan(
      ["practice"],
      info.submitted
        ? "已有投递记录，按实际投递版本准备面试"
        : "只准备面试，跳过申请材料",
    );
  const desk = channel(job) && state ? assess(job, indexJobs(state)) : null;
  const row = queueRow(
    job,
    desk,
    observed,
    clock,
    state?.guopinExclusions,
    info,
  );
  if (!info.pending || pastCutoff(info.end, clock) || row.bucket === "不考虑")
    return plan(
      check,
      info.receipt ? "回执待核对，暂停准备新申请" : row.reason + "，仅保留分析",
    );
  const prefs = preferenceMatch(state?.memory, row);
  if (goal === "auto") {
    if (mode === "save")
      return plan(check, "节省模式先评估匹配，选择具体目标可继续生成材料");
    if (row.bucket === "暂缓" || job.registering || prefs.points < 0)
      return plan(check, "已暂缓、注册未完或命中避开词，先评估匹配");
    if (["verify", "pass"].includes(ai.recommendation))
      return plan(check, ai.risk || "匹配分析提示风险，请核对后自行选择下一步");
    if (row.bucket === "需要核实") return plan(check, row.reason);
    if (
      state?.jobs?.length > 1 &&
      relationships(state, observations)
        .forJob(job)
        .some((r) => r.submitted && r.similar)
    )
      return plan(check, "相似岗位已有投递记录，先核对是否同一职位");
    if (
      job.direct_ready ||
      ["resume_ready", "final_version_submitted"].includes(job.materials_status)
    )
      return plan(check, "已标记材料就绪，不重复生成简历");
  }
  if (goal === "resume")
    return plan(
      ["brief", "fit", "prepare"],
      "用岗位要求和个人证据起草，跳过联网调研",
    );
  if (goal === "full") return plan(kinds, "完整准备申请与面试");
  return plan(kinds.slice(0, 6), "先准备投递，面试练习留到收到邀请时");
}
export async function stamp(value) {
  const data = new TextEncoder().encode(JSON.stringify(value));
  const bytes = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(bytes), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
export function citationsFor(result, refs) {
  const ids = new Set(refs.map((r) => r.code));
  if (!Array.isArray(result.citations)) return [];
  return result.citations
    .slice(0, 40)
    .filter(
      (c) =>
        typeof c?.quote === "string" &&
        c.quote.trim() &&
        c.quote.length <= 500 &&
        result.resume.includes(c.quote) &&
        Array.isArray(c.ids) &&
        c.ids.length &&
        c.ids.length <= 10 &&
        c.ids.every((id) => ids.has(id)),
    )
    .map((c) => ({ quote: c.quote, ids: [...new Set(c.ids)] }));
}
