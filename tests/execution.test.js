import { it, expect } from "vitest";
import Zip from "jszip";
import { agenda } from "../src/mail";
import {
  blankState,
  parseBackup,
  stateSchema,
  newJob,
  newResume,
  newMaterial,
  removeEntry,
  dateKey,
} from "../src/model";
import { fitToday, planTasks } from "../src/dayPlan";
import {
  formFor,
  kitChannel,
  requirements,
  packData,
  kitProgress,
  archivePack,
  buildZip,
} from "../src/kitRules";
import { parseForm } from "../src/formRules";
import { records } from "../src/knowledge";
import { sceneFor, openings, contacts } from "../src/Correspondence";
import { agentInput } from "../src/agents";
import { trainingPlan, cheatSheet } from "../src/Training";
import { accumulate, offset } from "../src/daily";
import {
  allocation,
  routeSource,
  attribution,
  expression,
} from "../src/allocation";
const stamp = new Date().toISOString();
const job = (extra = {}) =>
  newJob({
    company: "Example",
    role: "Data Scientist",
    source: "LinkedIn",
    ...extra,
  });
const backup = (s) =>
  parseBackup(JSON.stringify({ app: "OfferFlow", data: s }));
it("prioritizes deadlines, then work in progress, and fits the budget", () => {
  const a = job(),
    b = job(),
    c = job(),
    d = job();
  const ranked = [a, b, c, d].map((job, i) => ({
    job,
    bucket: "可以投递",
    score: 4 - i,
  }));
  const clock = "2026-12-01T11:00";
  const items = planTasks({
    clock,
    agenda: [{ id: "r", at: "2026-12-01T18:00", job: c, kind: "apply" }],
    ranked,
    overdue: [],
    forms: [{ ...formFor(b), updated: stamp }],
  });
  expect(fitToday(items, "auto").map((x) => x.row.job.id)).toEqual([
    c.id,
    b.id,
    a.id,
  ]);
  expect(fitToday(items, "30")).toHaveLength(1);
  expect(fitToday(items, "60")).toHaveLength(2);
  expect(fitToday(items, "light")).toHaveLength(1);
});
it("constructs an editable checklist for six channels and flags missing or overlong answers", () => {
  for (const source of [
    "R-Agent",
    "Mynavi",
    "日本官网",
    "国聘网",
    "国内官网",
    "LinkedIn",
  ]) {
    const j = job({ source });
    expect(kitChannel(j)).toBe(source);
    const f = {
      ...formFor(j),
      custom: "Extra document",
      rows: parseForm("自己PR 必須 2文字"),
    };
    expect(requirements(j, f)).toContain("Extra document");
    expect(kitProgress(j, f).done).toBe(0);
    f.rows[0].body = "研究者";
    expect(packData(blankState(), j, f).issues.join("")).toContain("超出上限");
    f.rows[0].body = "研究";
    expect(kitProgress(j, f).done).toBe(1);
  }
});
it("accepts blank optional answers, while still enforcing the final checklist", () => {
  const j = job({ status: "applied" });
  const f = {
    ...formFor(j),
    rows: parseForm("Optional question"),
    updated: stamp,
  };
  const state = { ...blankState(), jobs: [j], applicationForms: [f] };
  expect(kitProgress(j, f).done).toBe(1);
  expect(() => archivePack(state, j, f, [])).toThrow("清单");
});
it("makes a safe ZIP and archives only a confirmed application without changing the original", async () => {
  const j = job({ company: "../Demo\\Corp", status: "applied" });
  const r = {
    ...newResume(j),
    resume_draft: "Research",
    pdf_snapshot: "JVBERi0=",
  };
  const f = {
    ...formFor(j),
    updated: stamp,
    resumeId: r.id,
    checks: requirements(j, formFor(j)),
    strategy: "业务价值",
    files: [{ name: "a.pdf", data: "JVBERi0=", ext: "pdf" }],
  };
  const state = stateSchema.parse({
    ...blankState(),
    resumes: [r],
    jobs: [j],
    applicationForms: [f],
  });
  const expected = packData(state, j, f);
  const copy = archivePack(
    state,
    state.jobs[0],
    state.applicationForms[0],
    expected.files,
  );
  expect(copy.jobs[0].status).toBe("applied");
  expect(state.jobs[0].confirmedSnapshotId).toBeUndefined();
  expect(backup(copy).deskResumes[0].file.resume_draft).toBe("Research");
  const output = await buildZip(copy.packHistory[0]);
  const zip = await Zip.loadAsync(await output.data.arrayBuffer());
  expect(Object.keys(zip.files)).toHaveLength(3);
  expect(Object.keys(zip.files).every((k) => !/[\\/]/.test(k))).toBe(true);
  expect(() => archivePack(copy, copy.jobs[0], f, expected.files)).toThrow();
  expect(() =>
    archivePack(
      { ...state, jobs: [{ ...j, status: "to_apply" }] },
      j,
      f,
      expected.files,
    ),
  ).toThrow();
  expect(() => archivePack(state, j, f, [])).toThrow();
  const unlinked = backup(removeEntry(copy, "jobs", j.id));
  expect(unlinked.packHistory[0].jobId).toBe("");
  expect(unlinked.applicationForms[0].jobId).toBe("");
});
it("shares only explicitly confirmed contributions, excluding speculative benefits and generated versions", () => {
  const m = { ...newMaterial(), title: "Demo", body: "Evidence" };
  const s = {
    ...blankState(),
    materials: [m],
    projectStories: [
      {
        id: m.id,
        title: m.title,
        answers: ["Owned validation", "", "", "", "Speculative profit"],
        versions: [{ body: "draft" }],
      },
    ],
  };
  expect(records(s)).toHaveLength(1);
  s.projectStories[0].confirmed = true;
  expect(records(s)[1].body.trim()).toBe("Owned validation");
  expect(records({ ...s, materials: [] })).toHaveLength(0);
});
it("keeps correspondence scoped, identifies overlaps and excludes past or occupied slots", () => {
  const a = {
    id: "a",
    from: "HR <hr@example.org>",
    source: "outlook",
    subject: "面试邀请",
    body: "Private",
    actions: [{ kind: "interview", at: "2027-01-04T10:00", done: false }],
  };
  const b = { ...a, id: "b", from: "hr@example.org" };
  expect(sceneFor(a)).toBe("面试邀请");
  expect(sceneFor({ ...a, subject: "Interview rescheduled" })).toBe("面试改期");
  expect(
    contacts({ mail: [a, b, { ...b, id: "c", source: "guopin" }] }, a),
  ).toEqual([b]);
  const { conflicts, slots } = openings(
    { mail: [a, b] },
    a,
    Date.parse("2027-01-04T08:00"),
  );
  expect(conflicts).toHaveLength(1);
  expect(slots).not.toContain("2027-01-04T10:00");
  expect(
    agentInput("correspondence", {
      excerpt: "approved",
      profile: "private",
      mail: "raw",
      resume: "raw",
      body: "private",
    }),
  ).toEqual({ excerpt: "approved" });
});
it("links real and mock feedback and protects actual interview facts", () => {
  const j = job({ status: "interviewing" });
  const state = {
    ...blankState(),
    interviewNotes: [
      { jobId: j.id, questions: "Why this?", improve: "baseline" },
    ],
    mockSessions: [
      {
        jobId: j.id,
        at: stamp,
        report: "baseline",
        turns: [
          { question: "Why this", answer: "old" },
          { question: "Why this?", answer: "new" },
        ],
      },
    ],
    resumes: [{ ...newResume(j), resume_draft: "private" }],
  };
  expect(trainingPlan(state, j).topics[0].n).toBe(2);
  expect(trainingPlan(state, j).questions[0].attempts).toHaveLength(2);
  expect(cheatSheet(state, j)).not.toContain("private");
});
it("counts platform time once across overlapping windows, dates and backup", () => {
  const start = new Date("2027-01-05T23:59:58").getTime(),
    day = dateKey(new Date(start));
  const usage = accumulate({ days: {} }, start, start + 4000, "Mynavi");
  accumulate(usage, start + 1000, start + 6000, "LinkedIn");
  expect(usage.platforms[day].Mynavi).toBe(2000);
  expect(usage.platforms[offset(day, 1)].LinkedIn).toBe(2000);
  expect(
    backup({ ...blankState(), platform_usage: usage.platforms }).platform_usage,
  ).toEqual(usage.platforms);
  expect(routeSource("#r-agent", [])).toBe("R-Agent");
  expect(routeSource("#settings", [])).toBeUndefined();
  expect(routeSource("#journey/one/pack", [job({ id: "one" })])).toBe(
    "LinkedIn",
  );
});
it("uses only tagged snapshots, compares actual weekly events and separates responses from submissions", () => {
  const day = "2027-01-04",
    j = job();
  const state = {
    packHistory: [{ jobId: j.id, strategy: "技术深度", versionId: "v" }],
  };
  const row = {
    day: "2026-12-30",
    job: j,
    dates: { reply: [day], interview: [day], offer: [] },
    versionId: "v",
  };
  expect(expression(state, { members: [row] })).toBe("技术深度");
  expect(expression(state, { members: [{ ...row, versionId: "old" }] })).toBe(
    "未标记",
  );
  const { trends } = attribution(state, [row], day, day, {});
  expect(trends.at(-1)).toMatchObject({ total: 0, reply: 1, interview: 1 });
  expect(trends.at(-2).total).toBe(1);
  expect(
    allocation({ total: { total: 3 }, groups: [] }).split.reduce(
      (a, b) => a + b,
    ),
  ).toBe(100);
});

