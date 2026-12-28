import { isLinked, market } from "./linkedinJobs";

export function pendingJobs(jobs, today, country, rows = []) {
  const blocked = new Set(
    rows.filter((r) => r.observed !== "open").map((r) => r.id),
  );
  const result = [];
  for (const job of jobs) {
    if (
      job.status !== "to_apply" ||
      job.is_archived ||
      job.applied_date ||
      job.requested_at ||
      (job.deadline && job.deadline < today) ||
      job.events.some((e) =>
        [
          "applied",
          "assessment",
          "interviewing",
          "waiting_for_response",
          "offer",
          "rejected",
        ].includes(e.status),
      )
    )
      continue;
    const channel = isLinked(job) ? "LinkedIn" : job.source;
    if (!["LinkedIn", "国聘网", "R-Agent"].includes(channel)) continue;
    const region =
      channel === "国聘网" ? "CN" : channel === "R-Agent" ? "JP" : market(job);
    if (country !== "all" && country !== region) continue;
    if (
      channel === "R-Agent" &&
      (job.r_agent?.observed !== "open" || blocked.has(job.r_agent.platform_id))
    )
      continue;
    result.push({ job, channel });
  }
  return result.sort((a, b) =>
    (a.job.deadline || "9999-12-31").localeCompare(
      b.job.deadline || "9999-12-31",
    ),
  );
}
