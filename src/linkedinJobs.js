import { serviceFor, mynaviId } from "./mynavi";
import Papa from "papaparse";
import { newJob, safeUrl, validDate, dateKey } from "./model";
export const isLinked = (j) =>
  !!j.linkedin_country || /^linkedin$/i.test(j.source.trim());
export const market = (j) =>
  j.direct_country ||
  j.linkedin_country ||
  (/中国|上海|北京|深圳|广州|China|Shanghai|Beijing|Shenzhen/i.test(j.location)
    ? "CN"
    : "JP");
export const norm = (s) => s.normalize("NFKC").toLowerCase().replace(/\s/g, "");
export function jobId(raw) {
  if (!raw) return "";
  try {
    const u = new URL(raw);
    if (
      !safeUrl(raw) ||
      !/(^|\.)linkedin\.com$/i.test(u.hostname) ||
      !u.pathname.startsWith("/jobs/")
    )
      return "";
    const id =
      u.pathname.match(/^\/jobs\/view\/(?:[^/]*-)?(\d+)\/?$/)?.[1] ||
      u.searchParams.get("currentJobId");
    return /^\d+$/.test(id) ? id : "";
  } catch {
    return "";
  }
}
export function prepare(raw, jobs, country, mynavi = false) {
  const identify = mynavi ? mynaviId : jobId;
  const seen = new Set(jobs.map((j) => identify(j.job_link)).filter(Boolean));
  const rows = [],
    errors = [],
    duplicates = [];
  const input = raw.trimEnd().replace(/^\uFEFF/, "");
  const delimiter = input.includes("\t")
    ? "\t"
    : input.split("\n")[0].includes(",")
      ? ","
      : "\t";
  const parsed = Papa.parse(input, { delimiter, skipEmptyLines: "greedy" });
  if (parsed.errors.length)
    return { rows, duplicates, errors: ["表格引号或格式有误"] };
  parsed.data.forEach((cells, i) => {
    let [url, company, role, location, method, external, deadline, jd] = cells.map(
      (x) => x.trim(),
    );
    if (!i && /^(url|link|job_link|链接|岗位链接)$/i.test(url)) return;
    const id = identify(url);
    if (
      !id ||
      (mynavi && /^easy/i.test(method)) ||
      cells.length > (mynavi ? 7 : 8) ||
      (external && !safeUrl(external)) ||
      (deadline && !validDate(deadline)) ||
      (method &&
        !/^(官网|external( apply)?|easy( apply)?|待确认)$/i.test(method))
    )
      return errors.push("第 " + (i + 1) + " 行");
    if (seen.has(id)) return duplicates.push(id);
    seen.add(id);

    const direct = external || /^(官网|external)/i.test(method);
    rows.push(
      newJob({
        company: company || "待补充",
        role: role || (mynavi ? "待补充岗位" : "LinkedIn #" + id),
        location: location || "",
        source: mynavi ? serviceFor(url) : "LinkedIn",
        ...(jd ? { linkedin_jd: jd } : {}),
        linkedin_country: mynavi ? undefined : country,
        job_link: mynavi
          ? url
          : "https://www.linkedin.com/jobs/view/" + id + "/",
        direct_country: direct ? country : undefined,
        external_url: external || "",
        easy_apply: !direct && /^easy/i.test(method),
        deadline: deadline || "",
      }),
    );
  });
  return { rows, duplicates, errors };
}
export const sentDay = (j) =>
  j.applied_date ||
  j.events
    .filter((e) => e.status === "applied")
    .map((e) => dateKey(new Date(e.at)))
    .sort()[0] ||
  "";
export function patchJobs(state, ids, changes, belongs = isLinked) {
  const at = new Date().toISOString();
  return {
    ...state,
    jobs: state.jobs.map((j) => {
      if (!ids.has(j.id) || !belongs(j)) return j;
      const next = { ...j, ...changes, updated_at: at };
      if (next.status !== j.status) {
        next.registering = false;
        next.events = [...j.events, { status: next.status, at }];
      }
      return next;
    }),
  };
}

export function mergePosting(state, row, country) {
  if (!/^\d{1,20}$/.test(row.id) || typeof row.id !== "string")
    throw Error("岗位编号无效");
  const job_link = "https://www.linkedin.com/jobs/view/" + row.id + "/";
  const old = state.jobs.find((j) => jobId(j.job_link) === row.id);
  if (old && !isLinked(old)) return state;
  const job =
    old ||
    newJob({
      source: "LinkedIn",
      linkedin_country: country,
      job_link,
      ...(row.term ? { status: "to_review", linkedin_term: row.term } : {}),
    });
  const updated = {
    ...job,
    company:
      job.company && job.company !== "待补充"
        ? job.company
        : row.company || "待补充",
    role:
      job.role && job.role !== "LinkedIn #" + row.id
        ? job.role
        : row.role || "LinkedIn #" + row.id,
    location: job.location || row.location || "",
    linkedin_jd: job.linkedin_jd || row.jd || "",
    easy_apply: job.easy_apply || (!job.direct_country && !!row.easy),
    updated_at: new Date().toISOString(),
  };
  return {
    ...state,
    jobs: old
      ? state.jobs.map((j) => (j === old ? updated : j))
      : [...state.jobs, updated],
  };
}