it("brings forward two independent messages ahead of a full queue without changing their actions", () => {
  const at = "2027-01-03T23:59";
  const action = (kind) => ({ kind, at, done: false, uncertain: false });
  const mail = [
    {
      id: "a",
      subject: "Aster selection",
      actions: ["deadline", "assessment", "interview"].map(action),
    },
    { id: "b", subject: "Birch application", actions: [action("deadline")] },
    {
      id: "c",
      subject: "Closed",
      actions: [{ ...action("deadline"), done: true }],
    },
    {
      id: "d",
      subject: "Later",
      actions: [{ ...action("assessment"), at: "2027-01-05T11:00" }],
    },
    {
      id: "e",
      subject: "Unconfirmed",
      actions: [{ ...action("deadline"), uncertain: true }],
    },
  ];
  const original = JSON.stringify(mail);
  const ranked = Array.from({ length: 10 }, () => ({
    job: job(),
    bucket: "优先投递",
    score: 95,
  }));
  const options = {
    agenda: agenda({ jobs: [], mail }),
    ranked,
    overdue: [],
    clock: "2027-01-01T20:45",
  };
  const items = planTasks(options);
  expect(fitToday(items, "30").map((a) => a.title)).toEqual([
    "Aster selection",
    "Birch application",
  ]);
  expect(items.filter((a) => a.prep && a.risk)).toHaveLength(2);
  expect(items.filter((a) => a.prep && !a.risk).map((a) => a.title)).toEqual([
    "Later",
  ]);
  expect(items[0].label).toMatch(/报名.*测评.*面试/);
  expect(items.filter((a) => a.row.mail?.id === "a")).toHaveLength(1);
  expect(planTasks({ ...options, clock: "2026-12-31T10:00" })[0].prep).toBe(
    true,
  );
  const due = { ...options.agenda[0], at: "2027-01-01T21:00", id: "first" };
  expect(
    planTasks({ ...options, agenda: [due, ...options.agenda] })[0].row,
  ).toBe(due);
  expect(JSON.stringify(mail)).toBe(original);
});
