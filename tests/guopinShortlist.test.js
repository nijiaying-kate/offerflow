import { test, expect, vi } from "vitest";
import { blankState, newJob, stateSchema } from "../src/model";
import {
  shortlist,
  toggleShortlist,
  selectedJobs,
  prepareBatch,
  packet,
  batchRows,
} from "../src/guopinShortlist";
import { openReviews } from "../extension/guopinBatch";
import { setArchived } from "../src/guopinDecisions";
const url = (i) => "https://www.iguopin.com/job/detail?id=" + i;
const item = (i, over = {}) =>
  newJob({
    source: "国聘网",
    status: "to_review",
    role: "算法" + i,
    company: "示例" + i,
    job_link: url(i),
    location: "上海",
    notes: "校招 机器学习",
    deadline: "2099-01-01",
    gpSelected: new Date().toISOString(),
    ...over,
  });
const sample = (jobs) => stateSchema.parse({ ...blankState(), jobs });
test("selection survives serialization, is reversible and not an application", () => {
  const s = sample([item(1, { gpSelected: undefined })]);
  const on = stateSchema.parse(toggleShortlist(s, s.jobs[0]));
  expect(selectedJobs(on)).toHaveLength(1);
  expect(toggleShortlist(on, on.jobs[0]).jobs[0].gpSelected).toBeUndefined();
  expect(setArchived(on, on.jobs, true).jobs[0].gpSelected).toBeUndefined();
  expect(() => toggleShortlist(on, s.jobs[0])).toThrow();
});
test("first ten only prepares those ten; no real receipt or state change", () => {
  const s = sample(Array.from({ length: 13 }, (_, i) => item(i + 1)));
  const preview = batchRows(s, 10);
  expect(preview).toHaveLength(10);
  const out = stateSchema.parse(prepareBatch(s, preview, 10));
  expect(out.jobs.filter((j) => j.gpPrepared)).toHaveLength(10);
  expect(
    out.jobs.every((j) => !j.applied_date && j.status === "to_review"),
  ).toBe(true);
  expect(batchRows(s, Infinity)).toHaveLength(13);
  expect(() => prepareBatch(out, preview, 10)).toThrow();
  expect(packet(s, preview[0]).answers).toHaveLength(0);
});
test("stale, duplicate, protected, quota, expired and social jobs are not opened", () => {
  const s = sample([
    item(1, { company: "A", desk: { limit: 1 } }),
    item(2, { company: "A", desk: { limit: 1 } }),
    item(3, { status: "applied" }),
    item(4, { job_link: url(3) + "&utm_source=test" }),
    item(5, { is_archived: true }),
    item(6, { location: "外地", notes: "社会招聘" }),
    item(7, { notes: "【必投 · 示例 1/1】" }),
    item(8, { deadline: "2001-01-01" }),
    item(9, { desk: { uncertain: true } }),
  ]);
  expect(batchRows(s, Infinity)).toHaveLength(1);
  expect(
    shortlist(s).some((x) => x.reasons.some((t) => t.includes("保留名额"))),
  ).toEqual(true);
  expect(
    shortlist(s).some((x) => x.reasons.some((t) => t.includes("本批已达"))),
  ).toEqual(true);
});
test("midnight is Beijing time; separate scopes stay separate", () => {
  const s = sample([
    item(1, {
      deadline: "2099-01-01",
      notes: "【报名截止】2099-01-01 00:00:00（北京时间）",
    }),
  ]);
  expect(shortlist(s, Date.parse("2098-12-31T16:00:00Z"))[0].reasons).toContain(
    "已截止",
  );
});
test("only canonical review and posting links, no repeated tabs", async () => {
  const api = {
    query: async () => [{ url: url(1) + "&tracking=test" }],
    create: vi.fn(),
  };
  expect(await openReviews([url(1), url(2), url(2)], api)).toBe(2);
  expect(api.create).toHaveBeenCalledTimes(1);
  for (const bad of [
    "https://c.iguopin.com/submit?job_id=1",
    url(3) + "&token=bad",
    "https://example.com/",
    "javascript:void(0)",
  ])
    expect(await openReviews([bad], api)).toBe(0);
});

test("keep an exact review template, reject unrelated portals, and prefer the reviewed resume label", () => {
  const portal =
    "https://c.iguopin.com/apply?job_id=7&project_id=91&resume_id=38&template_id=15";
  const s = sample([
    item(7, {
      role_category: "示例版",
      guopin: {
        decision: {
          portal,
          posting: "7",
          order: 1,
          reason: "test",
          quota: "example",
          label: "能投",
          reviewed: "2024-01-01",
        },
      },
    }),
  ]);
  const row = shortlist(s)[0];
  expect(row.url).toBe(portal);
  expect(packet(s, row).name).toBe("示例版");
  s.jobs[0].guopin.decision.portal = portal.replace("job_id=7", "job_id=8");
  expect(shortlist(s)[0].url).toBe(url(7));
  s.jobs[0].guopin.decision.portal = portal.split("&")[0];
  expect(shortlist(s)[0].url).toBe(url(7));
});
