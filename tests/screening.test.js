import { expect, test } from "vitest";
import { trackFor, priority, checkConditions } from "../src/screening";
test("role beats employer sector", () => {
  for (const [company, role, key] of [
    ["示例银行", "大模型算法研究员", "research"],
    ["示例能源", "财务风控", "finance"],
    ["示例研究院", "经营数据分析", "general"],
    ["示例航运", "需求预测算法工程师", "energy"],
  ]) {
    expect(trackFor({ role, company }, "", "需求预测").key).toBe(key);
  }
});
test("verified evidence and screening are separate", () => {
  const j = { role: "机器学习研究员", company: "Demo", location: "Tokyo" };
  const rank = (block, proof) =>
    priority(
      j,
      "机器学习 Python 博士",
      { score: 95 },
      ["Python", "机器学习"],
      block,
      proof,
    );
  expect(rank(false, "").track.parts[2]).toBe(0);
  expect(rank(false, "机器学习").grade).toBe("S");
  expect(rank(true, "机器学习").grade).toBe("D");
});
test("distinguish language skill from certificate and salary ceiling", () => {
  const check = (jd, market = "JP") => {
    const blocks = [];
    checkConditions(
      { company: "示例大学", role: "研究员" },
      jd,
      market,
      [],
      blocks,
      4000000,
    );
    return blocks.length;
  };
  expect(check("JLPT N2相当 年収350万～550万円")).toBe(0);
  expect(check("JLPT N2合格必須")).toBe(1);
  expect(check("年収300万～390万円")).toBe(1);
  expect(check("不纳入事业编制", "CN")).toBe(1);
});
