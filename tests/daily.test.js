import { test, expect } from "vitest";
import { accumulate, applicationDays, offset, duration } from "../src/daily";
import { upsert, blankState, newJob, parseBackup } from "../src/model";
test("first applied survives later changes, repeat marking and archiving", () => {
  const jobs = [
    {
      is_archived: true,
      events: ["applied", "interviewing", "applied"].map((status, i) => ({
        status,
        at: new Date(2026, 11, 21 + i, 16).toISOString(),
      })),
    },
    { events: [] },
  ];
  const days = applicationDays(jobs);
  expect([...days.keys()]).toEqual(["2026-12-21"]);
  expect(days.get("2026-12-21")[0].job).toBe(jobs[0]);
});
test("new job created directly with applied status is recorded", () => {
  const job = {
    ...newJob({ company: "Test", role: "Analyst" }),
    status: "applied",
  };
  expect(applicationDays(upsert(blankState(), "jobs", job).jobs).size).toBe(1);
});
test("midnight split and overlapping tab time", () => {
  const t = new Date(2026, 11, 31, 23, 59, 57).getTime();
  const u = accumulate({ days: {} }, t, t + 5000);
  accumulate(u, t + 2000, t + 7000);
  expect(u.days).toEqual({ "2026-12-31": 3000, "2027-01-01": 4000 });
  expect(offset("2026-12-31", 1)).toBe("2027-01-01");
  expect(duration(3660000)).toBe("1 小时 1 分");
  const data = { ...blankState(), daily_usage: u.days };
  expect(parseBackup(JSON.stringify({ app: "OfferFlow", data }))).toEqual(data);
});

test("undated requests stay separate and corrected dates take priority", () => {
  const request = { events: [], r_agent: { observed: "requested" } };
  const jobs = [
    request,
    {
      ...request,
      applied_date: "2026-11-09",
      requested_at: "2026-12-24T05:00:00Z",
    },
  ];
  expect(applicationDays(jobs).get("unknown")).toHaveLength(1);
  expect(applicationDays(jobs).get("2026-11-09")).toHaveLength(1);
});
