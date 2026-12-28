import { it, expect } from "vitest";
import { pendingJobs } from "../src/pendingJobs";

const day = "2026-08-10";
const cn = { source: "国聘网", status: "to_apply", events: [], deadline: day };
const jp = { ...cn, source: "LinkedIn", linkedin_country: "JP", deadline: "" };
const ra = {
  ...cn,
  source: "R-Agent",
  r_agent: { observed: "open", platform_id: "42" },
  deadline: "2026-08-11",
};
it("orders the three channels and respects region selection", () => {
  const jobs = [jp, ra, cn];
  expect(pendingJobs(jobs, day, "all").map((x) => x.job)).toEqual([cn, ra, jp]);
  expect(pendingJobs(jobs, day, "CN").map((x) => x.job)).toEqual([cn]);
});
it("omits sent, uncertain, archived and expired entries", () => {
  expect(
    pendingJobs(
      [
        ra,
        { ...cn, events: [{ status: "applied" }] },
        { ...cn, is_archived: true },
        { ...cn, deadline: "2026-08-09" },
        { ...jp, applied_date: day },
        { ...ra, r_agent: { observed: "review" } },
      ],
      day,
      "all",
      [{ id: "42", observed: "requested" }],
    ),
  ).toEqual([]);
});
