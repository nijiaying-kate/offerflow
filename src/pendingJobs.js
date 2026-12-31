import { pendingApplication } from "./lifecycle";
import { isLinked, market } from "./linkedinJobs";

export function pendingJobs(jobs, today, country, rows = []) {
  const blocked = new Set(
    rows.filter((r) => r.observed !== "open").map((r) => r.id),
  );
  const result = [];
  for (const job of jobs) {
    if (
      job.status !== "to_apply" ||
      !pendingApplication(job) ||
      (job.deadline && job.deadline < today)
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
