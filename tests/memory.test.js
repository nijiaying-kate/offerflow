import { it, expect, vi, afterEach } from "vitest";
import {
  newJob,
  newResume,
  newMaterial,
  blankState,
  stateSchema,
  parseBackup,
} from "../src/model";
import {
  records,
  retrieve,
  evidenceFor,
  practiceNotes,
  preferenceMatch,
} from "../src/knowledge";
import { pipeline } from "../src/Coach";
import { schedule, citationsFor } from "../src/conductor";
import { rankQueue, patterns } from "../src/strategy";

const job = (options = {}) =>
  newJob({
    company: "Fictional",
    role: "Data Scientist",
    job_link: "https://example.org/1",
    journey: {
      jd: "Machine learning and Python",
      log: [],
      due: "",
      research: "",
    },
    ...options,
  });
const story = (body, title = "Project") => ({ ...newMaterial(), body, title });
const fact = (key, value, verified = true) => ({
  key,
  value,
  lang: "zh",
  source: "Fixture",
  verified,
  updated: new Date().toISOString(),
});
afterEach(() => vi.unstubAllGlobals());

it("ranks multilingual passages past the old cutoff and omits unrelated or unapproved material", () => {
  const s = {
    ...blankState(),
    library: [
      fact("skills", "Python confirmed"),
      fact("work", "Python unreviewed", false),
      fact("private:phone", "Python private"),
    ],
    resumes: [{ ...newResume(), resume_draft: "Python hidden resume" }],
    materials: [
      ...Array.from({ length: 30 }, (_, i) =>
        story("food service ".repeat(100), "Story " + i),
      ),
      story(
        "long text ".repeat(600) + "機械学習を使った実験 contact@example.org",
      ),
    ],
  };
  const result = evidenceFor(s, "", job());
  expect(result.profile).toContain("機械学習");
  expect(result.profile).not.toMatch(
    /Python (confirmed|unreviewed|private|hidden)|@|food service/,
  );
  s.memory = { includeFacts: true };
  expect(evidenceFor(s, "", job()).profile).toContain("Python confirmed");
  expect(evidenceFor(s, "", job()).profile).not.toMatch(
    /unreviewed|private|hidden/,
  );
  expect(
    evidenceFor(s, "", job({ role: "Baker", journey: { jd: "Bread" } }))
      .profile,
  ).toBe("");
  expect(retrieve(records(s, { local: true }), "机器学习")[0].text).toContain(
    "機械学習",
  );
});
it("uses local history for search without treating feedback as a personal achievement", () => {
  const s = {
    ...blankState(),
    interviewNotes: [
      { id: "1", feedback: "Python examples from another role" },
    ],
    memory: {
      lessons: [
        { id: "1", active: true, share: true, text: "Explain Python timing" },
        { id: "2", active: true, share: false, text: "Python local" },
        { id: "3", active: false, share: true, text: "Python inactive" },
      ],
    },
  };
  expect(
    retrieve(records(s, { local: true }), "Python").map((r) => r.kind),
  ).toContain("面试");
  expect(evidenceFor(s, "", job()).profile).toBe("");
  expect(practiceNotes(s, job())).toBe("Explain Python timing");
});
it("round-trips opt-in settings and rejects malformed memories without changing legacy exports", () => {
  const restore = (data) =>
    parseBackup(JSON.stringify({ app: "OfferFlow", data }));
  expect(restore(blankState()).memory).toBeUndefined();
  const data = {
    ...blankState(),
    memory: {
      roles: "Data Scientist",
      lessons: [
        {
          id: "1",
          text: "Test",
          updated: new Date().toISOString(),
          active: true,
          share: false,
        },
      ],
    },
  };
  const current = restore(data);
  expect(current.memory).toMatchObject({
    roles: data.memory.roles,
    includeFacts: false,
    enabled: true,
    lessons: data.memory.lessons,
  });
  expect(restore(current)).toEqual(current);
  expect(() =>
    restore({
      ...data,
      memory: { lessons: [...data.memory.lessons, ...data.memory.lessons] },
    }),
  ).toThrow();
  expect(() =>
    restore({ ...data, memory: { includeFacts: "true" } }),
  ).toThrow();
});
it("soft preferences change ties, never move blocked roles or outrank deadlines", () => {
  const rows = ["Sales", "Data Scientist", "Data Scientist", "Sales"].map(
    (role, i) => ({
      job: job({ role }),
      region: "JP",
      bucket: i === 2 ? "不考虑" : "可以投递",
      end: i === 3 ? "2028-01-01" : "",
    }),
  );
  const memory = { roles: "数据科学", markets: "日本", enabled: true };
  const ranked = rankQueue(rows, patterns([]), "2028-01-01", memory);
  expect(ranked.map((r) => r.index)).toEqual([3, 1, 0, 2]);
  expect(rankQueue(rows, null, "2028-01-01", memory)).toBe(rows);
  expect(preferenceMatch({ ...memory, enabled: false }, rows[1]).points).toBe(
    0,
  );
  expect(
    preferenceMatch({ enabled: true, avoid: "Sales" }, rows[0]).points,
  ).toBeLessThan(0);
});
it("routes by goal, status, receipt, deadline and current platform information", () => {
  expect(schedule(job(), "resume").steps).toEqual(["brief", "fit", "prepare"]);
  expect(schedule(job(), "auto", "requested").steps).toEqual(["practice"]);
  expect(schedule(job({ is_archived: true })).steps).toEqual([]);
  for (const j of [
    job({ direct_receipt_pending: true }),
    job({ deadline: "2001-01-01" }),
    job({ materials_status: "resume_ready" }),
    job({ registering: true }),
  ])
    expect(schedule(j).steps).toEqual(["brief", "fit"]);
  expect(schedule(job(), "auto", "closed").steps).toEqual(["brief", "fit"]);
  expect(
    schedule(job(), "auto", null, {
      memory: { enabled: true, avoid: "Data Scientist" },
    }).steps,
  ).toEqual(["brief", "fit"]);
});
it("discards invented source IDs and quotations", () => {
  expect(
    citationsFor(
      {
        resume: "Built SQL",
        citations: [
          { quote: "Built SQL", ids: ["S1"] },
          { quote: "Built SQL", ids: ["S3"] },
          { quote: "fake", ids: ["S1"] },
        ],
      },
      [{ code: "S1" }],
    ),
  ).toEqual([{ quote: "Built SQL", ids: ["S1"] }]);
});
function setup(recommendation = "try") {
  let data = stateSchema.parse({
    ...blankState(),
    jobs: [job()],
    materials: [story("Python model")],
    memory: { salary: "Never shared" },
  });
  const requests = [];
  const response = {
    brief: { brief: "Role" },
    fit: { decision: "review", recommendation, evidence: "Python" },
    research: {
      report: "Public evidence",
      sources: "https://example.org/report",
    },
    strategy: { strategy: "Describe model" },
    prepare: {
      resume: "Built a model",
      citations: [{ quote: "Built a model", ids: ["S1"] }],
    },
    apply: { letter: "Hello", checks: "Review" },
    practice: { prep: "Questions", question: "How?" },
  };
  vi.stubGlobal("fetch", async (url, req) => {
    const { kind, input } = JSON.parse(req.body);
    requests.push(kind);
    expect(JSON.stringify(input)).not.toContain("Never shared");
    if (kind === "research")
      expect(Object.keys(input)).toEqual(["company", "role"]);
    return Response.json(response[kind]);
  });
  return {
    response,
    requests,
    get: () => data,
    run: (goal = "auto", signal) =>
      pipeline({
        job: data.jobs[0],
        goal,
        state: data,
        signal,
        say: () => {},
        existing: data.resumes.find(
          (r) => r.id === data.jobs[0].journey.ai?.resumeId,
        ),
        mutate: async (fn) => (data = stateSchema.parse(fn(data))),
      }),
  };
}
it("adapts to the fit result before spending additional calls", async () => {
  const f = setup("verify");
  await f.run();
  expect(f.requests).toEqual(["brief", "fit"]);
  await f.run("resume");
  expect(f.requests).toEqual(["brief", "fit", "prepare"]);
  expect(f.get().resumes[0].matched_material_ids).toEqual([
    f.get().materials[0].id,
  ]);
});
it("resumes a partial run and invalidates only affected results while preserving previous drafts", async () => {
  const f = setup();
  f.response.research.sources = "";
  await expect(f.run()).rejects.toThrow("来源");
  f.response.research.sources = "https://example.org/report";
  await f.run();
  expect(f.requests).toEqual([
    "brief",
    "fit",
    "research",
    "research",
    "strategy",
    "prepare",
    "apply",
  ]);
  f.requests.length = 0;
  await f.run();
  expect(f.requests).toEqual([]);
  const old = f.get().resumes[0];
  f.get().materials[0].body = "New Python evidence";
  await f.run();
  expect(f.requests).toEqual(["fit", "strategy", "prepare", "apply"]);
  expect(f.get().resumes).toHaveLength(2);
  expect(f.get().resumes[0]).toEqual(old);
  expect(f.get().jobs[0].journey.ai.citations).toHaveLength(1);
});
it("avoids an extra research call only for the same company and role within seven days", async () => {
  const f = setup();
  await f.run();
  f.get().jobs.unshift(job());
  f.requests.length = 0;
  await f.run();
  expect(f.requests).not.toContain("research");
  for (const j of f.get().jobs)
    j.journey.ai.researchedAt = "2000-01-01T00:00:00.000Z";
  await f.run();
  expect(f.requests).toContain("research");
});
it("honors cancellation and concurrent revocation before saving or dispatching more work", async () => {
  const f = setup(),
    ctrl = new AbortController();
  const original = fetch;
  vi.stubGlobal("fetch", async (...args) => {
    const r = await original(...args);
    ctrl.abort();
    return r;
  });
  await expect(f.run("auto", ctrl.signal)).rejects.toThrow();
  expect(f.get().jobs[0].journey.ai).toBeUndefined();
  vi.stubGlobal("fetch", async (...args) => {
    const r = await original(...args);
    f.get().memory = { ...f.get().memory, includeFacts: true };
    return r;
  });
  await expect(f.run()).rejects.toThrow("暂停");
  expect(f.get().jobs[0].journey.ai).toBeUndefined();
});

