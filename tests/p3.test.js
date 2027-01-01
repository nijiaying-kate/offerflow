import { it, expect } from "vitest";
import { markSameJob, linkJobs } from "../src/relations";
import {
  removeEntry,
  newJob,
  newResume,
  blankState,
  parseBackup,
} from "../src/model";
import { writeVerified, verifyFile } from "../src/folderIO";
import { collisions } from "../src/schedule";
import { calendarFile } from "../src/mail";
import { sampleRows, patterns, rankQueue, todayList } from "../src/strategy";
import { outcomes } from "../src/outcomes";
import {
  offerBudget,
  preflight,
  practice,
  questionBank,
} from "../src/preparation";
const job = (extra = {}) =>
  newJob({
    company: "Example",
    role: "Scientist",
    job_link: "https://example.org",
    status: "to_apply",
    source: "LinkedIn",
    role_category: "Data",
    ...extra,
  });
const submitted = (extra = {}) =>
  job({
    status: "applied",
    applied_date: "2026-04-01",
    events: [{ status: "applied", at: "2026-04-01T03:00:00.000Z" }],
    ...extra,
  });
it("detects all overlapping pairs, including ongoing interviews and non-adjacent appointments", () => {
  const times = ["09:00", "09:45", "10:15", "11:00"].map((t, i) => ({
    at: "2026-04-20T" + t,
    kind: "interview",
    minutes: [120, 15, 20, 30][i],
  }));
  expect(collisions(times, "2026-04-20T09:15")).toEqual([
    [times[0], times[1]],
    [times[0], times[2]],
  ]);
  expect(calendarFile({ id: "a", subject: "A", actions: times }, 0)).toContain(
    "DTEND:",
  );
});
it("deduplicates transitive verified links without merging records or crediting late results", () => {
  const a = submitted(),
    b = submitted({
      source: "Mynavi",
      events: [{ status: "interviewing", at: "2026-04-08T01:00:00.000Z" }],
    }),
    c = submitted({
      events: [{ status: "offer", at: "2026-04-29T01:00:00.000Z" }],
    }),
    d = submitted({ applied_date: "2026-05-01" });
  const s = {
    ...blankState(),
    jobs: [a, b, c, d],
    jobPairs: [
      [a.id, b.id],
      [b.id, c.id],
    ],
  };
  const original = outcomes(s);
  const rows = sampleRows(original, s.jobPairs, true, 14, "2026-05-02");
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    interview: true,
    offer: false,
    reply: true,
    source: "跨平台",
  });
  expect(
    sampleRows(original, [], false, 7, "2026-05-02").some((x) => x.interview),
  ).toBe(false);
  expect(original).toHaveLength(4);
});
it("weights comparable history only with sufficient samples and respects queue gates", () => {
  const state = {
    ...blankState(),
    jobs: Array.from({ length: 6 }, () =>
      submitted({
        events: [{ status: "interviewing", at: "2026-04-05T01:00:00.000Z" }],
      }),
    ),
  };
  const rows = [
    {
      job: job({ role_category: "Ops", source: "Manual" }),
      bucket: "可以投递",
    },
    { job: job(), bucket: "可以投递" },
    { job: job(), bucket: "需要核实" },
  ];
  const day = "2026-06-01";
  const history = outcomes(state);
  const signals = (data) => patterns(sampleRows(data, [], true, 30, day));
  expect(rankQueue(rows, null, day)).toBe(rows);
  const ranked = rankQueue(rows, signals(history), day);
  expect(ranked[0].job.id).toBe(rows[1].job.id);
  expect(ranked[0].signals.length).toBeGreaterThan(0);
  expect(ranked.at(-1).bucket).toBe("需要核实");
  expect(
    rankQueue(rows, signals(history.slice(0, 2)), day)[0].signals,
  ).toHaveLength(0);
  const list = todayList(
    [{ at: "2026-06-01T11:00", kind: "interview", title: "Interview" }],
    ranked,
    [],
    "2026-06-01T09:00",
  );
  expect(list[0].title).toContain("Interview");
  expect(list.length).toBeLessThanOrEqual(5);
});
it("validates company, role, language, filenames and stale evidence", () => {
  const j = job({
    direct_draft: {
      files: [{ name: "Wrong_CV.pdf" }, { name: "Wrong_CV.pdf" }],
    },
  });
  const r = {
    ...newResume(job({ company: "Wrong", role: "Manager" })),
    resume_draft: "这是中文版的简历正文，申请不同岗位。",
  };
  const issues = preflight(j, r, "en", [{ company: "Wrong" }], []).join(" ");
  for (const text of ["公司", "岗位", "语言", "重复", "Wrong"])
    expect(issues).toContain(text);
});
it("keeps salary scenarios explicit and preserves new fields through backup", () => {
  const offerTerms = {
    currency: "JPY",
    salary: 400000,
    bonus: 600000,
    deductions: 80000,
    rent: 100000,
    expenses: 70000,
    overtime: 12,
    location: "Tokyo",
    growth: "Lab",
  };
  expect(offerBudget(offerTerms, 5)).toMatchObject({
    annual: 5400000,
    monthly: 200000,
    cny: 10000,
  });
  expect(offerBudget(offerTerms, 0).cny).toBeNull();
  const data = { ...blankState(), jobs: [job({ offerTerms })] };
  expect(
    parseBackup(JSON.stringify({ app: "OfferFlow", data })).jobs[0].offerTerms,
  ).toEqual(offerTerms);
});
it("uses actual submitted text and prior feedback, counting repeated questions per round", () => {
  const j = job({
    desk: { snapshotId: "saved" },
    linkedin_jd: "Build SQL pipelines.",
  });
  const notes = ["first", "second"].map((id) => ({
    id,
    jobId: j.id,
    questions: "1. Why this role?\nWhy this role?",
    improve: "Quantify results",
    feedback: "Use a baseline",
    updated: new Date().toISOString(),
  }));
  const s = {
    ...blankState(),
    jobs: [j],
    resumes: [{ ...newResume(j), resume_draft: "Secret draft" }],
    interviewNotes: notes,
    deskResumes: [
      {
        id: "saved",
        file: { ...newResume(j), resume_draft: "Reduced latency by 30%" },
      },
    ],
  };
  const questions = practice(s, j).join(" ");
  for (const part of ["SQL", "30%", "Quantify results"])
    expect(questions).toContain(part);
  expect(questions).not.toContain("Secret draft");
  expect(questionBank(notes)[0].count).toBe(2);
});
it("rejects incomplete and mismatched backups and never overwrites an existing file", async () => {
  const entry = { day: "2026-04-01", id: "version-123" };
  const data = { app: "OfferFlow", data: blankState() };
  let body,
    writes = 0;
  const handle = {
    createWritable: async () => ({
      write: async (value) => {
        body = value;
        writes++;
      },
      close: async () => {},
    }),
    getFile: async () => new Blob([body]),
  };
  const folder = {
    getFileHandle: async (name, options) => {
      if (!body && !options) throw new DOMException("missing", "NotFoundError");
      return handle;
    },
  };
  await writeVerified(folder, entry, data);
  await writeVerified(folder, entry, data);
  expect(writes).toBe(1);
  body = JSON.stringify({
    app: "OfferFlow",
    data: { ...data.data, jobs: [job()] },
  });
  await expect(writeVerified(folder, entry, data)).rejects.toThrow(
    "回读内容不一致",
  );
  expect(writes).toBe(1);
  await expect(verifyFile(new Blob(["{"]))).rejects.toThrow("校验失败");
});
it("keeps prior comparison links independent until marked and drops the marker when unlinked", () => {
  const a = submitted(),
    b = submitted();
  const linked = linkJobs({ ...blankState(), jobs: [a, b] }, a.id, b.id, true);
  const rows = outcomes(linked);
  expect(sampleRows(rows, linked.sameJobPairs, true)).toHaveLength(2);
  const flagged = markSameJob(linked, b.id, a.id, true);
  const restored = parseBackup(
    JSON.stringify({ app: "OfferFlow", data: flagged }),
  );
  expect(sampleRows(rows, restored.sameJobPairs, true)).toHaveLength(1);
  expect(linkJobs(restored, a.id, b.id, false).sameJobPairs).toEqual([]);
  expect(removeEntry(restored, "jobs", b.id).sameJobPairs).toEqual([]);
  expect(() =>
    parseBackup(
      JSON.stringify({ app: "OfferFlow", data: { ...flagged, jobPairs: [] } }),
    ),
  ).toThrow();
});
it("keeps an in-progress appointment actionable through its configured end", () => {
  const agenda = [
    {
      at: "2026-06-01T09:00",
      kind: "interview",
      minutes: 90,
      label: "面试",
      title: "Demo",
    },
  ];
  expect(todayList(agenda, [], [], "2026-06-01T10:00")[0].label).toBe(
    "进行中 · 面试",
  );
  expect(todayList(agenda, [], [], "2026-06-01T10:30")[0].label).toBe(
    "已逾期 · 面试",
  );
});
