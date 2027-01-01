import { test, expect } from "vitest";
import {
  newJob,
  newResume,
  stateSchema,
  blankState,
  parseBackup,
  today,
} from "../src/model";
import {
  gpRows,
  gpPreview,
  importGP,
  queueOf,
  deskUpdate,
  recommend,
  clean,
  quota,
} from "../src/deskRules";
import { prepare } from "../src/linkedinJobs";
const one =
  "https://www.iguopin.com/job?id=1\tExample Labs\t机器学习\t上海\t2099-01-01\t每人只能申请1个岗位\tExample";
const two = one.replace("id=1", "id=2").replace("机器学习", "研究");
const seed = () =>
  stateSchema.parse(
    importGP(blankState(), gpRows([one, two].join("\n")), new Set([0, 1])),
  );
const li = () =>
  prepare(
    "https://linkedin.com/jobs/view/111\tExample\tResearch Scientist\tTokyo\tEasy Apply\t\t2099-01-01\tMachine learning and Python research",
    [],
    "JP",
  ).rows[0];
test("bulk checks tracking duplicates, dates, host and quota before writing", () => {
  const p = gpPreview(
    gpRows(
      [
        one,
        one.replace("id=1", "utm_src=a&id=1"),
        two.replace("2099", "2000"),
        two.replace("iguopin.com", "iguopin.com.example"),
      ].join("\n"),
    ),
    [],
  );
  expect(p.map((r) => r.problem)).toEqual([
    "",
    "重复",
    "已截止",
    "需国聘 HTTPS 链接",
  ]);
  expect(p[0].job.desk.limit).toBe(1);
  expect(quota("最多投递两个岗位")).toBe(2);
  expect(() => importGP(seed(), gpRows(one), new Set([0]))).toThrow();
  expect(clean("https://u:p@example.com")).toBe("");
});
test("Guopin recalculates inferred quotas after edits and preserves group conflicts", () => {
  const s = seed();
  for (const job of s.jobs) delete job.desk.limit;
  s.jobs[1].notes = "每人只能申请2个岗位";
  for (const row of queueOf(s)) {
    expect(row.limit).toBe(1);
    expect(row.blocks).toContain("同批次限额不一致");
  }
  s.jobs[0].notes = s.jobs[1].notes;
  for (const row of queueOf(s)) {
    expect(row.limit).toBe(2);
    expect(row.blocks).not.toContain("同批次限额不一致");
  }
});
test("uncertain result reserves group quota across reloads until released", () => {
  let s = seed();
  const [a, b] = queueOf(s);
  s = deskUpdate(s, a, "uncertain");
  const [x, y] = queueOf(s);
  expect(x.bucket).toBe("结果待查");
  expect(y.blocks).toContain("限报名额已占用");
  expect(() => deskUpdate(s, b, "check")).toThrow();
  s = deskUpdate(s, x, "clear");
  expect(queueOf(s)[1].blocks).toHaveLength(0);
});
test("receipt only on confirmation, duplicate prevention and immutable version", () => {
  let s = seed();
  const r = { ...newResume(), name: "Example", resume_draft: "Original" };
  s.resumes = [r];
  s = deskUpdate(s, queueOf(s)[0], "check");
  const row = queueOf(s)[0];
  expect(row.bucket).toBe("可处理");
  const opt = {
    resumeId: r.id,
    version: r.updated_at,
    receipt: "Example",
    date: today(),
  };
  expect(() => deskUpdate(s, row, "receipt", opt)).toThrow();
  const after = deskUpdate(s, row, "receipt", { ...opt, confirmed: true });
  expect(() =>
    deskUpdate(after, row, "receipt", { ...opt, confirmed: true }),
  ).toThrow();
  after.resumes[0].resume_draft = "Changed";
  const restored = parseBackup(
    JSON.stringify({ app: "OfferFlow", data: after }),
  );
  expect(
    restored.deskResumes.find((x) => x.id === restored.jobs[0].desk.snapshotId)
      .file.resume_draft,
  ).toBe("Original");
  expect(
    restored.jobs[0].events.filter((e) => e.status === "applied"),
  ).toHaveLength(1);
  expect(queueOf(restored)[1].bucket).toBe("不宜投递");
});
test("LinkedIn imports JD, detects external duplicate and ranks matching resume", () => {
  const j = li();
  expect(j.linkedin_jd).toContain("Python");
  const other = newJob({
    company: "Other",
    role: "Different",
    job_link: "https://example.org/job/1",
    status: "applied",
  });
  j.external_url = other.job_link + "?utm_source=x";
  const s = { ...blankState(), jobs: [other, j] };
  expect(queueOf(s)[0].blocks).toHaveLength(1);
  const r = {
    ...newResume(),
    name: "Research",
    resume_draft: "Python machine learning",
  };
  expect(recommend(j, [{ ...r, job_id: "unrelated" }, r])[0].r).toBe(r);
});

test("local search batch mixes platforms and keeps incomplete evidence pending", async () => {
  const { collectLeads, answerKeys } = await import("../src/deskRules");
  const input = [
    [
      "JP",
      "https://jp.linkedin.com/jobs/view/1001/",
      "Demo",
      "Satellite Engineer",
      "Tokyo",
      "Remote sensing and AWS",
    ],
    [
      "CN",
      "https://www.iguopin.com/job/detail?id=222",
      "示例",
      "算法工程师",
      "",
      "算法开发",
    ],
    ["JP", "https://example.com/", "Demo", "Engineer", "", "AWS"],
  ];
  const s = stateSchema.parse(collectLeads(blankState(), input));
  expect(s.jobs.length).toBe(2);
  expect(collectLeads(s, input)).toBe(s);
  expect(queueOf(s).map((x) => x.bucket)).toEqual(["待核实", "待核实"]);
  expect(answerKeys(s.jobs[0])).toContain("topic");
});
test("search import respects supplied deadlines and rejects expired listings", async () => {
  const { collectLeads } = await import("../src/deskRules");
  const row = [
    "CN",
    "https://www.iguopin.com/job/detail?id=123",
    "Demo",
    "数据分析",
    "上海",
    "校招",
  ];
  const s = collectLeads(blankState(), [
    [...row, "2000-01-01"],
    [...row, "2099-01-30"],
  ]);
  expect(s.jobs.map((x) => x.deadline)).toEqual(["2099-01-30"]);
});
test("minimum professional experience respects ranges and preferences", async () => {
  const { aboveLimit } = await import("../src/deskRules");
  for (const jd of [
    "社会人経験2年以上",
    "1–3年工作经验",
    "3年经验优先",
    "実務経験2〜4年",
    "3 years of experience preferred",
    "two years of experience",
    "2 to 5 years of experience",
    "5 years of experience or 2 years of experience with PhD",
  ])
    expect(aboveLimit(jd, 2), jd).toBe(false);
  for (const jd of [
    "実務経験3年以上",
    "要求三年以上工作经验",
    "3+ years in Cloud Engineering",
    "3至5年工作经验",
    "three years of experience",
  ])
    expect(aboveLimit(jd, 2), jd).toBe(true);
});
