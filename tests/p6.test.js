import { expect, it } from "vitest";
import {
  blankState,
  newJob,
  newResume,
  parseBackup,
  stateSchema,
} from "../src/model";
import { agenda, newAction } from "../src/mail";
import { deadlines, policyFor, policyKeys } from "../src/planRules";
import { calendarPlans } from "../src/advance";
import { dailyDigest } from "../src/planner";
import { planTasks, fitToday } from "../src/dayPlan";
import { reviewFor } from "../src/reviewGate";
import { formFor, requirements } from "../src/kitRules";
import { predecessors, resumeImpact, suggestedBase } from "../src/resumeImpact";

const day = "2030-01-03",
  clock = day + "T12:00",
  at = "2030-01-05T12:00";
const job = (patch = {}) =>
  newJob({
    company: "Example Labs",
    role: "Analyst",
    source: "日本官网",
    ...patch,
  });
const message = (id, jobId, time = at) => ({
  id,
  jobId,
  source: "paste",
  subject: "Example ES deadline",
  body: "",
  from: "",
  receivedAt: "",
  updated: new Date().toISOString(),
  actions: ["deadline", "assessment", "interview"].map((kind) => ({
    ...newAction(),
    at: time,
    timeType: "deadline",
    uncertain: false,
    kind,
  })),
});
const backup = (s) =>
  parseBackup(JSON.stringify({ app: "OfferFlow", data: s }));