it("prioritizes interview requests and avoids preparing an application already submitted elsewhere", () => {
  const j = job();
  const s = { ...blankState(), jobs: [j, job({ status: "applied" })] };
  expect(schedule(j, "auto", null, s).steps).toEqual(["brief", "fit"]);
  s.mail = [
    {
      jobId: j.id,
      actions: [{ kind: "interview", done: false, uncertain: false }],
    },
  ];
  expect(schedule(j, "auto", null, s).steps).toEqual(["practice"]);
  expect(schedule(j, "fit", null, s).steps).toEqual(["brief", "fit"]);
});
it("uses the actual submission snapshot and only relevant approved coaching notes for an applied job", async () => {
  const f = setup();
  const s = f.get();
  s.jobs[0].status = "applied";
  s.jobs[0].confirmedSnapshotId = "sent";
  s.deskResumes = [
    {
      id: "sent",
      file: {
        ...newResume(),
        name: "Submitted",
        resume_draft: "Submitted SQL CV",
      },
    },
  ];
  s.memory.lessons = [
    {
      id: "t",
      text: "Python timing",
      active: true,
      share: true,
      updated: new Date().toISOString(),
    },
  ];
  const req = vi.fn(async (_, request) => {
    const { input, kind } = JSON.parse(request.body);
    expect(kind).toBe("practice");
    expect(input.resume).toBe("Submitted SQL CV");
    expect(input.lessons).toBe("Python timing");
    expect(input.profile).toBeUndefined();
    return Response.json(f.response.practice);
  });
  vi.stubGlobal("fetch", req);
  await f.run();
  expect(req).toHaveBeenCalledTimes(1);
});
