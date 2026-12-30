import { test, expect } from "vitest";
import { rank, levels } from "../src/guopinRank";
import { blankState, newJob, upsert } from "../src/model";
const review = {
  owner: levels[0],
  signer: "Example",
  proof: "Example",
  contract: "长期直签",
  business: "核心业务有保障",
  hours: "规律",
  growth: "明确晋升或技术通道",
  pay: "达到预期",
  eligible: "符合",
};
const job = newJob({
  company: "Example",
  role: "需求预测算法",
  deadline: "2030-01-01",
  guopin: review,
});
const check = (j) => rank(j, "2029-01-01");
test("verified roles rank and survive storage", () => {
  expect(check(upsert(blankState(), "jobs", job).jobs[0])).toMatchObject({
    grade: "S",
    score: 100,
  });
  expect(check({ ...job, guopin: undefined }).bucket).toBe("待核实");
  for (const change of [
    { owner: "非国企" },
    { contract: "派遣、外包或第三方" },
    { eligible: "不符合" },
  ])
    expect(check({ ...job, guopin: { ...review, ...change } }).bucket).toBe(
      "已排除",
    );
  for (const change of [
    { proof: "" },
    { owner: levels[5] },
    { contract: "项目制直签" },
  ])
    expect(check({ ...job, guopin: { ...review, ...change } }).bucket).toBe(
      "待核实",
    );
  expect(check({ ...job, notes: "劳务派遣制" }).bucket).toBe("已排除");
  expect(check({ ...job, deadline: "2028-10-10" }).bucket).toBe("已排除");
});

import { screeningNote } from "../src/guopinRank";
test("screening priority is separate from verified recommendations", () => {
  const notes = "核实优先级 S｜通用版\nExample\nCheck";
  expect(screeningNote(notes)).toMatchObject({
    order: 0,
    match: "Example",
    risk: "Check",
  });
  expect(screeningNote("Other notes").order).toBe(3);
  expect(rank(newJob({ notes, role: "数据分析" }), "2026-12-24").bucket).toBe(
    "待核实",
  );
});

import {
  priorityCompanies,
  priorityDeadline,
  priorityLabel,
} from "../src/guopinRank";
test("Guopin priority view keeps local order across deadlines and status changes", () => {
  const sample = (order, overrides = {}) => ({
    source: "国聘网",
    id: order,
    company: "Example Lab",
    status: "to_review",
    notes: "核实优先级 A｜通用版\n【必投 · 示例院 " + order + "/2】Example",
    ...overrides,
  });
  const later = sample(1, { deadline: "2099-07-01", status: "applied" });
  const sooner = sample(2, { deadline: "2099-01-01" });
  const jobs = [
    sooner,
    sample(3, { is_archived: true }),
    sample(4, { status: "abandoned" }),
    sample(5, { source: "LinkedIn" }),
    sample(6, { priority: "high", notes: "必投？" }),
    sample(7, { company: "Other Lab" }),
    later,
  ];
  const groups = priorityCompanies(jobs);
  expect(groups.size).toBe(2);
  expect(groups.get("Example Lab")).toEqual({
    name: "示例院",
    jobs: [later, sooner],
  });
  expect(priorityLabel({ notes: "【必投 · 示例院 0/2】" })).toBeNull();
  expect(jobs[0]).toBe(sooner);
  expect(priorityCompanies([]).size).toBe(0);
});
test("midnight and stale timestamps are distinguished", () => {
  const notes = "【报名截止】2099-01-01 00:00:00（北京时间）";
  expect(priorityDeadline({ deadline: "2099-01-01", notes })).toBe(
    "2099-01-01 00:00",
  );
  expect(priorityDeadline({ deadline: "2099-02-01", notes })).toBe(
    "2099-02-01",
  );
  expect(priorityDeadline({ notes })).toBe("待查");
});

test("work requirements take precedence over a priority label and review score", () => {
  for (const text of [
    "能接受频繁出差",
    "需要异地出差",
    "需在项目现场驻场",
    "必须驻厂办公",
    "入职后参加技术轮岗",
    "实行跨部门轮岗",
  ]) {
    const notes = "【必投 · 示例院 1/1】\n【岗位要点】" + text;
    expect(check({ ...job, notes }).bucket, text).toBe("已排除");
  }
  for (const notes of [
    "能接受出差",
    "需现场支持",
    "管培生",
    "是否要求轮岗",
    "负责协调现场实施团队",
  ]) {
    expect(check({ ...job, notes }).bucket, notes).toBe("待核实");
  }
  for (const notes of [
    "无需出差、驻场或轮岗",
    "无需轮岗",
    "不要求异地出差",
    "【岗位要点】数据治理\n【申请动机草稿】\n必须驻厂\n【拟向招聘方核实】是否要求轮岗？",
  ]) {
    expect(check({ ...job, notes }).bucket, notes).toBe("推荐");
  }
});
