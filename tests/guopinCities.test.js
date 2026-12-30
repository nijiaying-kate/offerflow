import { it, expect } from "vitest";
import {
  cityList,
  reviewedRows,
  mergeReviews,
  citiesFor,
} from "../src/guopinCities";
import { newJob } from "../src/model";
const now = Date.parse("2027-01-01T08:00:00+08:00");
const d = (j) => j.guopin.decision;
const row = (id, date = "2027-01-02", time = "00:00:00") => ({
  company: "示例企业",
  role: "算法工程师" + id,
  location: "上海-浦东新区、杭州",
  job_link: "https://www.iguopin.com/job/detail?id=" + id,
  group: "示例校招",
  deadline: date,
  notes: date ? "【报名截止】" + date + " " + time + "（北京时间）" : "",
  role_category: "研发",
  decision: {
    label: "能投",
    reason: "示例",
    posting: id,
    reviewed: "2026-12-31",
    quota: "未公布",
    order: 1,
  },
});
const data = JSON.stringify([
  row("9", ""),
  row("1"),
  row("1"),
  row("2", "2027-01-01", "09:00:00"),
  row("7", "2027-01-01", "08:00:00"),
]);
const original = {
  jobs: [newJob({ source: "其他", company: "示例", role: "工程师" })],
  guopinExclusions: [],
};
it("preserves unrelated data, removes duplicates and expired jobs, orders by Beijing time", () => {
  let s = mergeReviews(original, data, ["9", "1", "2"], now);
  expect(s.jobs[0]).toBe(original.jobs[0]);
  expect(cityList(s.jobs, [], d, now).map((x) => x.decision.posting)).toEqual([
    "2",
    "1",
    "9",
  ]);
  expect(
    cityList(s.jobs, [], d, now + 3600000).map((x) => x.decision.posting),
  ).toEqual(["1", "9"]);
  expect(reviewedRows(data, s, now).some((x) => x.job)).toBe(false);
  expect(citiesFor("四川省成都市、浙江省杭州市")).toEqual(["杭州", "成都"]);
  expect(citiesFor("北京-上海路")).toEqual([]);
});
it("respects exclusions, previous applications and protected organizations", () => {
  const state = mergeReviews(original, data, ["9", "1", "2"], now);
  let j = state.jobs.at(-1);
  for (const scope of ["job", "company"]) {
    let rules = [{ company: j.company, posting: "2", scope }];
    expect(cityList(state.jobs, rules, d, now).length).toBe(
      scope === "company" ? 0 : 2,
    );
    expect(() =>
      mergeReviews(
        { ...original, guopinExclusions: rules },
        data,
        ["9", "1", "2"],
        now,
      ),
    ).toThrow();
  }
  expect(
    cityList([...state.jobs, { ...j, status: "applied" }], [], d, now),
  ).toHaveLength(2);
  expect(
    cityList(
      [...state.jobs, { ...j, notes: "【必投 · 示例 1/2】" }],
      [],
      d,
      now,
    ),
  ).toHaveLength(0);
  expect(
    reviewedRows(
      data,
      { jobs: [{ ...j, notes: "【必投 · 示例 1/2】" }] },
      now,
    ).some((x) => x.job),
  ).toBe(false);
});
