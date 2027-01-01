import { it, expect } from "vitest";
import { newJob, blankState } from "../src/model";
import { summarize } from "../src/channels";
import { agenda } from "../src/mail";
import { pendingJobs } from "../src/pendingJobs";

const day = "2027-05-01";
it("does not chase a deadline after an application was recorded", () => {
  const j = newJob({ status: "applied", deadline: day });
  expect(summarize([j], new Set(), day).due).toBe(0);
});
it("respects a receipt and historical progress even after a status edit", () => {
  for (const extra of [
    { desk: { recorded: "2027-05-01T01:00:00Z" } },
    { events: [{ status: "interviewing" }] },
    { direct_receipt_pending: true },
  ]) {
    const j = {
      ...newJob({ source: "LinkedIn", deadline: day, status: "to_apply" }),
      ...extra,
    };
    expect(agenda({ jobs: [j] })).toHaveLength(0);
    expect(pendingJobs([j], day, "all")).toHaveLength(0);
  }
});

import {
  awaitingReply,
  jobFacts,
  observations,
  cutoff,
  expired,
  localTime,
} from "../src/lifecycle";
import { outcomes } from "../src/outcomes";
import { groupApplications, applicationDays } from "../src/daily";
import { workQueue } from "../src/queueRules";
import { queueOf } from "../src/deskRules";
const clock = day + "T12:00";
const job = (source, extra = {}) =>
  newJob({
    company: source || "Other",
    role: "Role",
    job_link: "https://example.org/" + source,
    source,
    status: "to_apply",
    ...extra,
  });
it("shares pending, applied and undated records across the tracker and dashboard", () => {
  const rows = [
    job("One", { status: "applied" }),
    job("Two", { status: "waiting_for_response" }),
    job("Three", { requested_at: "2027-04-20T12:00:00Z" }),
    job("Four", { status: "interviewing" }),
    job("Five", { status: "offer" }),
    job("Six", { status: "applied", is_archived: true }),
  ];
  expect(rows.filter((j) => awaitingReply(j))).toEqual(rows.slice(0, 3));
  expect(
    applicationDays(rows)
      .get("unknown")
      .map((r) => r.job),
  ).toEqual([rows[1], rows[3], rows[4]]);
  expect(workQueue({ jobs: rows }, [], new Map(), clock)).toEqual([]);
});
it("unifies six sources, keeps one row per id, preserves platform holds and does not mutate data", () => {
  const state = {
    ...blankState(),
    jobs: [
      job("LinkedIn", { linkedin_country: "CN", desk: { uncertain: true } }),
      job("国聘网", { desk: { later: true } }),
      job("Mynavi", { deadline: day }),
      job("公司官网", { direct_country: "JP" }),
      job("R-Agent"),
      job(""),
      job("Old", { deadline: "2026-01-01" }),
      job("Archive", { is_archived: true }),
      job("Closed", { status: "abandoned" }),
    ],
  };
  const original = structuredClone(state);
  const rows = workQueue(state, queueOf(state), new Map(), clock);
  expect(rows.map((r) => r.source).sort()).toEqual(
    [
      "LinkedIn",
      "国聘网",
      "Mynavi",
      "日本官网",
      "R-Agent",
      "手动添加",
      "Old",
    ].sort(),
  );
  expect(new Set(rows.map((r) => r.job.id)).size).toBe(7);
  expect(rows[0].source).toBe("Mynavi");
  expect(rows.find((r) => r.source === "LinkedIn").bucket).toBe("需要核实");
  expect(rows.find((r) => r.source === "日本官网").bucket).toBe("材料待准备");
  expect(rows.at(-1).bucket).toBe("不考虑");
  expect(state).toEqual(original);
});
it("uses verified R-Agent observations and honors Japanese cutoff times", () => {
  const j = job("R-Agent", {
    deadline: day,
    r_agent: { platform_id: "5", observed: "open" },
  });
  const obs = observations([{ id: "5", observed: "requested" }]);
  expect(agenda({ jobs: [j] }, obs)).toEqual([]);
  expect(workQueue({ jobs: [j] }, [], obs, clock)).toEqual([]);
  expect(awaitingReply(j, obs.get("5"))).toBe(true);
  const jp = job("JP", { deadline: day, direct_cutoff_time: "12:00" });
  expect(cutoff(jp)).toBe(localTime(day + "T03:00:00Z"));
  expect(expired(jp, localTime(day + "T03:01:00Z"))).toBe(true);
});

it("shares the same application evidence across views and updates gates when time or platform state changes", () => {
  const agent = job("R-Agent", {
    deadline: day,
    r_agent: { platform_id: "5", observed: "open" },
  });
  const direct = job("JP", { deadline: day, direct_cutoff_time: "12:00" });
  const state = { jobs: [agent, direct, job("Mynavi", { status: "applied" })] };
  for (const status of ["open", "requested", "closed"]) {
    const obs = new Map([["5", status]]);
    const facts = new Map(
      state.jobs.map((j) => [j, jobFacts(j, obs.get(j.r_agent?.platform_id))]),
    );
    const history = outcomes(state, obs, facts);
    expect(history).toEqual(outcomes(state, obs));
    expect(groupApplications(history)).toEqual(
      applicationDays(state.jobs, obs),
    );
    expect(history.some((r) => r.job === agent && r.waiting)).toBe(
      status === "requested",
    );
    expect(agenda(state, obs, facts).some((r) => r.job === agent)).toBe(
      status === "open",
    );
    for (const minute of ["00", "01"]) {
      const now = localTime(day + "T03:" + minute + ":00Z");
      const rows = workQueue(state, [], obs, now, facts);
      expect(rows).toEqual(workQueue(state, [], obs, now));
      expect(rows.find((r) => r.job === direct).bucket === "不考虑").toBe(
        minute === "01",
      );
    }
  }
});
