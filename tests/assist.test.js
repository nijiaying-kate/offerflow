import { it, expect } from "vitest";
import {
  angle,
  trackFor,
  diagnose,
  replacePart,
  paragraphsOf,
  tracks,
  languageOf,
} from "../src/positioning";
import {
  parseForm,
  parseQuestion,
  addAnswer,
  countAnswer,
  checkField,
  suggestions,
} from "../src/formRules";
import {
  blankState,
  newJob,
  newResume,
  parseBackup,
  stateSchema,
  removeEntry,
} from "../src/model";
import { mockContext } from "../src/MockPractice";
import { companyHistory } from "../src/CompanyDossier";
import { weeklyPlan } from "../src/WeeklyStrategy";
import { agentInput } from "../src/agents";
import { offset } from "../src/daily";
const job = (props = {}) =>
  newJob({
    company: "Aster",
    role: "Data Scientist",
    journey: { jd: "SQL and Python", log: [], due: "", research: "" },
    ...props,
  });
it("routes all six positions and leaves unrelated titles open", () => {
  for (const [role] of tracks) expect(trackFor({ role })[0]).toBe(role);
  expect(trackFor({ role: "データサイエンティスト" })[0]).toBe(
    "Data Scientist",
  );
  expect(trackFor({ role: "算法工程师" })[0]).toBe("AI Engineer");
  expect(angle(job())).toContain("指标");
  expect(angle({ role: "Baker" })).toBeUndefined();
  expect(languageOf("自己PR")).toBe("日本語");
});
it("diagnoses only available evidence and replaces one duplicate line preserving CRLF", () => {
  const body = "Designed SQL systems\r\n\r\nDesigned SQL systems";
  const p = paragraphsOf(body)[1];
  expect(replacePart(body, p, "Built a system")).toBe(
    "Designed SQL systems\r\n\r\nBuilt a system",
  );
  expect(() => replacePart("stale", p, "anything")).toThrow();
  const result = diagnose(body, "SQL\nPython", "");
  expect(result.map((x) => x.value)).toEqual([50, 50, 0, 100, 100, 100]);
  expect(diagnose("", "", "").every((x) => x.value === null)).toBe(true);
  const sent = agentInput("rewrite", {
    excerpt: "one",
    profile: "private",
    resume: "private",
    mail: "private",
  });
  expect(sent).toEqual({ excerpt: "one" });
});
it("detects Japanese ES, byte limits, required fields, duplicate prompts and duplicate answers", () => {
  const rows = parseForm(
    "1. 志望動機（必須・４００文字以内）\n2. 志望動機（必須・４００文字以内）\n研究内容 100バイト",
  );
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({
    required: true,
    language: "日本語",
    limit: 400,
    copies: 2,
    format: "志望動機",
  });
  expect(checkField(rows[0], rows)).toContain("必填");
  expect(rows[1].unit).toBe("UTF-8");
  rows[0].body = rows[1].body = "same";
  expect(checkField(rows[0], rows)).toContain("重复");
  expect(parseQuestion("Why this role? 250 words")).toMatchObject({
    unit: "词",
    limit: 250,
  });
  expect(parseQuestion("志望動機 200文字以上").limit).toBeUndefined();
  expect(parseQuestion("1,200字节").limit).toBe(1200);
  expect(countAnswer("研😀\r\n", { unit: "UTF-8", breaks: "CRLF" })).toBe(9);
  expect(countAnswer("研😀\r\n", { unit: "UTF-16", breaks: "忽略" })).toBe(3);
  expect(countAnswer("研😀\r\n", {})).toBe(3);
});
it("reuses only approved matching answers, rejecting overlong or repeated entries", () => {
  const row = {
    ...parseQuestion("自己PR 3文字"),
    company: "A",
    body: "長すぎる",
  };
  expect(() => addAnswer({}, row)).toThrow();
  row.body = "研究";
  const state = addAnswer({}, row);
  expect(() => addAnswer(state, row)).toThrow();
  expect(suggestions(state, row)).toHaveLength(1);
  expect(suggestions(state, { ...row, language: "English" })).toHaveLength(0);
  expect(
    suggestions(
      { library: [{ key: "topic", verified: false, lang: "ja" }] },
      parseQuestion("研究内容 20文字"),
    ),
  ).toEqual([]);
});
it("shares fresh sourced company facts, never a role-specific report or stale profile", () => {
  const a = job(),
    b = job({ role: "Consultant" }),
    c = job({ company: "Aster Labs" });
  const ai = (b.journey.ai = {
    companyBrief: "Public",
    report: "Private role",
    researchedCompany: "Aster",
    sources: "https://example.org",
    researchedAt: new Date().toISOString(),
  });
  const state = { jobs: [a, b, c] };
  expect(companyHistory(state, a).rows).toHaveLength(2);
  expect(companyHistory(state, a).research.companyBrief).toBe("Public");
  expect(companyHistory(state, a).research.report).toBeUndefined();
  ai.researchedCompany = "Another";
  expect(companyHistory(state, a).research).toBeUndefined();
  ai.researchedCompany = "Aster";
  ai.researchedAt = "2021-01-01T00:00:00Z";
  expect(companyHistory(state, a).research).toBeUndefined();
});
it("does not use unsent material for an observed application or a submitted one", () => {
  const j = job();
  const draft = { ...newResume(j), resume_draft: "Private" };
  const state = { jobs: [j], resumes: [draft] };
  j.journey.ai = { resumeId: draft.id };
  expect(mockContext(state, j).resume).toBe("Private");
  expect(mockContext(state, j, "requested").resume).toBe("");
  j.status = "applied";
  expect(mockContext(state, j).resume).toBe("");
  j.confirmedSnapshotId = "v";
  state.deskResumes = [
    { id: "v", file: { ...draft, resume_draft: "Submitted" } },
  ];
  expect(mockContext(state, j).resume).toBe("Submitted");
  expect(
    agentInput("debrief", {
      profile: "private",
      history: [{ question: "Q", answer: "A", feedback: "F" }],
    }),
  ).toEqual({ history: [{ question: "Q", answer: "A" }] });
});
it("only compares mature cohorts and uses confirmed duplicate links, never treats silence as rejection", () => {
  const day = "2026-06-15";
  const state = blankState();
  const history = Array.from({ length: 12 }, (_, i) => ({
    job: job(),
    day: offset(day, i < 10 ? -40 : 0),
    dates: { interview: i < 2 ? [offset(day, -35)] : [] },
    source: i < 5 ? "A" : "B",
    versionId: "",
    direction: "X",
  }));
  const report = () => weeklyPlan(state, history, day, day);
  expect(report().total.total).toBe(10);
  expect(report().groups[0].lead.key).toBe("A");
  expect(report().rejected).toBe(0);
  expect(report().gaps).toContainEqual(["SQL", 2]);
  state.sameJobPairs = [[history[0].job.id, history[1].job.id]];
  expect(report().total.total).toBe(9);
  expect(report().groups[0].lead).toBeNull();
});
it("round trips optional local data, protects old state and unlinks deleted jobs", () => {
  const old = blankState(),
    j = job();
  const date = new Date().toISOString();
  const s = stateSchema.parse({
    ...old,
    jobs: [j],
    resumes: [
      {
        ...newResume(j),
        resume_draft: "A",
        lockedParagraphs: [{ text: "A", start: 0 }],
      },
    ],
    weeklyActions: [{ title: "Check", week: "2026-06-15" }],
    mockSessions: [
      {
        id: "s",
        jobId: j.id,
        at: date,
        round: "HR",
        language: "English",
        report: "review",
        turns: [],
      },
    ],
    answerBank: [
      {
        id: "a",
        at: date,
        format: "ES",
        body: "text",
        company: "",
        prompt: "question",
        language: "English",
      },
    ],
  });
  const restore = (data) =>
    parseBackup(JSON.stringify({ app: "OfferFlow", data }));
  expect(restore(old)).toEqual(old);
  expect(restore(s)).toEqual(s);
  expect(restore(removeEntry(s, "jobs", j.id)).mockSessions[0].jobId).toBe("");
  expect(() =>
    restore({ ...s, answerBank: [...s.answerBank, ...s.answerBank] }),
  ).toThrow();
});
