import { it, expect, vi, afterEach } from "vitest";
import { blankState, newJob, stateSchema } from "../src/model";
import {
  intentOf,
  safeIntent,
  matchingRows,
  dailyDigest,
  saveBatchFit,
  constraints,
} from "../src/planner";
import { learning, respondToSuggestion } from "../src/learning";
import {
  readMeter,
  changeSettings,
  metered,
  recordReuse,
} from "../src/taskMeter";
import { taskFor } from "../src/resumeSkillTask";

const make = (props = {}) =>
  newJob({
    company: "Example",
    role: "Data Analyst",
    linkedin_jd: "Must know SQL",
    ...props,
  });
const empty = () => stateSchema.shape.memory.parse({});
afterEach(() => vi.unstubAllGlobals());
it("limits natural-language planning to public routes and local filters", () => {
  expect(intentOf("重新筛选日本的 AI Research Scientist")).toMatchObject({
    intent: "compare",
    market: "JP",
    query: "AI Research Scientist",
  });
  expect(intentOf("明天准备日语技术面试")).toMatchObject({
    intent: "practice",
    language: "日本語",
    focus: "日本語 技术面",
  });
  expect(intentOf("帮我自动投递岗位").intent).toBe("unknown");
  expect(
    safeIntent({ intent: "send", market: "other", language: "other" }),
  ).toMatchObject({ intent: "unknown", market: "", language: "" });
  const rows = [
    { job: make(), region: "CN" },
    { job: make(), region: "JP" },
  ];
  expect(matchingRows(rows, intentOf("看看日本数据分析岗位"))).toEqual([
    rows[1],
  ]);
  expect(constraints(rows[0])).toEqual(["Must know SQL"]);
});
it("includes date-only deadlines at day end and counts distinct actionable messages", () => {
  const rows = [
    { kind: "reply", mail: { id: "1" } },
    { kind: "reply", mail: { id: "1" } },
    { kind: "interview", at: "2030-05-10T11:00" },
    { kind: "assessment", at: "2030-05-10T11:20" },
  ];
  const ranked = [
    "2030-05-10",
    "2030-05-11",
    "2030-05-12",
    "2030-05-12T08:00",
  ].map((end) => ({ end, job: make() }));
  const d = dailyDigest(rows, ranked, "2030-05-10T10:00");
  expect(d.due).toHaveLength(3);
  expect(d.interviews).toHaveLength(1);
  expect(d.replies).toBe(1);
  expect(d.conflicts).toHaveLength(1);
});
it("writes batch fit in place without changing platform data and rejects unavailable or changed jobs", () => {
  const job = make({ source: "LinkedIn" });
  const state = { ...blankState(), jobs: [job] };
  const data = saveBatchFit(
    state,
    job,
    { decision: "review", evidence: "SQL" },
    "key",
  );
  expect(data.jobs[0].journey.jd).toBe("Must know SQL");
  expect(data.jobs[0].source).toBe("LinkedIn");
  expect(state.jobs[0].journey).toBeUndefined();
  expect(() => saveBatchFit(data, job, {}, "key")).toThrow();
  expect(() => saveBatchFit(state, job, {}, "key", "requested")).toThrow();
});
it("requires repeated independent signals and explicit confirmation", () => {
  const s = {
    ...blankState(),
    jobs: Array.from({ length: 3 }, () => make({ local_favorite: true })),
  };
  const suggestion = learning(s).suggestions[0];
  expect(suggestion.field).toBe("roles");
  expect(s.memory).toBeUndefined();
  expect(respondToSuggestion(empty(), suggestion, true).roles).toBe(
    "Data Analyst",
  );
  s.memory = respondToSuggestion(empty(), suggestion, false);
  expect(learning(s).suggestions).toHaveLength(0);
  s.memory = empty();
  s.sameJobPairs = [[s.jobs[0].id, s.jobs[1].id]];
  expect(learning(s).suggestions).toHaveLength(0);
  const lesson = respondToSuggestion(
    empty(),
    { field: "lesson", value: "Review JOIN" },
    true,
  );
  expect(lesson.lessons[0].share).toBe(false);
});
it("applies a daily cap even to failed dispatches and excludes local reuse and all prompt data", async () => {
  const db = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (k) => db.get(k),
    setItem: (k, v) => db.set(k, v),
  });
  vi.stubGlobal("window", new EventTarget());
  await changeSettings({ limit: 1, mode: "deep" });
  await expect(
    metered("fit", null, async () => {
      throw Error("private");
    }),
  ).rejects.toThrow();
  await recordReuse("fit");
  const run = vi.fn();
  await expect(metered("fit", null, run)).rejects.toThrow("上限");
  expect(run).not.toHaveBeenCalled();
  expect(readMeter()).toMatchObject({ mode: "deep", count: 1, reused: 1 });
  expect(JSON.stringify(readMeter())).not.toContain("private");
});
it("keeps a single writing policy even for copied resume skill tasks", () => {
  expect(
    taskFor("resume-assistant", { resume_draft: "Existing" }, null, "JD", ""),
  ).toContain("进取型");
});
it("warns only on unmatched quantitative claims without requiring literal translations", async () => {
  const { metricReview } = await import("../src/writing");
  expect(
    metricReview("Efficiency +10% / 3倍, ROI 2.5%", "改善 10 ％ / 3 倍"),
  ).toEqual(["2.5%"]);
});
