import { test, expect } from "vitest";
import { summarize, urgency, getPlatforms } from "../src/channels";
import { newJob, blankState, parseBackup } from "../src/model";
test("agent requests count once per job, interviews and offers once per company", () => {
  const agent = (id, status, company = "Example") =>
    newJob({
      company,
      role: "Role",
      source: "R-Agent",
      status,
      r_agent: { platform_id: id, observed: "requested" },
    });
  const a = agent("1", "to_review"),
    b = agent("2", "interviewing", "Ｅxample"),
    c = agent("3", "offer");
  c.events.push(
    { status: "applied", at: new Date().toISOString() },
    { status: "interviewing", at: new Date().toISOString() },
  );
  const d = agent("4", "to_review", "Other");
  d.r_agent.observed = "open";
  const stats = summarize([a, b, c, d]);
  expect(stats).toMatchObject({
    companies: 1,
    roles: 3,
    offers: 1,
    interviews: 1,
    submitted: 1,
  });
  expect(summarize([a, b, c, d], new Set(["4"])).roles).toBe(4);
});
test("older backups open without modifying jobs", () => {
  const s = blankState();
  const data = parseBackup(JSON.stringify({ app: "OfferFlow", data: s }));
  expect(data).toEqual(s);
  expect(getPlatforms(data)[0].name).toBe("R-Agent");
  expect(urgency("2026-12-31", "2026-12-24")).toBe("soon");
  expect(urgency("2026-12-27", "2026-12-24")).toBe("urgent");
});
