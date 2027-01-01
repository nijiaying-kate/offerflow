import { it, expect } from "vitest";
import { blankState, newJob, newResume, parseBackup } from "../src/model";
import { workQueue } from "../src/queueRules";
import { attachFact, refreshFact, factStatus, usages } from "../src/facts";
import { saveLibrary } from "../src/personalLibrary";
import { jobPacket } from "../src/jobPacket";

const job = newJob({
  company: "Test",
  role: "Data",
  job_link: "https://example.com",
  status: "to_apply",
  journey: {
    jd: "SQL",
    research: "",
    due: "",
    log: [],
    ai: { decision: "skip" },
  },
});
function bucket(recommendation, patch = {}) {
  const j = {
    ...job,
    journey: { ...job.journey, ai: { ...job.journey.ai, recommendation } },
    ...patch,
  };
  return workQueue(
    { ...blankState(), jobs: [j] },
    [],
    new Map(),
    "2026-06-01T10:00",
  )[0]?.bucket;
}
it("keeps legacy fit codes separate from actionable advice and enforces platform gates", () => {
  expect(bucket()).toBe("可以投递");
  expect(bucket("prioritize")).toBe("优先投递");
  expect(bucket("pass")).toBe("需要核实");
  expect(bucket("pass", { priority: "high" })).toBe("优先投递");
  expect(
    bucket("prioritize", {
      source: "R-Agent",
      r_agent: { analysis: { eligibility: "exclude" } },
    }),
  ).toBe("不考虑");
  expect(
    bucket("prioritize", {
      source: "公司官网",
      direct_country: "JP",
      direct_linkedin: "applied",
    }),
  ).toBe("需要核实");
  expect(bucket("prioritize", { direct_receipt_pending: true })).toBe(
    "需要核实",
  );
  expect(bucket("verify")).toBe("需要核实");
  expect(bucket("prioritize", { direct_question: "check" })).toBe("需要核实");
  expect(
    bucket("prioritize", { materials_status: "needs_tailored_resume" }),
  ).toBe("材料待准备");
  expect(bucket("prioritize", { is_archived: true })).toBeUndefined();
  expect(bucket("prioritize", { status: "applied" })).toBeUndefined();
});
it("round trips multilingual facts, tracks stale drafts and never rewrites captured files or ambiguous matches", () => {
  const row = {
    key: "fact:results:test",
    lang: "zh",
    title: "速度",
    value: "提速 20%",
    source: "benchmark",
    verified: true,
  };
  const s = saveLibrary(
    blankState(),
    [row, { ...row, lang: "en", value: "20% faster" }],
    [],
  );
  const draft = { ...newResume(job), resume_draft: "Project" };
  const r = { ...draft, ...attachFact(draft, s.library[0]) };
  const snapshot = {
    ...r,
    id: "frozen",
    captured_at: new Date().toISOString(),
  };
  const restored = parseBackup(
    JSON.stringify({
      app: "OfferFlow",
      data: {
        ...s,
        jobs: [job],
        resumes: [r, snapshot],
        deskResumes: [{ id: "s", file: snapshot }],
      },
    }),
  );
  const next = saveLibrary(
    restored,
    [{ ...row, value: "提速 25%" }],
    s.library,
  );
  const fact = next.library.at(-1);
  expect(factStatus(r.fact_links[0], next.library)).toBe("已更新");
  expect(
    usages(fact, next.resumes, next.deskResumes).filter((x) => x.editable),
  ).toHaveLength(1);
  expect(refreshFact(r, fact).resume_draft).toBe("Project\n\n提速 25%");
  expect(refreshFact(snapshot, fact)).toBeNull();
  expect(
    refreshFact({ ...r, resume_draft: r.resume_draft.repeat(2) }, fact),
  ).toBeNull();
  expect(refreshFact({ ...r, resume_draft: "changed" }, fact)).toBeNull();
  expect(attachFact(draft, { ...fact, verified: false })).toBeNull();
  expect(next.deskResumes[0].file.resume_draft).toEqual(r.resume_draft);
});
it("joins submissions and interview records strictly by job, without promoting drafts", () => {
  const r = newResume(job);
  const s = {
    ...blankState(),
    resumes: [r],
    mail: [{ jobId: "other" }],
    interviewNotes: [{ jobId: job.id, id: "one" }, { jobId: "other" }],
  };
  expect(jobPacket(s, job)).toMatchObject({
    drafts: [r],
    snapshots: [],
    mail: [],
    rounds: [{ id: "one" }],
  });
  expect(
    jobPacket(
      { ...s, deskResumes: [{ id: "real", file: r }] },
      { ...job, desk: { snapshotId: "real" } },
    ).snapshots,
  ).toEqual([r]);
});

it("switches a linked statement only to a verified variant of the same fact", () => {
  const cn = {
    key: "fact:skills:sql",
    lang: "zh",
    value: "会写 SQL",
    source: "exercise",
    verified: true,
    updated: new Date().toISOString(),
  };
  const en = { ...cn, lang: "en", value: "SQL proficiency" };
  const r = {
    ...newResume(job),
    resume_draft: "A\n会写 SQL\nB",
    fact_links: [cn],
  };
  expect(refreshFact(r, en, cn)?.resume_draft).toBe("A\nSQL proficiency\nB");
  expect(refreshFact(r, { ...en, key: "fact:skills:other" }, cn)).toBeNull();
  expect(refreshFact(r, { ...en, verified: false }, cn)).toBeNull();
  expect(refreshFact({ ...r, fact_links: [cn, en] }, en, cn)).toBeNull();
});

it("keeps independent facts out of form suggestions and blocks stale concurrent edits", async () => {
  const { libraryForJob } = await import("../src/guopinLibrary");
  const row = {
    key: "fact:results:metric",
    lang: "en",
    value: "15%",
    source: "trial",
    verified: true,
  };
  const s = saveLibrary(blankState(), [row], []);
  expect(libraryForJob(s.library, job, "", "en")).toEqual([]);
  expect(() => saveLibrary(s, [row], [])).toThrow(/资料已变更/);
});
