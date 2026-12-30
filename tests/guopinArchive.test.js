import { test, expect } from "vitest";
import { archiveTargets, setArchived } from "../src/guopinDecisions";
import { blankState, newJob } from "../src/model";

const job = (props = {}) =>
  newJob({
    company: "Example",
    source: "国聘网",
    role: "Analyst",
    ...props,
  });
const stateOf = (...jobs) => ({ ...blankState(), jobs });

test("single and company actions select only eligible jobs in the same channel", () => {
  const a = job(),
    b = job({ role: "Researcher", status: "to_review" });
  const c = job({ role: "Developer", status: "resume_in_progress" });
  const others = [
    job({ company: "Example Labs" }),
    job({ source: "LinkedIn" }),
    job({ status: "abandoned" }),
    job({ status: "applied" }),
    job({ is_archived: true }),
    job({ desk: { uncertain: true } }),
    job({ events: [{ status: "applied", at: a.created_at }] }),
    job({ desk: { recorded: a.created_at } }),
    job({ applied_date: "2025-06-01" }),
  ];
  const jobs = [a, ...others, b, c];
  expect(archiveTargets(jobs, b)).toEqual([b]);
  expect(archiveTargets(jobs, a, true)).toEqual([a, b, c]);
  for (const other of others.slice(1))
    expect(archiveTargets(jobs, other)).toEqual([]);
  const unknown = job({ company: "待补充" });
  expect(
    archiveTargets([unknown, job({ company: "待补充" })], unknown, true),
  ).toEqual([]);
});

test("archive and undo preserve job details, history and unrelated records", () => {
  const a = job({
    notes: "Draft",
    next_action: "Review",
    materials_status: "resume_ready",
  });
  const b = job({ role: "Developer" }),
    jp = job({ source: "日本官网" });
  const state = stateOf(a, b, jp),
    before = structuredClone(state);
  const archived = setArchived(
    state,
    archiveTargets(state.jobs, a, true),
    true,
  );
  const changed = archived.jobs.slice(0, 2);
  expect(changed).toEqual(
    [a, b].map((j) => ({
      ...j,
      is_archived: true,
      updated_at: expect.any(String),
    })),
  );
  expect(archived.jobs[2]).toEqual(jp);
  const restored = setArchived(archived, changed, false);
  expect(
    restored.jobs.map((j, i) => ({
      ...j,
      updated_at: before.jobs[i].updated_at,
    })),
  ).toEqual(before.jobs);
  expect(state).toEqual(before);
});

test("reject stale or ineligible batches atomically", () => {
  const a = job(),
    b = job(),
    state = stateOf(a, b);
  const stale = { ...b, updated_at: "2001-01-01T00:00:00.000Z" };
  expect(() => setArchived(state, [a, stale], true)).toThrow();
  for (const skipped of [
    job({ status: "applied" }),
    job({ desk: { uncertain: true } }),
    job({ source: "LinkedIn" }),
  ])
    expect(() =>
      setArchived(stateOf(a, skipped), [a, skipped], true),
    ).toThrow();
  expect(a.is_archived).toBe(false);
});
