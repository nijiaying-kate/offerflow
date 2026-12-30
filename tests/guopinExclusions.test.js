import { expect, test } from "vitest";
import {
  archiveTargets,
  excludeJobs,
  liftExclusion,
} from "../src/guopinDecisions";
import { exclusionReason } from "../src/guopinExclusions";
import { gpPreview, importGP, collectLeads, queueOf } from "../src/deskRules";
import {
  blankState,
  newJob,
  parseBackup,
  removeEntry,
  stateSchema,
  upsert,
} from "../src/model";
import { commitImport } from "../src/importer";

const job = (n, changes = {}) =>
  newJob({
    company: "Example（East）",
    role: "Role " + n,
    source: "国聘网",
    location: "City",
    status: "to_review",
    deadline: "2099-06-10",
    job_link: "https://www.iguopin.com/job/detail?id=90000000000000000" + n,
    ...changes,
  });
const make = (...jobs) => stateSchema.parse({ ...blankState(), jobs });
const fresh = (s) => parseBackup(JSON.stringify({ app: "OfferFlow", data: s }));
const entry = (j) => [
  "CN",
  j.job_link,
  j.company,
  j.role,
  j.location,
  "数据分析",
];
const exclude = (s, j, scope) =>
  fresh(
    excludeJobs(
      s,
      archiveTargets(s.jobs, j, scope === "company"),
      scope,
      scope + "-rule",
    ),
  );
const blocked = (s, j) => exclusionReason(j, s.guopinExclusions);
test("an employer with a single opening is still excluded across batches, even after the archive row is deleted", () => {
  const a = job(1),
    b = job(2, { company: " EXAMPLE (East) " }),
    c = job(3, { company: "Example（East） Lab" });
  const result = exclude(make(a), a, "company");
  expect(result.jobs[0].is_archived).toBe(true);
  const s = fresh(removeEntry(result, "jobs", a.id));
  expect(blocked(s, b)).toBe("已排除此公司");
  expect(blocked(s, c)).toBe("");
  expect(blocked(s, { ...b, source: "LinkedIn" })).toBe("");
  expect(collectLeads(s, [entry(b), entry(c)]).jobs.map((x) => x.role)).toEqual(
    [c.role],
  );
  expect(
    gpPreview([b, c], s.jobs, undefined, s.guopinExclusions).map(
      (x) => x.problem,
    ),
  ).toEqual(["已排除此公司", ""]);
  expect(() => importGP(s, [b], new Set([0]))).toThrow();
  expect(() => commitImport(s, [{ job: b }], "国聘网", "csv")).toThrow();
  expect(() => upsert(s, "jobs", b)).toThrow();
  expect(importGP(s, [b, c], new Set([1])).jobs[0].company).toBe(c.company);
  expect(blocked(liftExclusion(s, "company-rule"), b)).toBe("");
});
test("job exclusions match exact long IDs including tracked URLs but not sibling postings", () => {
  const a = job(1),
    b = job(2, { role: a.role }),
    c = job(3);
  const s = exclude(make(a, b), a, "job");
  expect(s.jobs[1].is_archived).toBe(false);
  expect(
    blocked(s, { ...a, role: "Renamed", job_link: a.job_link + "&ref=other" }),
  ).toBe("已排除此岗位");
  expect(blocked(s, b)).toBe("");
  expect(blocked(s, c)).toBe("");
  expect(blocked(s, { ...a, source: "日本官网" })).toBe("");
  expect(
    collectLeads(s, [
      entry({ ...a, job_link: a.job_link + "&campaign=test" }),
      entry(c),
    ]).jobs.map((j) => j.role),
  ).toEqual([a.role, b.role, c.role]);
  expect(() =>
    upsert(s, "jobs", { ...s.jobs[0], is_archived: false }),
  ).toThrow();
  const undone = liftExclusion(s, "job-rule");
  expect(undone.jobs[0].is_archived).toBe(false);
  expect(undone.guopinExclusions).toHaveLength(0);
});
test("an exact job without a URL uses employer, role and location together", () => {
  const a = job(1, { job_link: "" });
  const s = exclude(make(a), a, "job");
  expect(blocked(s, job(1))).toBe("已排除此岗位");
  for (const field of ["role", "company", "location"])
    expect(blocked(s, { ...a, [field]: "Different" })).toBe("");
});
test("undoing a company block preserves earlier job blocks, applications, ordinary archives and other sources", () => {
  const a = job(1),
    b = job(2),
    c = job(3, { company: "Example (East)" }),
    d = job(4, { status: "applied" }),
    e = job(5, { is_archived: true }),
    jp = job(6, { source: "日本官网" });
  const initial = make(a, b, c, d, e, jp);
  expect(initial.guopinExclusions).toBeUndefined();
  const s = exclude(exclude(initial, a, "job"), b, "company");
  expect(s.jobs.map((j) => j.is_archived)).toEqual([
    true,
    true,
    true,
    false,
    true,
    false,
  ]);
  expect(s.jobs.slice(3)).toEqual(initial.jobs.slice(3));
  expect(queueOf(s, "国聘网")).toHaveLength(0);
  const after = liftExclusion(s, "company-rule");
  expect(after.jobs.map((j) => j.is_archived)).toEqual([
    true,
    false,
    false,
    false,
    true,
    false,
  ]);
  expect(blocked(after, a)).toBe("已排除此岗位");
  expect(blocked(after, job(8))).toBe("");
  expect(
    liftExclusion(after, "job-rule").jobs.map((j) => j.is_archived),
  ).toEqual(initial.jobs.map((j) => j.is_archived));
});
test("changes between preview and click cannot silently widen a company action", () => {
  const a = job(1),
    b = job(2);
  expect(() => excludeJobs(make(a, b), [a], "company", "stale")).toThrow();
  expect(() => excludeJobs(make(a, b), [a, b], "job", "stale")).toThrow();
  expect(() =>
    excludeJobs(
      make(a),
      [{ ...a, updated_at: "2001-01-01T00:00:00Z" }],
      "company",
      "stale",
    ),
  ).toThrow();
});
