import { it, expect } from "vitest";
import {
  goalFor,
  readGoal,
  calendarPlans,
  watched,
  adjustments,
} from "../src/advance";
import { planTasks, fitToday } from "../src/dayPlan";
import { agenda, newAction, readMessage, calendarFile } from "../src/mail";
import { timing, collisions } from "../src/schedule";
import { dailyDigest } from "../src/planner";
import { reviewFor, recordReview, changesBetween } from "../src/reviewGate";
import {
  blankState,
  newJob,
  newResume,
  parseBackup,
  removeEntry,
  stateSchema,
} from "../src/model";
import { formFor, requirements } from "../src/kitRules";

const clock = "2027-01-01T20:00",
  day = clock.slice(0, 10);
const testJob = (company = "Aster", patch = {}) =>
  newJob({ company, source: "日本官网", role: "Researcher", ...patch });
const at = "2027-01-03T23:59";
const mail = (id, jobId, kinds = ["deadline", "assessment", "interview"]) => ({
  id,
  jobId,
  source: "paste",
  subject: "Aster｜ES、适性考试、AI 面试完成期限",
  body: "",
  from: "team",
  actions: kinds.map((kind) => ({
    ...newAction(),
    kind,
    at,
    uncertain: false,
    minutes: 60,
  })),
});
it("separates completion limits from calendar slots with manual overrides", () => {
  const m = mail("notice", "");
  const state = { jobs: [], mail: [m] };
  const rows = agenda(state);
  expect(rows.map((r) => r.limit)).toEqual([false, true, true]);
  expect(collisions(rows, clock)).toEqual([]);
  expect(timing(rows[1], "2027-01-04T00:01")).toBe("late");
  expect(calendarFile(m, 1)).not.toContain("DTEND:");
  const digest = dailyDigest(rows, [], "2027-01-02T12:00");
  expect(digest.due).toHaveLength(1);
  expect(digest.interviews).toHaveLength(0);
  for (const a of m.actions) a.timeType = "meeting";
  expect(collisions(agenda(state), clock)).toHaveLength(1);
  expect(calendarFile(m, 1)).toContain("DTEND:");
});
it("reads three obligations in one dated sentence", () => {
  const m = readMessage(
    {
      id: "msg",
      subject: "新卒招聘",
      body: "ES、适性考试和 AI 面试完成期限 2027年1月3日 23:59 日本时间。",
      receivedAt: "2026-12-22T00:00:00.000Z",
    },
    "paste",
  );
  expect(m.actions.map((a) => a.kind).sort()).toEqual([
    "assessment",
    "deadline",
    "interview",
  ]);
  expect(agenda({ jobs: [], mail: [m] }).filter((x) => x.limit)).toHaveLength(
    2,
  );
});
it("keeps separate legal entities, shifts a late step forward and retains the actual deadline", () => {
  const j = testJob(),
    b = testJob("Aster Data");
  const planning = { targets: [" Aster "] };
  expect(watched(planning, b.company)).toBe(false);
  const rows = agenda({
    jobs: [j, b],
    mail: [mail("1", j.id), mail("2", b.id, ["deadline"])],
  });
  const [a, c] = calendarPlans(rows, day, planning);
  expect(a.rows).toHaveLength(3);
  expect(a.steps[0].day).toBe("2026-12-13");
  expect(c.steps[0].day).toBe("2026-12-20");
  expect(a.carry).toBeGreaterThan(0);
  planning.completed = [a.next.key];
  expect(calendarPlans(rows, day, planning)[0].next.key).not.toBe(a.next.key);
  expect(rows[0].at).toBe(at);
});
it("flags deadline changes only on matching job and mailbox, plus unmapped receipts", () => {
  const j = testJob(),
    one = mail("1", j.id, ["deadline"]),
    two = mail("2", j.id, ["deadline"]),
    three = mail("3", "", ["receipt"]);
  two.actions[0].at = "2027-01-02";
  const s = { jobs: [j], mail: [one, two, three] };
  expect(adjustments(s, agenda(s))).toHaveLength(2);
  two.mailbox = "guopin";
  expect(adjustments(s, agenda(s))).toHaveLength(1);
});
it("accepts scoped planning directives and preserves review holds past expiry", () => {
  expect(readGoal("这周优先准备 Aster", day)).toEqual({
    focus: "Aster",
    until: "2027-01-03",
  });
  expect(readGoal("今天只想做日本求职", day).market).toBe("JP");
  expect(readGoal("今天状态不好，安排简单一点", day).mode).toBe("light");
  expect(readGoal("等老师改完简历再投递", day).hold).toBe(true);
  expect(
    goalFor({ goal: { market: "CN", hold: true, until: day } }, "2027-01-02"),
  ).toEqual({ hold: true });
  expect(readGoal("帮我比较这几个岗位", day)).toBeNull();
});
it("keeps hard deadlines in rest mode and promotes a target outside the first five", () => {
  const ranked = Array.from({ length: 11 }, (_, i) => ({
    job: testJob("Example " + i),
    bucket: "可以投递",
    score: 15 - i,
  }));
  const rows = agenda({ jobs: [], mail: [mail("1", "")] });
  const items = planTasks({
    agenda: rows,
    ranked,
    overdue: [],
    clock,
    planning: { targets: ["Example 10"] },
  });
  expect(items[1].row.job.company).toBe("Example 10");
  expect(fitToday(items, "rest")).toHaveLength(1);
  expect(fitToday(items, "research")).toHaveLength(1);
  expect(fitToday(items, "sprint")).toHaveLength(5);
  expect(fitToday(items, "light")[0].risk).toBe(true);
  expect(fitToday(items.slice(1), "rest")).toEqual([]);
});
function setup(source = "日本官网") {
  const j = testJob("Aster", { source });
  const cv = {
    ...newResume(j),
    resume_draft: "Created SQL tools",
    original: { name: "Aster.pdf", ext: "pdf", data: "JVBERi0=" },
  };
  const form = {
    ...formFor(j),
    updated: new Date().toISOString(),
    resumeId: cv.id,
    checks: requirements(j, formFor(j)),
  };
  return stateSchema.parse({
    ...blankState(),
    jobs: [j],
    resumes: [cv],
    applicationForms: [form],
  });
}
it("reviews a specific packet locally and invalidates both stale clicks and stale approval", () => {
  const s = setup(),
    j = s.jobs[0];
  const waiting = recordReview(s, j.id, reviewFor(s, j), "review", "");
  const reviewed = recordReview(
    waiting,
    j.id,
    reviewFor(waiting, j),
    "ready",
    "OK",
  );
  expect(reviewFor(reviewed, j).phase).toBe("ready");
  expect(reviewed.jobs).toEqual(s.jobs);
  const recovered = parseBackup(
    JSON.stringify({ app: "OfferFlow", data: reviewed }),
  );
  expect(reviewFor(recovered, recovered.jobs[0]).phase).toBe("ready");
  const edit = {
    ...reviewed,
    resumes: [{ ...s.resumes[0], resume_draft: "New SQL text" }],
  };
  expect(reviewFor(edit, j).phase).toBe("changed");
  expect(() =>
    recordReview(edit, j.id, reviewFor(waiting, j), "ready", ""),
  ).toThrow();
  expect(removeEntry(reviewed, "jobs", j.id).applicationReviews).toEqual([]);
});
it("includes all channels and blocks a hold, an open receipt, or a known duplicate", () => {
  for (const source of [
    "国聘网",
    "LinkedIn",
    "R-Agent",
    "日本官网",
    "国内官网",
    "Mynavi",
  ]) {
    const s = setup(source),
      j = s.jobs[0];
    s.planning = { goal: { hold: true } };
    expect(reviewFor(s, j).blocked.join()).toContain("等待简历修订");
    expect(() =>
      recordReview(s, j.id, reviewFor(s, j), "review", ""),
    ).toThrow();
  }
  const s = setup(),
    j = s.jobs[0];
  expect(
    reviewFor({ ...s, mail: [mail("1", j.id, ["receipt"])] }, j).blocked.join(),
  ).toContain("关联回执");
  const b = testJob("Other", { status: "applied" });
  const pair = [[b.id, j.id].sort()];
  expect(
    reviewFor(
      { ...s, jobs: [j, b], sameJobPairs: pair, jobPairs: pair },
      j,
    ).blocked.join(),
  ).toContain("同一岗位");
});
it("compares text without hiding removal of a repeated line", () => {
  expect(changesBetween("Alpha\nBeta\nBeta", "Beta\nGamma")).toMatchObject({
    removed: ["Alpha", "Beta"],
    added: ["Gamma"],
  });
});
