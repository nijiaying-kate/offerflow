import { it, expect, vi, afterEach } from "vitest";
import { pipeline, candidate } from "../src/Coach.jsx";
import { blankState, newJob } from "../src/model";
afterEach(() => vi.unstubAllGlobals());
function fixture(decision) {
  const j = newJob({
    company: "Example",
    role: "Analyst",
    journey: { jd: "SQL", research: "", due: "", log: [] },
  });
  let state = { ...blankState(), jobs: [j] };
  const calls = [];
  vi.stubGlobal("fetch", async (_, req) => {
    const { kind, input } = JSON.parse(req.body);
    calls.push(kind);
    if (kind === "research")
      expect(input).toEqual({ company: "Example", role: "Analyst" });
    return Response.json(
      kind === "brief"
        ? { brief: "Analyst" }
        : kind === "fit"
          ? { decision, evidence: "SQL", gaps: "" }
          : { sources: "", report: "unsourced" },
    );
  });
  return {
    calls,
    get: () => state,
    run: () =>
      pipeline({
        job: j,
        profile: "SQL",
        say: () => {},
        mutate: async (fn) => (state = fn(state)),
      }),
  };
}
it("continues to research even for a stretch role", async () => {
  const f = fixture("skip");
  await expect(f.run()).rejects.toThrow("来源");
  expect(f.calls).toEqual(["brief", "fit", "research"]);
  expect(f.get().jobs[0].journey.ai.decision).toBe("skip");
});
it("retains evaluation if sources are missing", async () => {
  const f = fixture("proceed");
  await expect(f.run()).rejects.toThrow("来源");
  expect(f.calls).toEqual(["brief", "fit", "research"]);
  expect(f.get().resumes).toHaveLength(0);
  expect(f.get().jobs[0].journey.ai.decision).toBe("proceed");
});
it("excludes unselected resumes and removes email", () => {
  const data = candidate(
    {
      materials: [],
      resumes: [
        { id: "a", resume_draft: "Example abc@example.org" },
        { id: "b", resume_draft: "UNSELECTED" },
      ],
    },
    "a",
  );
  expect(data).toContain("Example");
  expect(data).not.toMatch(/UNSELECTED|abc@/);
});
it("resumes after a saved draft without duplicating earlier work", async () => {
  const j = newJob({
    company: "Example",
    role: "Analyst",
    journey: {
      jd: "SQL",
      research: "",
      due: "",
      log: [],
      ai: {
        brief: "Analytics",
        decision: "proceed",
        evidence: "SQL",
        report: "Example report",
        sources: "https://example.org/",
        strategy: "Data analysis",
        resumeId: "existing",
      },
    },
  });
  let state = { ...blankState(), jobs: [j] };
  const calls = [];
  vi.stubGlobal("fetch", async (_, req) => {
    const { kind } = JSON.parse(req.body);
    calls.push(kind);
    return Response.json(
      kind === "apply"
        ? { letter: "My letter", checks: "Check proof" }
        : { prep: "Study", question: "Why?" },
    );
  });
  await pipeline({
    job: j,
    profile: "SQL",
    existing: { id: "existing", resume_draft: "Analyst" },
    say: () => {},
    mutate: async (fn) => (state = fn(state)),
  });
  expect(calls).toEqual(["apply", "practice"]);
  expect(state.jobs[0].journey.ai).toMatchObject({
    question: "Why?",
    letter: "My letter",
    resumeId: "existing",
  });
});

it("continues from review to research without confirmation", async () => {
  const f = fixture("review");
  await expect(f.run()).rejects.toThrow("来源");
  expect(f.calls).toEqual(["brief", "fit", "research"]);
  expect(f.get().jobs[0].journey.ai.decision).toBe("review");
});
