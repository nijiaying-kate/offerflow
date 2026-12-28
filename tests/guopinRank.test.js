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
