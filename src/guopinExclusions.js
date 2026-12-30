// Keep user opt-outs local and independent of the archived job's lifetime.
export const employerKey = (name) =>
  String(name || "")
    .normalize("NFKC")
    .replace(/\s+/g, "")
    .toLowerCase();

export function postingId(job) {
  try {
    const url = new URL(job.job_link);
    const ids = url.searchParams.getAll("id");
    if (
      url.protocol === "https:" &&
      /(^|\.)iguopin\.com$/.test(url.hostname) &&
      /^\/job(?:\/detail)?\/?$/.test(url.pathname) &&
      ids.length === 1 &&
      /^\d+$/.test(ids[0])
    )
      return ids[0];
  } catch {
    // Manually entered jobs may not have a URL.
  }
  return "";
}

export function matchesExclusion(rule, job) {
  if (job.source !== "国聘网") return false;
  const sameCompany = employerKey(rule.company) === employerKey(job.company);
  if (rule.scope === "company")
    return sameCompany && !!employerKey(job.company);
  const id = postingId(job);
  // Posting numbers are opaque strings. Never round them or block other
  // requisitions based on a title when both postings have distinct IDs.
  if (rule.posting && id) return rule.posting === id;
  const normalize = (v) =>
    String(v || "")
      .normalize("NFKC")
      .trim()
      .replace(/\s+/g, " ")
      .toLowerCase();
  return (
    sameCompany &&
    normalize(rule.role) === normalize(job.role) &&
    normalize(rule.location) === normalize(job.location)
  );
}

export function exclusionReason(job, rules = []) {
  const hit = rules.find((rule) => matchesExclusion(rule, job));
  if (!hit) return "";
  return hit.scope === "company" ? "已排除此公司" : "已排除此岗位";
}
