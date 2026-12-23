import { it, expect } from "vitest";
import {
  analyze,
  importRagent,
  rescoreJobs,
  workConditions,
  salaryEligibility,
  parseRagentRows,
  verifyHistory,
} from "../src/ragent";
import { blankState } from "../src/model";
const item = {
  company: "Example",
  role: "Product designer",
  description: "Design and prototyping",
  salary: "200〜300万",
  observed: "open",
  platform_id: "12",
};
const job = { ...item, r_agent: item };
it("uses only user-supplied criteria for exclusions", () => {
  expect(analyze(job).eligibility).toBe("pass");
  expect(analyze(job, { exclude: ["DESIGN"] }).eligibility).toBe("exclude");
  expect(analyze(job, { minimum_salary: 3200000 }).eligibility).toBe("exclude");
  expect(analyze(job, { keywords: ["design"] }).score).toBeGreaterThan(
    analyze(job).score,
  );
  expect(analyze(job, {}, undefined, { weekend: true }).eligibility).toBe(
    "unknown",
  );
});
it("keeps incomplete salaries unresolved", () => {
  expect(salaryEligibility("unspecified")).toBe("unknown");
  expect(salaryEligibility("100万円")).toBe("pass");
});
it("preserves status and history when rescoring an existing role", () => {
  const first = importRagent(blankState(), [item], {}).state;
  const second = importRagent(first, [item], {}).state;
  expect(second.jobs.length).toBe(1);
  const result = rescoreJobs(second, { keywords: ["design"] });
  expect(result.jobs[0].events).toEqual(first.jobs[0].events);
  expect(result.jobs[0].status).toBe(first.jobs[0].status);
});
it("only verifies the matching role", () => {
  const first = importRagent(blankState(), [item], {}).state;
  const update = { ...item, id: "12", title: item.role, observed: "closed" };
  expect(verifyHistory(first, [update], {}).jobs[0].r_agent.observed).toBe(
    "closed",
  );
  expect(
    verifyHistory(first, [{ ...update, title: "Other" }], {}).jobs[0].r_agent
      .observed,
  ).toBe("open");
});
it("parses labeled rows", () =>
  expect(parseRagentRows("company\trole\nExample\tDesigner")[0].role).toBe(
    "Designer",
  ));
it.each([
  ["土日休み", true],
  ["土曜日出勤", false],
  ["休日出勤手当", null],
])("handles schedule evidence %s", (description, expected) =>
  expect(workConditions({ r_agent: { description } }).weekend).toBe(expected),
);
