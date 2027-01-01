import { jobFacts, pastCutoff } from "./lifecycle";
import { dayDistance } from "./model";
import { market, isLinked } from "./linkedinJobs";
import { isMynavi } from "./mynavi";
import { directCountry, directQueue } from "./directChannels";
import { priorityLabel } from "./guopinRank";
import { ready } from "./mypage";
import { exclusionReason } from "./guopinExclusions";

export const buckets = [
  "优先投递",
  "可以投递",
  "材料待准备",
  "需要核实",
  "暂缓",
  "不考虑",
];
export function sourceOf(j) {
  if (directCountry(j) === "JP") return ["日本官网", "JP", "jp-direct"];
  if (j.source === "R-Agent") return ["R-Agent", "JP", "r_agent"];
  if (j.source === "国聘网") return ["国聘网", "CN", "guopin"];
  if (isMynavi(j)) return ["Mynavi", "JP", "mynavi"];
  if (isLinked(j)) return ["LinkedIn", market(j), "linkedin"];
  return [j.source || "手动添加", j.direct_country || "", ""];
}
function classify(j, source, desk, observed, clock, excluded, info) {
  const [priority, normal, prepare, check, hold, skip] = buckets;
  if (info.receipt) return [check, "先核对投递回执，避免重复提交"];
  if (excluded) return [skip, excluded];
  if (info.stopped)
    return [skip, "已停止接收"];
  if (pastCutoff(info.end, clock)) return [skip, "已过申请截止时间"];
  if (desk?.bucket === "不宜投递") return [skip, desk.blocks[0] || desk.bucket];
  if (
    desk?.bucket === "稍后" ||
    j.desk?.later ||
    (source === "日本官网" &&
      j.desk?.later !== false &&
      /^【暂缓】/.test(j.notes))
  )
    return [hold, "已标记暂缓"];
  if (j.registering) return [check, "注册尚未完成"];
  if (source === "R-Agent") {
    if (j.r_agent?.analysis?.eligibility === "exclude")
      return [skip, "平台筛选未通过"];
    if ((observed && observed !== "open") || !ready(j))
      return [check, "请在 R-Agent 核对条件和开放状态"];
  }
  if (j.direct_question) return [check, j.direct_question];
  if (desk?.bucket === "待核实") return [check, desk.flags[0] || desk.bucket];
  if (source === "日本官网") {
    if (j.direct_linkedin === "applied")
      return [check, "LinkedIn 已投递，请核对是否需要官网补交"];
    if (directQueue(j) !== "ready") return [prepare, "补齐官网材料和申请答案"];
  } else {
    if (
      j.status === "resume_in_progress" ||
      j.materials_status === "needs_tailored_resume" ||
      j.materials_status === "needs_additional_materials"
    )
      return [prepare, "完善申请材料"];
    if (
      !desk &&
      source !== "R-Agent" &&
      (j.status === "to_review" || !j.job_link)
    )
      return [check, !j.job_link ? "补充申请入口" : "确认申请条件"];
  }
  const urgent =
    info.end && dayDistance(info.end.slice(0, 10), clock.slice(0, 10)) <= 3;
  if (source === "国聘网" && priorityLabel(j)) return [priority, "已标记必投"];
  if (urgent || j.priority === "high" || j.direct_favorite)
    return [priority, urgent ? "3 天内截止" : "高优先级或已收藏"];
  const advice = j.journey?.ai?.recommendation;
  if (advice === "verify" || advice === "pass")
    return [check, j.journey.ai.risk || "复核 AI 提示的申请条件"];
  if (advice === "prioritize") return [priority, "AI 建议优先投递"];
  return [normal, j.next_action || "核对材料后投递"];
}
export function workQueue(state, assessed, observations, clock, facts) {
  const byId = new Map(assessed.map((row) => [row.j.id, row]));
  const result = [];
  for (const job of state.jobs) {
    const obs = observations.get(job.r_agent?.platform_id);
    const info = facts?.get(job) ?? jobFacts(job, obs);
    if (!info.candidate) continue;

    const desk = byId.get(job.id);
    result.push(queueRow(job, desk, obs, clock, state.guopinExclusions, info));
  }
  return result.sort(
    (a, b) =>
      buckets.indexOf(a.bucket) - buckets.indexOf(b.bucket) ||
      (a.end || "9999").localeCompare(b.end || "9999") ||
      a.job.company.localeCompare(b.job.company, "zh"),
  );
}
export function queueRow(job, desk, obs, clock, exclusions, info = jobFacts(job, obs)) {
  const [source, region, page] = sourceOf(job);
  const excluded =
    job.source === "国聘网" ? exclusionReason(job, exclusions) : "";
  const [bucket, reason] = classify(job, source, desk, obs, clock, excluded, info);
  return {
    job,
    source,
    region,
    page,
    desk,
    bucket,
    reason,
    end: info.end,
  };
}
