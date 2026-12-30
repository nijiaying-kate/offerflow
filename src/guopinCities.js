import { z } from "zod";
import { gpPreview, GP } from "./deskRules";
import { validDate, guopinDecisionSchema } from "./model";
import { employerKey, exclusionReason, postingId } from "./guopinExclusions";
import { reviewable } from "./guopinDecisions";
import { priorityLabel, priorityDeadline } from "./guopinRank";

export const cityNames = ["上海", "杭州", "成都"];
export function citiesFor(location = "") {
  return cityNames.filter((c) =>
    new RegExp(
      "(?:^|[、，,;；/|·\\s（(「-])(?:中国)?(?:浙江省?|四川省?)?" +
        c +
        "(?!路|街|大道|银行|公司|大学|站)",
    ).test(location),
  );
}
export const beijingTime = (now = Date.now()) =>
  new Date(now + 28800000).toISOString().slice(0, 19).replace("T", " ");
const key = (j) =>
  postingId(j) || [j.company, j.role, j.location].map(employerKey).join("|");
const protectedUnits = (jobs) =>
  new Set(
    jobs
      .filter((j) => j.source === GP && priorityLabel(j))
      .map((j) => employerKey(j.company)),
  );
function sortTime(j) {
  const d =
    validDate(j.deadline) && j.deadline ? priorityDeadline(j, true) : "";
  if (!d) return "9999-12-31 99";
  return d.length === 10 ? d + " 99" : d.length === 16 ? d + ":00" : d;
}
export function cityList(jobs, rules, decided, now = Date.now()) {
  const clock = beijingTime(now),
    protectedSet = protectedUnits(jobs),
    seen = new Set(
      jobs
        .filter((j) => j.source === GP && (!reviewable(j) || j.is_archived))
        .map(key),
    );
  const entries = [];
  for (const job of jobs) {
    if (
      job.source !== GP ||
      seen.has(key(job)) ||
      protectedSet.has(employerKey(job.company)) ||
      !reviewable(job) ||
      job.is_archived ||
      exclusionReason(job, rules)
    )
      continue;
    const cities = citiesFor(job.location),
      end = sortTime(job),
      decision = decided(job);
    if (!cities.length || end <= clock || !decision) continue;
    seen.add(key(job));
    entries.push({
      job,
      cities,
      end,
      decision,
      stamp: job.deadline ? priorityDeadline(job, true) : "",
    });
  }
  return entries.sort(
    (a, b) =>
      a.end.localeCompare(b.end) ||
      a.decision.order - b.decision.order ||
      a.job.company.localeCompare(b.job.company, "zh"),
  );
}

const field = z.string().trim().min(1).max(220);
const data = z
  .array(
    z
      .object({
        company: field,
        role: field,
        location: field,
        job_link: field,
        deadline: z.string().refine((d) => !d || validDate(d)),
        notes: z.string().max(18000),
        role_category: field,
        group: field,
        limit: z.number().int().min(1).max(99).optional(),
        decision: guopinDecisionSchema,
      })
      .strict(),
  )
  .min(1)
  .max(500);

export function reviewedRows(raw, state, now = Date.now()) {
  const rows = data.parse(JSON.parse(raw)),
    clock = beijingTime(now);
  const protectedSet = protectedUnits(state.jobs);
  const seen = new Set(state.jobs.filter((x) => x.source === GP).map(key));
  const preview = gpPreview(
    rows,
    state.jobs,
    clock.slice(0, 10),
    state.guopinExclusions,
  );
  return preview.map(({ job, problem }, i) => {
    const r = rows[i],
      id = postingId(r);
    if (
      !id ||
      r.decision.posting !== id ||
      !citiesFor(r.location).length ||
      protectedSet.has(employerKey(r.company))
    )
      return { problem: "非目标岗位" };
    if (problem || seen.has(id)) return { problem: problem || "重复" };
    if (sortTime(job) <= clock) return { problem: "已截止" };
    seen.add(id);
    return {
      job: {
        ...job,
        role_category: r.role_category,
        desk: { ...job.desk, group: r.group, limit: r.limit },
        guopin: { decision: r.decision },
      },
    };
  });
}
export function mergeReviews(state, raw, ids, now = Date.now()) {
  const incoming = reviewedRows(raw, state, now)
    .filter((r) => r.job)
    .map((r) => r.job);
  if (
    !incoming.length ||
    incoming.length !== ids.length ||
    incoming.some((j, i) => postingId(j) !== ids[i])
  )
    throw Error("岗位或排除清单已变化，请重新核对");
  const batch = crypto.randomUUID();
  return {
    ...state,
    jobs: [
      ...state.jobs,
      ...incoming.map((j) => ({ ...j, import_batch_id: batch })),
    ],
  };
}
