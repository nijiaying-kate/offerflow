import { identity, quota } from "./deskRules";
import { hasSubmission } from "./lifecycle";
import { norm } from "./linkedinJobs";
import { channelName } from "./outcomes";
const company = (j) =>
  norm(j.company).replace(
    /^(株式会社|有限会社)|(?:株式会社|有限责任公司|股份有限公司|有限公司|co\.,?ltd\.?|inc\.)$/g,
    "",
  );
const keys = (j) =>
  [j.job_link, j.external_url]
    .map(identity)
    .filter((k) => k && !/^https:\/\/[^/]+\/?$/.test(k));
const pair = (a, b) => [a, b].sort();
export function linkJobs(s, a, b, enabled) {
  if (a === b || ![a, b].every((id) => s.jobs.some((j) => j.id === id)))
    throw Error("岗位已变更，请重新核对");
  const [x, y] = pair(a, b);
  const other = ([i, k]) => !((i === x && k === y) || (i === y && k === x));
  const jobPairs = (s.jobPairs || []).filter(other);
  if (enabled) jobPairs.push([x, y]);
  if (!enabled && s.sameJobPairs)
    return { ...s, jobPairs, sameJobPairs: s.sameJobPairs.filter(other) };
  return { ...s, jobPairs };
}
// A historical comparison link does not necessarily describe the same opening.
export function markSameJob(s, a, b, enabled) {
  const key = JSON.stringify(pair(a, b));
  const matches = (p) => JSON.stringify(pair(...p)) === key;
  if (a === b || !s.jobPairs?.some(matches))
    throw Error("关联已变化，请重新核对");
  const sameJobPairs = (s.sameJobPairs || []).filter((p) => !matches(p));
  if (enabled) sameJobPairs.push(pair(a, b));
  return { ...s, sameJobPairs };
}
export function relationships(state, observed = new Map(), facts) {
  const same = new Set(
    (state.sameJobPairs || []).map((p) => JSON.stringify(pair(...p))),
  );
  const byCompany = new Map(),
    byUrl = new Map(),
    byRole = new Map(),
    pairs = new Map(),
    byId = new Map();
  function add(map, k, j) {
    if (!k) return;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(j);
  }
  const name = (j) =>
    !j.company || /^(待补充|未知|unknown)$/i.test(j.company) ? "" : company(j);
  const role = (j, employer = name(j)) => employer && JSON.stringify([employer, norm(j.role)]);
  const submitted = (j) => facts?.get(j)?.submitted ?? hasSubmission(j, observed.get(j.r_agent?.platform_id));
  const priorEmployers = new Map();
  for (const j of state.jobs) {
    byId.set(j.id, j);
    const employer = name(j);
    if (employer && submitted(j)) add(priorEmployers, employer, j);
    add(byCompany, employer, j);
    add(byRole, role(j, employer), j);
    for (const k of keys(j)) add(byUrl, k, j);
  }
  for (const [a, b] of state.jobPairs || []) {
    if (byId.has(a) && byId.has(b)) {
      add(pairs, a, byId.get(b));
      add(pairs, b, byId.get(a));
    }
  }
  const duplicates = (j) =>
    new Set(
      [
        ...(pairs.get(j.id) || []),
        ...(byRole.get(role(j)) || []),
        ...keys(j).flatMap((k) => byUrl.get(k) || []),
      ].filter((x) => x.id !== j.id),
    );
  function forJob(j) {
    const likely = duplicates(j);
    const linked = new Set(pairs.get(j.id));
    return [...new Set([...likely, ...(byCompany.get(name(j)) || [])])]
      .filter((x) => x.id !== j.id)
      .map((job) => ({
        job,
        source: channelName(job),
        submitted: submitted(job),
        linked: linked.has(job),
        same: same.has(JSON.stringify(pair(j.id, job.id))),
        similar: likely.has(job),
      }))
      .sort(
        (a, b) =>
          b.linked - a.linked ||
          b.similar - a.similar ||
          b.submitted - a.submitted,
      );
  }
  function warning(j) {
    const possible = duplicates(j);
    if ([...possible].some(submitted)) return "相似岗位已有投递记录";
    if (possible.size) return "有相似或已关联岗位";
    if (priorEmployers.get(name(j))?.some(x => x.id !== j.id))
      return "同公司另有投递";
    return "";
  }
  return { forJob, warning };
}
export function restrictions(job) {
  const limit = job.desk?.limit || quota(job.notes || "");
  const text = [
    job.notes,
    job.journey?.jd,
    job.linkedin_jd,
    job.r_agent?.description,
  ]
    .filter(Boolean)
    .join("\n");
  const hints = text
    .split(/[。\n；]/)
    .filter((s) =>
      /限报|限投|不可重复|不得重复|不能同时|每人.{0,10}(?:仅|最多)|併願不可|重複応募|再応募|only one application|cannot reapply|may not reapply/i.test(
        s,
      ),
    )
    .slice(0, 3)
    .map((s) => s.slice(0, 220));
  return [
    ...new Set(
      [
        limit && "本批次最多 " + limit + " 个志愿",
        job.guopin?.decision?.quota,
        job.direct_question,
        ...hints,
      ].filter(Boolean),
    ),
  ];
}
