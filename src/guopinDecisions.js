import {
  employerKey,
  postingId,
  matchesExclusion,
  exclusionReason,
} from "./guopinExclusions";
import { GP, sent } from "./deskRules";
import { active } from "./guopinRank";
import { guopinDecisionSchema } from "./model";
import { z } from "zod";

// Application advice never attests to the signer, employment terms or eligibility.
export const decisionGroups = ["能投", "暂缓", "备选"];
const rows = z.array(guopinDecisionSchema).min(1).max(2000);
export const reviewable = (j) =>
  j.source === GP &&
  active(j) &&
  !sent(j) &&
  !j.desk?.uncertain &&
  !j.direct_receipt_pending &&
  !j.desk?.receipt &&
  !j.submission?.receipt;
export function decisionOf(job, rating) {
  const d = job.guopin?.decision;
  if (
    !d ||
    !reviewable(job) ||
    job.is_archived ||
    rating.bucket === "已排除" ||
    postingId(job) !== d.posting
  )
    return null;
  return d;
}
export function decisionGroup(d) {
  return d?.label === "条件投" ? "能投" : d?.label;
}
export function previewDecisions(jobs, input) {
  const parsed = rows.safeParse(input);
  if (!parsed.success)
    throw Error(
      "核实文件格式有误，请检查第 " +
        (Number(parsed.error.issues[0].path[0] ?? 0) + 1) +
        " 条。",
    );
  const seen = new Set();
  const byId = new Map();
  for (const j of jobs) {
    if (j.source !== GP) continue;
    const id = postingId(j);
    if (id) byId.set(id, byId.has(id) ? null : j);
  }
  return parsed.data.map((decision) => {
    const id = decision.posting;
    const job = byId.get(id);
    if (seen.has(id) || !job || job.is_archived || !reviewable(job))
      throw Error("职位 " + id + " 重复、未匹配或已停止跟进，整批未保存。");
    if (job.guopin?.decision?.reviewed > decision.reviewed)
      throw Error("职位 " + id + " 已有更新的核实结果，整批未保存。");
    seen.add(id);
    return { job, decision };
  });
}
export function applyDecisions(state, preview) {
  const fresh = previewDecisions(
    state.jobs,
    preview.map((p) => p.decision),
  );
  const updates = new Map();
  fresh.forEach(({ job, decision }, i) => {
    if (
      job.id !== preview[i].job.id ||
      job.updated_at !== preview[i].job.updated_at
    )
      throw Error("职位已变动，请重新预览。");
    if (JSON.stringify(job.guopin?.decision) !== JSON.stringify(decision))
      updates.set(job.id, decision);
  });
  const updated_at = new Date().toISOString();
  return {
    ...state,
    jobs: state.jobs.map((j) =>
      updates.has(j.id)
        ? {
            ...j,
            updated_at,
            guopin: { ...j.guopin, decision: updates.get(j.id) },
          }
        : j,
    ),
  };
}

// Scope by the exact posting employer, never by parent group, keyword or quota.
export function archiveTargets(jobs, job, company = false) {
  if (!reviewable(job) || job.is_archived) return [];
  const name = employerKey(job.company);
  if (company && (!name || name === "待补充")) return [];
  return jobs.filter(
    (j) =>
      (company ? employerKey(j.company) === name : j.id === job.id) &&
      !j.is_archived &&
      reviewable(j),
  );
}
export function setArchived(state, targets, archived) {
  const wanted = new Map(targets.map((j) => [j.id, j]));
  if (!wanted.size || wanted.size !== targets.length)
    throw Error("没有可操作的岗位。");
  const updated_at = new Date().toISOString();
  const jobs = state.jobs.map((j) => {
    const prior = wanted.get(j.id);
    if (!prior) return j;
    if (
      j.updated_at !== prior.updated_at ||
      j.is_archived === archived ||
      j.company !== prior.company ||
      !reviewable(j) ||
      (!archived && exclusionReason(j, state.guopinExclusions))
    )
      throw Error("岗位已变化，请刷新后重试。");
    wanted.delete(j.id);
    return { ...j, ...(archived && j.gpSelected ? {gpSelected:undefined, gpPrepared:undefined} : {}), is_archived: archived, updated_at };
  });
  if (wanted.size) throw Error("岗位已变化，请刷新后重试。");
  return { ...state, jobs };
}

// Store the explicit button scope, even when an employer has just one opening.
export function excludeJobs(state, targets, scope, id) {
  const base = targets[0];
  if (!base || !["company", "job"].includes(scope))
    throw Error("请选择排除范围。");
  const rules = state.guopinExclusions || [];
  const rule = {
    id,
    scope,
    company: base.company,
    ...(scope === "job"
      ? {
          role: base.role,
          location: base.location,
          posting: postingId(base),
        }
      : {}),
    targets: targets.map((j) => j.id),
  };
  const expected = archiveTargets(state.jobs, base, scope === "company");
  const ids = new Set(rule.targets);
  if (
    !expected.length ||
    expected.length !== targets.length ||
    expected.some(
      (j) =>
        !ids.has(j.id) ||
        !matchesExclusion(rule, j) ||
        exclusionReason(j, rules),
    )
  )
    throw Error("岗位或排除范围已变化，请重新核对。");
  return {
    ...setArchived(state, targets, true),
    guopinExclusions: [rule, ...rules],
  };
}

export function liftExclusion(state, id) {
  const rules = state.guopinExclusions || [];
  const rule = rules.find((r) => r.id === id);
  if (!rule) throw Error("排除规则已变化，请刷新后重试。");
  const remaining = rules.filter((r) => r.id !== id);
  const ids = new Set(rule.targets);
  // Never restore older independent archives or jobs still covered by another rule.
  const restore = state.jobs.filter(
    (j) =>
      ids.has(j.id) &&
      j.is_archived &&
      reviewable(j) &&
      matchesExclusion(rule, j) &&
      !exclusionReason(j, remaining),
  );
  const next = { ...state, guopinExclusions: remaining };
  return restore.length ? setArchived(next, restore, false) : next;
}
