import { it, expect, vi, afterEach } from "vitest";
import { agents, owner, agentInput } from "../src/agents";
import { discover, reviewApplication, interviewReview } from "../src/agentWork";
import { kinds, schedule } from "../src/conductor";
import { pipeline } from "../src/Coach";
import {
  blankState,
  newMaterial,
  newJob,
  newResume,
  stateSchema,
} from "../src/model";

const job = (overrides = {}) =>
  newJob({
    company: "Sample",
    role: "Data Scientist",
    job_link: "https://example.org/opening",
    journey: { jd: "Python analysis", research: "", due: "", log: [] },
    ...overrides,
  });
afterEach(() => vi.unstubAllGlobals());

it("routes all seven stages to six specialists and isolates public and private tasks", () => {
  expect(new Set(kinds.map(owner))).toEqual(new Set(Object.values(agents)));
  expect(owner("identify")).toBe(agents.discovery);
  expect(owner("interview")).toBe(agents.coach);
  expect(() => agentInput("__proto__", {})).toThrow();
  const inputs = {
    company: "Demo",
    role: "AI",
    text: "public",
    secret: "private",
    resume: "CV",
    profile: "facts",
    lessons: "tip",
    history: [{ answer: "A", question: "Q", mail: "m" }],
  };
  expect(agentInput("identify", inputs)).toEqual({ text: "public" });
  expect(agentInput("research", inputs)).toEqual({
    company: "Demo",
    role: "AI",
  });
  expect(agentInput("interview", inputs).history).toEqual([
    { answer: "A", question: "Q" },
  ]);
  for (const kind of kinds) {
    const data = agentInput(kind, inputs);
    expect(data.secret).toBeUndefined();
    expect(!!data.profile).toBe(["fit", "strategy", "prepare"].includes(kind));
    expect(!!data.lessons).toBe(kind === "practice");
    expect(!!data.resume).toBe(["apply", "practice"].includes(kind));
  }
});
it("keeps rank order and collapses only confirmed cross-platform duplicates in today's picks", () => {
  const rows = ["a", "b", "c", "d", "e", "f"].map((id, i) => ({
    job: job({ id }),
    bucket: ["暂缓", "不考虑"][i] || "优先投递",
  }));
  expect(discover(rows, [["c", "d"]]).map((r) => r.job.id)).toEqual([
    "c",
    "e",
    "f",
  ]);
  expect(discover(rows, []).map((r) => r.job.id)).toEqual(["c", "d", "e"]);
  expect(rows).toHaveLength(6);
});
it("checks live platform submissions, missing attachments and overlapping invitations locally", () => {
  const j = job(),
    old = job({ source: "R-Agent", r_agent: { platform_id: "p" } });
  const observed = new Map([["p", "requested"]]);
  const mail = (id, at, kind = "interview") => ({
    id,
    jobId: id,
    actions: [{ kind, at, done: false, minutes: 60 }],
  });
  const s = {
    ...blankState(),
    jobs: [j, old],
    mail: [
      mail(j.id, "2030-02-03T10:00"),
      mail(old.id, "2030-02-03T10:20", "assessment"),
    ],
  };
  const check = reviewApplication(s, j, null, observed);
  expect(check.warnings.join()).toMatch(/相似岗位已投递/);
  expect(check.warnings.join()).toMatch(/附件/);
  expect(interviewReview(s, j, "2030-02-03T09:00").conflicts).toHaveLength(1);
  s.mail[1].actions[0].done = true;
  expect(interviewReview(s, j, "2030-02-03T09:00").conflicts).toHaveLength(0);
  expect(
    schedule(j, "auto", null, { ...s, mail: [] }, undefined, observed).steps,
  ).toEqual(["brief", "fit"]);
});
function workspace() {
  let data = stateSchema.parse({
    ...blankState(),
    jobs: [job()],
    materials: [
      { ...newMaterial(), title: "Example", body: "Python analysis" },
    ],
  });
  const calls = [];
  const output = {
    brief: { brief: "SQL and Python" },
    fit: { decision: "proceed", recommendation: "try", evidence: "Model" },
    research: { report: "News [1]", sources: "https://example.org/news" },
    strategy: { strategy: "Emphasize Python" },
    prepare: {
      resume: "Python analyst",
      citations: [{ quote: "Python analyst", ids: ["S1"] }],
    },
    apply: { letter: "Motivation", checks: "Upload" },
    practice: { prep: "Practice", question: "Why?" },
  };
  vi.stubGlobal("fetch", async (_, req) => {
    const { kind, input } = JSON.parse(req.body);
    calls.push({ kind, input });
    return Response.json(output[kind]);
  });
  return {
    calls,
    output,
    state: () => data,
    run: (goal, options = {}) =>
      pipeline({
        job: data.jobs[0],
        existing: data.resumes.find(
          (r) => r.id === data.jobs[0].journey.ai?.resumeId,
        ),
        state: data,
        goal,
        ...options,
        say: () => {},
        mutate: async (fn) => (data = stateSchema.parse(fn(data))),
      }),
  };
}
it("hands off the brief, referenced research, positioning and draft without leaking unrelated context", async () => {
  const f = workspace();
  await f.run("full");
  expect(f.calls.map((c) => c.kind)).toEqual(kinds);
  const inputs = Object.fromEntries(f.calls.map((c) => [c.kind, c.input]));
  expect(inputs.fit.brief).toBe("SQL and Python");
  expect(inputs.strategy).toMatchObject({
    sources: "https://example.org/news",
    evidence: "Model",
  });
  expect(inputs.prepare.strategy).toBe("Emphasize Python");
  expect(inputs.apply.resume).toBe("Python analyst");
  expect(inputs.apply.profile).toBeUndefined();
  expect(inputs.practice).toMatchObject({
    resume: "Python analyst",
    report: "News [1]",
  });
  expect(inputs.practice.profile).toBeUndefined();
  expect(
    f
      .state()
      .jobs[0].journey.log.map((x) => x.note)
      .join(),
  ).toContain("面试教练");
});
it("holds applications for untraceable text and keeps both drafts after a corrected handoff", async () => {
  const f = workspace();
  f.output.prepare.citations[0].ids = ["S99"];
  await f.run("auto");
  expect(f.calls.at(-1).kind).toBe("prepare");
  const prior = f.state().resumes[0];
  expect(f.state().jobs[0].journey.ai.letter).toBeUndefined();
  f.output.prepare.citations[0].ids = ["S1"];
  f.calls.length = 0;
  await f.run("auto");
  expect(f.calls.map((c) => c.kind)).toEqual(["prepare", "apply"]);
  expect(f.state().resumes).toHaveLength(2);
  expect(f.state().resumes[0]).toEqual(prior);
});
it("runs public research alone, then passes current news to the coach with the submitted version only", async () => {
  const f = workspace(),
    s = f.state();
  s.jobs[0].status = "applied";
  s.jobs[0].confirmedSnapshotId = "confirmed";
  s.deskResumes = [
    {
      id: "confirmed",
      file: { ...newResume(), name: "Sent", resume_draft: "Original CV" },
    },
  ];
  await f.run("research");
  expect(f.calls.map((c) => c.kind)).toEqual(["research"]);
  await f.run("briefing");
  expect(f.calls.map((c) => c.kind)).toEqual(["research", "practice"]);
  expect(f.calls[1].input).toMatchObject({
    resume: "Original CV",
    report: "News [1]",
  });
  f.state().jobs[0].journey.ai.researchedAt = "2001-01-01T00:00:00.000Z";
  await f.run("practice");
  expect(f.calls[2].input.report).toBeUndefined();
});
it("pauses on a manually changed citation and regenerates only by request", async () => {
  const f = workspace();
  await f.run("full");
  const draft = f.state().resumes[0];
  draft.resume_draft = "User revision";
  f.calls.length = 0;
  await f.run("full");
  expect(f.calls).toEqual([]);
  await f.run("resume");
  expect(f.calls.map((c) => c.kind)).toEqual(["prepare"]);
  expect(f.state().resumes[0].resume_draft).toBe("User revision");
});
it("keeps the prior workspace intact if the matching agent returns a bad recommendation", async () => {
  const f = workspace();
  f.output.fit.recommendation = "send";
  await expect(f.run("auto")).rejects.toThrow("匹配度");
  expect(f.state().jobs[0].journey.ai).toMatchObject({
    brief: "SQL and Python",
  });
  expect(f.state().jobs[0].journey.ai.decision).toBeUndefined();
  expect(f.calls.map((c) => c.kind)).toEqual(["brief", "fit"]);
});
it("estimates before calling, respects economy routing and retries only one missing step", async () => {
  const f = workspace();
  expect(await f.run("auto", { preview: true })).toMatchObject({
    calls: 6,
    web: true,
  });
  expect(f.calls).toHaveLength(0);
  await f.run("auto", { mode: "save" });
  expect(f.calls.map((r) => r.kind)).toEqual(["brief", "fit"]);
  expect(await f.run("auto", { preview: true })).toMatchObject({
    calls: 4,
    reused: 2,
  });
  await f.run("auto", { retryOnly: true });
  expect(f.calls.map((r) => r.kind)).toEqual(["brief", "fit", "research"]);
});
it("performs a bounded editorial handoff, keeps both versions, and will not advance an unresolved audit", async () => {
  const f = workspace();
  f.output.audit = {
    verdict: "revise",
    feedback: "Correct unsupported claims",
  };
  await f.run("full", { mode: "deep", language: "日本語" });
  expect(f.calls.map((r) => r.kind)).toEqual([
    "brief",
    "fit",
    "research",
    "strategy",
    "prepare",
    "audit",
    "prepare",
    "audit",
  ]);
  expect(f.state().resumes).toHaveLength(2);
  expect(f.calls[6].input).toMatchObject({
    revision: "Correct unsupported claims",
    language: "日本語",
    previous: "Python analyst",
  });
  expect(f.state().jobs[0].journey.ai.letter).toBeUndefined();
});
it("reuses approved reviews only for the same evidence and keeps language versions separate", async () => {
  const f = workspace();
  f.output.audit = { verdict: "pass", feedback: "Ready" };
  await f.run("resume", { mode: "deep", language: "中文" });
  const first = f.state().resumes[0];
  f.calls.length = 0;
  await f.run("resume", { mode: "deep", language: "中文" });
  expect(f.calls).toHaveLength(0);
  await f.run("resume", { mode: "deep", language: "English" });
  expect(f.calls.map((r) => r.kind)).toEqual(["prepare", "audit"]);
  expect(f.state().resumes[0]).toEqual(first);
  expect(f.state().resumes).toHaveLength(2);
});
it("archives the earlier motivation when tailoring the application for another language", async () => {
  const f = workspace();
  await f.run("apply", { language: "中文" });
  f.output.apply.letter = "Motivation 2";
  await f.run("apply", { language: "English" });
  const ai = f.state().jobs[0].journey.ai;
  expect(ai.documents[0]).toMatchObject({
    language: "中文",
    body: "Motivation",
  });
  expect(ai.letter).toBe("Motivation 2");
});
