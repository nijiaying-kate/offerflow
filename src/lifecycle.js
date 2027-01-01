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
export function awaitingReply(job, observed, applied = hasSubmission(job, observed)) {
  return (
    !job.is_archived &&
    (["applied", "waiting_for_response"].includes(job.status) ||
      (before.has(job.status) &&
        applied &&
        !job.events?.some((e) =>
          ["assessment", "interviewing", "offer", "rejected"].includes(
            e.status,
          ),
        )))
  );
}
export function candidate(job, observed, applied = hasSubmission(job, observed)) {
  return (
    !job.is_archived &&
    before.has(job.status) &&
    !applied &&
    !job.events?.some((e) => e.status === "rejected")
  );
}
export function needsReceipt(job) {
  return Boolean(
    job.direct_receipt_pending ||
    job.desk?.uncertain ||
    ((job.desk?.receipt?.trim() || job.submission?.receipt?.trim()) &&
      !hasSubmission(job)),
  );
}
function closed(job, observed) {
  return job.direct_deadline_rule === "closed" ||
    job.r_agent?.observed === "closed" || observed === "closed";
}
export function pendingApplication(job, observed) {
  return jobFacts(job, observed).pending;
}

// One immutable workspace snapshot. Platform evidence can change independently of a job.
export function jobFacts(job, observed) {
  const submitted = hasSubmission(job, observed);
  const eligible = candidate(job, observed, submitted);
  const receipt = needsReceipt(job);
  const stopped = closed(job, observed);
  return {
    submitted,
    waiting: awaitingReply(job, observed, submitted),
    candidate: eligible,
    receipt,
    stopped,
    pending: eligible && !receipt && !stopped,
    end: cutoff(job),
  };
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
  return pastCutoff(cutoff(job), clock);
}
export function pastCutoff(end, clock) {
  return Boolean(end && end < clock.slice(0, end.length));
}
export function observations(rows) {
  return new Map((rows || []).map((r) => [r.id, r.observed]));
}
