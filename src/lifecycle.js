// Derived views only. Never replace an imported platform status or invent a date.
const submitted = new Set([
  "applied",
  "waiting_for_response",
  "assessment",
  "interviewing",
  "offer",
]);
const before = new Set([
  "to_review",
  "to_apply",
  "registering",
  "resume_in_progress",
]);
export function hasSubmission(job, observed) {
  return Boolean(
    job.applied_date ||
    job.requested_at ||
    job.desk?.recorded ||
    job.r_agent?.observed === "requested" ||
    observed === "requested" ||
    submitted.has(job.status) ||
    job.events?.some((e) => submitted.has(e.status)),
  );
}
export function awaitingReply(job, observed) {
  return (
    !job.is_archived &&
    (["applied", "waiting_for_response"].includes(job.status) ||
      (before.has(job.status) &&
        hasSubmission(job, observed) &&
        !job.events?.some((e) =>
          ["assessment", "interviewing", "offer", "rejected"].includes(
            e.status,
          ),
        )))
  );
}
export function candidate(job, observed) {
  return (
    !job.is_archived &&
    before.has(job.status) &&
    !hasSubmission(job, observed) &&
    !job.events?.some((e) => e.status === "rejected")
  );
}
export function needsReceipt(job) {
  return Boolean(
    job.direct_receipt_pending ||
    job.desk?.uncertain ||
    (!hasSubmission(job) &&
      (job.desk?.receipt?.trim() || job.submission?.receipt?.trim())),
  );
}
export function pendingApplication(job, observed) {
  return (
    candidate(job, observed) &&
    !needsReceipt(job) &&
    job.direct_deadline_rule !== "closed" &&
    job.r_agent?.observed !== "closed" &&
    observed !== "closed"
  );
}
export function localTime(date) {
  const d = new Date(date);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export function cutoff(job) {
  return job.deadline && job.direct_cutoff_time
    ? localTime(job.deadline + "T" + job.direct_cutoff_time + ":00+09:00")
    : job.deadline || "";
}
export function expired(job, clock) {
  const end = cutoff(job);
  return Boolean(end && end < clock.slice(0, end.length));
}
export function observations(rows) {
  return new Map((rows || []).map((r) => [r.id, r.observed]));
}