it("shows a single cutoff per linked instant with all originals, separating appointments, batches and unlinked sources", () => {
  const j = job(),
    other = job(),
    m = message("notice", j.id),
    events = agenda({
      jobs: [j, other],
      mail: [m, message("other", other.id), message("free", "")],
    });
  events.push(
    { kind: "apply", job: j, at },
    { kind: "deadline", job: j, at: "2030-01-05T12:01" },
    { kind: "deadline", job: j, at: "2030-01-11" },
    { kind: "deadline", job: j, at: "2030-01-18" },
    { kind: "deadline", job: j, at: "2030-01-03T10:00" },
    { kind: "interview", at: "2030-01-04T10:00" },
    { kind: "deadline", at, uncertain: true },
  );
  const groups = deadlines(events, clock);
  expect(groups.map((g) => g.band)).toEqual([0, 0, 0, 1, 2]);
  expect(groups.find((g) => g.rows[0].job === j).rows).toHaveLength(4);
  expect(dailyDigest(events, [], clock).due).toHaveLength(3);
  expect(
    deadlines([{ kind: "deadline", at: "2030-01-05", mail: m }], clock)[0].band,
  ).toBe(1);
});
it("keeps the remaining assessment and interview after the ES is completed and preserves manual prep", () => {
  const j = job(),
    m = message("one", j.id),
    s = { ...blankState(), jobs: [j], mail: [m] };
  const [first] = calendarPlans(agenda(s), day);
  m.actions[0].done = true;
  const p = { completed: [first.steps[0].key] };
  const [plan] = calendarPlans(agenda(s), day, p, [], s);
  expect(plan.steps[0].done).toBe(true);
  expect(plan.next.label).not.toContain("报名");
  expect(plan.next.label).toMatch(/测评.*面试/);
  expect(plan.unknown).toBe(true);
  expect(plan.target).toBe("2030-01-04");
  expect(plan.effort).toBe(55);
  m.actions[1].done = true;
  expect(calendarPlans(agenda(s), day, p)[0].next.label).toBe("准备面试");
});
it("uses explicit official duration only, reserves a full block before a meeting and reports overcapacity", () => {
  const m = message("one", "");
  m.actions = [
    { ...m.actions[1], duration: 75, minutes: 20 },
    {
      ...m.actions[2],
      timeType: "meeting",
      at: "2030-01-05T11:30",
      minutes: 60,
    },
  ];
  const state = backup({ ...blankState(), mail: [m] });
  const list = planTasks({
    agenda: agenda(state),
    clock,
    ranked: [],
    overdue: [],
  });
  const a = list.find((x) => x.row.limit);
  expect(a.latest).toBe("2030-01-05T10:15");
  expect(a.cost).toBe(85);
  expect(a.unknown).toBe(false);
  expect(fitToday([a], "30")).toEqual([a]);
  expect(
    planTasks({
      agenda: agenda(state),
      clock: "2030-01-05T10:30",
      ranked: [],
      overdue: [],
    }).find((x) => x.row.limit).short,
  ).toBe(true);
});
it("separates policy levels and holds even after backup and never releases a global hold implicitly", () => {
  const a = job({ direct_cohort: "Spring" }),
    b = job({ role: "Designer", direct_cohort: "Spring" }),
    c = job({ role: "Writer" }),
    d = job({ company: "Example Labs International" });
  const keys = policyKeys(a, "Spring");
  const planning = {
    policies: {
      [keys.company]: { type: "backup", hold: false },
      [keys.batch]: { type: "priority", hold: true },
      [keys.role]: { type: "dream", hold: false },
      [keys.job]: { type: "practice", hold: false },
    },
  };
  const s = backup({ ...blankState(), jobs: [a, b, c, d], planning });
  expect([a, b, c, d].map((j) => policyFor(s.planning, j).type)).toEqual([
    "practice",
    "priority",
    "backup",
    undefined,
  ]);
  expect(reviewFor(s, b).blocked.join()).toContain("等待简历修订");
  expect(reviewFor(s, a).blocked.join()).not.toContain("等待简历修订");
  expect(policyFor({ ...planning, goal: { hold: true } }, a).hold).toBe(true);
  expect(policyFor(planning, job()).type).toBe("dream");
});
it("adapts to saved application packages and receipts without marking submission", () => {
  const j = job(),
    f = formFor(j);
  const s = {
    ...blankState(),
    jobs: [j],
    mail: [message("one", j.id)],
    applicationForms: [f],
  };
  const plan = () => calendarPlans(agenda(s), day, {}, [], s)[0];
  expect(plan().next.label).toContain("继续申请包");
  f.checks = requirements(j, f);
  expect(plan().next.label).toContain("最终附件");
  s.mail[0].actions.push({ ...newAction(), kind: "receipt", done: true });
  expect(plan().next.label).toContain("回执");
  expect(j.applied_date).toBeFalsy();
});
it("matches a revised resume to its language, dependent draft, ES and practice, leaving submitted versions untouched", () => {
  const old = {
      ...newResume(),
      name: "Analyst",
      resume_draft: "Built an analysis tool",
    },
    next = {
      ...newResume(),
      name: "Analyst-v2",
      resume_draft: "Built a Python analysis tool",
    };
  const ja = {
    ...newResume(),
    name: "Analyst",
    resume_draft: "分析を担当しました",
  };
  const j = job({
    linkedin_jd: "Python",
    journey: {
      jd: "Python",
      research: "",
      due: "",
      log: [],
      ai: { prep: "Practice", letter: "Built an analysis tool" },
    },
  });
  const copy = {
    ...newResume(j),
    basisId: old.id,
    resume_draft: "Analysis tool",
  };
  const sent = job({
    status: "applied",
    desk: { resumeId: old.id, group: "", receipt: "" },
  });
  const s = stateSchema.parse({
    ...blankState(),
    jobs: [j, sent],
    resumes: [old, ja, copy],
    applicationForms: [
      { ...formFor(j), resumeId: copy.id, updated: new Date().toISOString() },
    ],
  });
  const before = JSON.stringify(s);
  expect(suggestedBase(predecessors(s.resumes, next), next).id).toBe(old.id);
  const impact = resumeImpact(s, old, next);
  expect(impact.affected).toHaveLength(1);
  expect(impact.affected[0].reasons.join()).toMatch(/申请稿.*Python.*面试/);
  expect(impact.frozen[0].id).toBe(sent.id);
  expect(resumeImpact(s, old, ja).affected).toEqual([]);
  expect(JSON.stringify(s)).toBe(before);
});

it("moves a checked preparation step forward instead of replaying older suggestions", () => {
  const rows = agenda({ jobs: [], mail: [message("demo", "")] });
  const [p] = calendarPlans(rows, day);
  const [next] = calendarPlans(rows, day, { completed: [p.next.key] });
  expect(next.next.day > day).toBe(true);
  expect(next.next.active).toBe(false);
  expect(deadlines(rows, clock)).toHaveLength(1);
});
it("avoids overlapping test reservations across independent jobs", () => {
  const mail = ["first", "second"].map((id) => {
    const m = message(id, "");
    m.actions = [{ ...m.actions[1], duration: 60 }];
    return m;
  });
  const list = planTasks({
    agenda: agenda({ mail, jobs: [] }),
    clock,
    ranked: [],
    overdue: [],
  });
  expect(list.map((x) => x.latest).sort()).toEqual([
    "2030-01-05T10:00",
    "2030-01-05T11:00",
  ]);
});
