import { test, expect } from "vitest";
import {
  previewDecisions,
  applyDecisions,
  decisionOf,
  decisionGroup,
  archiveTargets,
  setArchived,
} from "../src/guopinDecisions";
import { queueOf } from "../src/deskRules";
import { rank, priorityLabel } from "../src/guopinRank";
import { blankState, newJob, stateSchema } from "../src/model";

const records = ["能投", "条件投", "暂缓", "备选"].map((label, i) => ({
  label,
  order: i + 1,
  posting: "90000000000000000" + i,
  reason: "Example",
  quota: "Unknown",
  reviewed: "2026-01-02",
}));
const rows = records.map(({ posting }, i) =>
  newJob({
    company: "Example Labs",
    role: "Demo " + i,
    source: "国聘网",
    status: "to_review",
    job_link: "https://www.iguopin.com/job/detail?id=" + posting + "&ref=demo",
    notes:
      "【必投 · 示例院 2/4】\n【岗位要点】数据分析\n【申请动机草稿】Example",
    guopin: { proof: "Employer evidence", checked: false },
    deadline: "2099-01-01",
  }),
);
const state = stateSchema.parse({
  ...blankState(),
  jobs: [
    ...rows,
    newJob({ company: "Other", role: "Example", source: "LinkedIn" }),
  ],
});
const snapshot = previewDecisions(state.jobs, [
  { ...records[0], priorityOrder: 1 },
  ...records.slice(1),
]);
const result = stateSchema.parse(applyDecisions(state, snapshot));
test("review decisions survive persistence without asserting eligibility, adding jobs or affecting submissions", () => {
  expect(result.jobs.length).toBe(state.jobs.length);
  expect(result.jobs[4]).toEqual(state.jobs[4]);
  const jobs = result.jobs.slice(0, 4);
  expect(
    jobs.map((j) => decisionGroup(decisionOf(j, rank(j, "2026-01-01")))),
  ).toEqual(["能投", "能投", "暂缓", "备选"]);
  for (const [i, j] of jobs.entries()) {
    expect({
      ...j,
      guopin: state.jobs[i].guopin,
      updated_at: state.jobs[i].updated_at,
    }).toEqual(state.jobs[i]);
    expect(j.guopin).toMatchObject({
      proof: "Employer evidence",
      owner: "",
      checked: false,
    });
    expect(rank(j, "2026-01-01").bucket).toBe("待核实");
    expect(decisionOf(j, rank(j, "2100-01-01"))).toBeNull();
  }
  expect(priorityLabel(jobs[0]).order).toBe(1);
  expect(
    queueOf(result, "国聘网").filter((r) => r.bucket === "稍后"),
  ).toHaveLength(2);
  const fresh = previewDecisions(
    result.jobs,
    snapshot.map((x) => x.decision),
  );
  expect(applyDecisions(result, fresh)).toEqual(result);
  const archived = setArchived(
    result,
    archiveTargets(result.jobs, jobs[0], true),
    true,
  );
  expect(queueOf(archived, "国聘网")).toHaveLength(0);
  expect(archived.jobs[0].guopin.decision).toEqual(jobs[0].guopin.decision);
});
test("reject ambiguous, invalid, stale, or out of scope imports atomically", () => {
  for (const input of [
    [...records, records[0]],
    [{ ...records[0], posting: 1 }],
    [{ ...records[0], portal: "javascript:abc" }],
    [],
  ])
    expect(() => previewDecisions(rows, input)).toThrow();
  for (const jobs of [
    [...rows, rows[0]],
    rows.slice(1),
    [{ ...rows[0], status: "applied" }, ...rows.slice(1)],
  ])
    expect(() => previewDecisions(jobs, records)).toThrow();
  const edited = structuredClone(state);
  edited.jobs[0].updated_at = "2025-01-02T00:00:00.000Z";
  expect(() => applyDecisions(edited, snapshot)).toThrow();
  expect(edited.jobs[1].guopin.decision).toBeUndefined();
});
