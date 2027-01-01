import { policyFor } from "./planRules";
import { formFor, kitProgress, packData } from "./kitRules";
import { preflight } from "./preparation";
import { postingOf } from "./jobPacket";
import { jobFacts, localTime, pastCutoff } from "./lifecycle";
import { relationships, restrictions } from "./relations";
import { assess, indexJobs, langFor, channel } from "./deskRules";
import { exclusionReason } from "./guopinExclusions";
import { sameData } from "./model";
import { skillsIn, contains } from "./positioning";

export function changesBetween(a = "", b = "") {
  const lines = (s) =>
    s
      .split(/\n/)
      .map((x) => x.trim())
      .filter(Boolean);
  const before = lines(a),
    after = lines(b);
  function diff(from, to) {
    const counts = new Map();
    for (const line of to) counts.set(line, (counts.get(line) || 0) + 1);
    return from.filter((line) => {
      if (!counts.get(line)) return true;
      counts.set(line, counts.get(line) - 1);
      return false;
    });
  }
  return {
    added: diff(after, before),
    removed: diff(before, after),
    reordered: before.join("\n") !== after.join("\n"),
  };
}
export function reviewFor(s, j, observed = new Map()) {
  const obs = observed.get(j.r_agent?.platform_id);
  const info = jobFacts(j, obs),
    old = s.applicationReviews?.find((r) => r.id === j.id);
  const f = s.applicationForms?.find((x) => x.jobId === j.id) || formFor(j);
  const { cv, review, files, issues } = packData(s, j, f, obs);
  const { steps, done, total } = kitProgress(j, f);
  const related = relationships(s, observed);
  const warning = related.warning(j);
  const others = related.forJob(j);
  const desk = channel(j) ? assess(j, indexJobs(s)) : null;
  const blocked = [...issues, ...(desk?.blocks || [])];
  const warnings = [
    warning,
    ...restrictions(j),
    ...preflight(j, cv, langFor(j), s.jobs, s.library, review),
    ...(desk?.flags || []),
  ].filter(Boolean);
  if (j.source === "国聘网") {
    const reason = exclusionReason(j, s.guopinExclusions);
    if (reason) blocked.push(reason);
  }
  if (!info.pending)
    blocked.push(
      info.receipt ? "先核对回执，避免重复投递" : "当前状态不开放交审",
    );
  if (pastCutoff(info.end, localTime(Date.now())))
    blocked.push("已过申请截止时间");
  const policy = policyFor(s.planning,j);
  if (policy.hold) blocked.push(policy.type==="pause"?"已暂缓，在企业档案调整策略后再交审":"等待简历修订，解除后再交审");
  if (others.some((x) => x.same && x.submitted))
    blocked.push("已确认同一岗位有投递记录");
  if (
    s.mail?.some(
      (m) => m.jobId === j.id && m.actions.some((a) => a.kind === "receipt"),
    )
  )
    blocked.push("已有关联回执，请先核实实际投递");
  if (cv?.is_template || (cv?.job_id && cv.job_id !== j.id))
    blocked.push("请重新选择本岗位简历");
  if (done < total)
    blocked.push("核对申请包清单与必填题 · " + done + "/" + total);
  const jd = postingOf(j);
  const terms = skillsIn(jd);
  const body = files
    .map((x) => x.body)
    .filter(Boolean)
    .join("\n");
  const hit = terms.filter((k) => contains(body, k));
  const emphasis = f.strategy || "综合";
  const scope = JSON.stringify([
    j.company,
    j.role,
    j.source,
    j.job_link,
    j.external_url,
    j.location,
    jd,
    j.notes,
    info.end,
    j.desk?.choice,
    j.direct_country,
    j.guopin?.posting,
    j.r_agent?.platform_id,
    f.updated,
    f.checks,
    f.documentIds,
    j.direct_draft?.no_file,
    steps,
    cv?.id,
    cv?.name,
    cv?.updated_at,
    emphasis,
    warnings,
    others.map((o) => [o.job.id, o.submitted, o.same]),
    f.rows.map((r) => [
      r.prompt,
      r.required,
      r.limit,
      r.language,
      r.format,
      r.breaks,
      r.unit,
    ]),
  ]);
  const current = !!old && old.scope === scope && sameData(old.files, files);
  const phase = info.submitted
    ? "submitted"
    : !old
      ? "draft"
      : !current
        ? "changed"
        : old.phase === "ready" && blocked.length
          ? "blocked"
          : old.phase;
  return {
    old,
    phase,
    files,
    scope,
    blocked: [...new Set(blocked)],
    warnings: [...new Set(warnings)],
    emphasis,
    cv,
    hit,
    missing: terms.filter((k) => !hit.includes(k)),
    jd,
    others,
  };
}
// Check the reviewed content again inside the workspace transaction.
export function recordReview(s, id, expected, phase, note, observed) {
  const j = s.jobs.find((x) => x.id === id);
  if (!j) throw Error("岗位已移除");
  const r = reviewFor(s, j, observed);
  if (
    r.scope !== expected.scope ||
    !sameData(r.files, expected.files) ||
    !sameData(r.old, expected.old)
  )
    throw Error("内容已更新，请重新核对。");
  if (r.phase === "submitted" || (phase !== "revise" && r.blocked.length))
    throw Error(r.blocked[0] || "已经投递");
  if (phase === "ready" && r.phase !== "review")
    throw Error("材料发生变化，请重新交审。");
  const ticket = {
    id,
    at: new Date().toISOString(),
    phase,
    scope: r.scope,
    files: r.files,
    cv: r.cv?.name || "",
    emphasis: r.emphasis,
    note: note.trim(),
  };
  return {
    ...s,
    applicationReviews: [
      ticket,
      ...(s.applicationReviews || []).filter((x) => x.id !== id),
    ],
  };
}
