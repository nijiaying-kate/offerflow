import { describe, it, expect } from "vitest";
import { salaryEligibility, analyze, importRagent } from "../src/ragent";
import { blankState } from "../src/model";

describe("R-Agent local analysis", () => {
  it("uses the upper salary bound without affecting score", () => {
    for (const s of [
      "350–600万円",
      "350–400万円",
      "420–460万円",
      "400–450万円",
      "600–1000万円",
    ])
      expect(salaryEligibility(s)).toBe("pass");
    for (const s of ["300–399万円", "350–390万円"])
      expect(salaryEligibility(s)).toBe("exclude");
    expect(salaryEligibility("応相談")).toBe("unknown");
    const base = {
      role: "研究員",
      r_agent: { description: "金融 AI モデル開発" },
    };
    expect(
      analyze({ ...base, r_agent: { ...base.r_agent, salary: "420–460万円" } })
        .score,
    ).toBe(
      analyze({ ...base, r_agent: { ...base.r_agent, salary: "600–1000万円" } })
        .score,
    );
  });
  it("distinguishes research, language, and mandatory Japanese gaps", () => {
    const a = analyze({
      role: "AI engineer",
      r_agent: {
        description: "機械学習 研究開発。英語を使用。中国語必須。日本語不問。",
      },
    });
    expect(a.points.experience).toBeGreaterThan(14);
    expect(a.points.english).toBeGreaterThan(0);
    expect(a.points.chinese).toBe(1);
    expect(a.points.japanese).toBe(2);
    expect(
      analyze({ role: "研究所 営業", r_agent: { description: "顧客営業" } })
        .points.experience,
    ).toBe(1);
    expect(
      analyze({
        role: "Data analyst",
        r_agent: { description: "日本語ネイティブ必須" },
      }).points.japanese,
    ).toBe(0);
  });
  it("updates the same platform ID, keeps other positions separate and preserves status", () => {
    const row = {
      company: "Sample",
      role: "AI Researcher",
      platform_id: "123",
      description: "機械学習 研究開発",
      salary: "400–600万円",
    };
    const first = importRagent(blankState(), [row], {}).state;
    expect(importRagent(first, [row], {}).added).toBe(0);
    const changed = importRagent(
      first,
      [{ ...row, description: "モデル開発" }],
      {},
    ).state;
    expect(changed.jobs).toHaveLength(1);
    expect(changed.jobs[0].r_agent.description).toBe("モデル開発");
    expect(
      importRagent(changed, [{ ...row, platform_id: "124" }], {}).state.jobs,
    ).toHaveLength(2);
  });
});

import { card, readPage, ready } from "../src/mypage";
it("keeps the original link, separates list and detail, locks prior applications", () => {
  const row = card("https://mypage.r-agent.com/joboffers/123?generation_no=2", [
    "Example",
    "AI",
    "年収",
    "300〜399万",
    "勤務地",
    "東京",
  ]);
  expect(salaryEligibility(row.salary)).toBe("exclude");
  row.salary = "350〜600万";
  let s = importRagent(blankState(), [row], {}).state;
  expect(ready(s.jobs[0])).toBe(false);
  for (const flag of ["応募する", "応募済み"]) {
    const rows = readPage(
      {
        getData: () =>
          [
            flag,
            "Example",
            "AI",
            "年収",
            "350〜600万",
            "仕事内容",
            "機械学習 研究開発",
            "求める能力・経験",
            "博士",
          ].join("\n"),
      },
      s.jobs,
    );
    s = importRagent(s, [...rows, row], {}).state;
    expect(s.jobs).toHaveLength(1);
    expect(s.jobs[0].job_link).toBe(row.job_link);
    expect(ready(s.jobs[0])).toBe(flag === "応募する");
  }
});

it.each([
  "No Japanese Required",
  "Basic",
  "Conversational",
  "Intermediate",
  "Fluent Japanese Required",
  "Japanese Optional",
  "Japanese Preferred",
  "Japanese is a Plus",
  "日本語不問",
  "日本語初級",
  "日本語中級",
  "日常会話レベル",
  "JLPT N2 Required",
  "N3必須",
  "N1歓迎",
  "",
  "英日双语工作环境",
  "【必須】JLPT N2 【歓迎】JLPT N1",
  "Business Japanese preferred",
  "Native Japanese not required",
])("retains %s", (description) => {
  expect(analyze({ r_agent: { description } }).eligibility).not.toBe("exclude");
});
it.each([
  "Business Japanese Required",
  "Native Japanese Required",
  "JLPT N1 Required",
  "ビジネスレベルの日本語必須",
  "日本語上級必須",
  "ネイティブレベル必須",
  "【必須】\n日本語能力試験Ｎ１",
  "日本語ネイティブ必須",
])("rejects %s", (description) => {
  const a = analyze({ r_agent: { description, salary: "500万円" } });
  expect(a.eligibility).toBe("exclude");
  expect(a.salary).toBe("pass");
});
it("does not rank by city or work mode", () => {
  expect(
    new Set(
      ["東京", "大阪", "北海道", "沖縄", "Remote", "Hybrid", "On-site", ""].map(
        (location) => analyze({ location }).score,
      ),
    ).size,
  ).toBe(1);
});

it.each([
  ["650〜1,533万", "pass"],
  ["６５０万円～８００万円", "pass"],
  ["650.1～900万円", "exclude"],
  ["651万円〜", "exclude"],
  ["年収 700万以上", "exclude"],
  ["1,000~1,700万", "exclude"],
  ["6,500,000円〜9,000,000円", "pass"],
  ["6,500,001〜9,000,000円", "exclude"],
  ["400万円〜", "pass"],
  ["〜800万円", "unknown"],
  ["850万円", "exclude"],
  ["350万〜", "unknown"],
  ["非公開", "unknown"],
  ["650万円", "pass"],
])("checks the lower and upper salary independently for %s", (s, result) => {
  expect(salaryEligibility(s)).toBe(result);
});
it("blocks stale cached eligibility from entering applications", () => {
  const job = {
    job_link: "https://mypage.r-agent.com/joboffers/1",
    status: "to_review",
    events: [],
    r_agent: {
      observed: "open",
      salary: "700〜900万",
      analysis: { eligibility: "pass" },
    },
  };
  expect(ready(job)).toBe(false);
});
it("separates research and mandatory professional years from preferences", () => {
  const score = (r) =>
    analyze({
      role: "金融AI",
      r_agent: {
        salary: "500〜700万",
        description:
          "仕事内容\n機械学習 モデル開発\n求める能力・経験\n【必須】Python " +
          r,
      },
    }, { academic_ai_research_years: 7, full_time_fintech_years: 1 });
  expect(score("研究経験5年以上").risks).toEqual([]);
  expect(score("実務経験5年以上").score).toBeLessThan(
    score("実務経験3年以上").score,
  );
  expect(score("【歓迎】実務経験5年以上").score).toBe(score("").score);
  expect(score("管理職としての経験").score).toBeLessThan(score("").score);
  expect(score("JLPT N2 Required").eligibility).toBe("pass");
});
it("reduces sales and excludes unrelated engineering despite incidental keywords", () => {
  const rank = (role) =>
    analyze({
      role,
      r_agent: { salary: "500万", description: "AI活用、データ分析、英語" },
    });
  expect(rank("機械設計").eligibility).toBe("exclude");
  expect(rank("技術営業").score).toBeLessThan(rank("機械学習 研究開発").score);
});

import { jobViews, inJobView } from "../src/mypage";
it("shows five views and merges application and verification states", () => {
  expect(jobViews.map(([, label]) => label)).toEqual([
    "本日新着",
    "全部已筛选",
    "已应募",
    "已跳过",
    "待核实",
  ]);
  const views = (
    observed,
    status = "to_review",
    eligibility = "pass",
    today = true,
  ) => {
    const job = {
      status,
      events: [],
      analysis: { eligibility },
      job_link: "https://mypage.r-agent.com/joboffers/12",
      r_agent: {
        observed,
        platform_id: "12",
        salary: "500万",
        analysis: { eligibility },
      },
    };
    return jobViews
      .map(([v]) => v)
      .filter((v) => inJobView(job, v, new Set(today ? ["12"] : [])));
  };
  expect(views("open")).toEqual(["today", "screened"]);
  expect(views("open", "to_apply", "pass", false)).toEqual(["screened"]);
  expect(views("requested")).toEqual(["requested"]);
  expect(views("open", "applied")).toEqual(["requested"]);
  expect(views("open", "abandoned")).toEqual(["skipped"]);
  expect(views("review")).toEqual(["pending"]);
  expect(views("open", "to_review", "unknown")).toEqual(["pending"]);
  expect(views("closed", "to_review", "unknown")).toEqual([]);
});

import { gradeFor, weights } from "../src/ragent";
it("uses the nine agreed dimensions and exact grade boundaries", () => {
  expect(weights).toEqual({
    relevance: 30,
    skills: 20,
    requirements: 20,
    experience: 15,
    finance: 5,
    doctorate: 4,
    english: 3,
    chinese: 1,
    japanese: 2,
  });
  expect([54, 55, 64, 65, 74, 75, 84, 85, 100].map(gradeFor)).toEqual([
    "D",
    "C",
    "C",
    "B",
    "B",
    "A",
    "A",
    "S",
    "S",
  ]);
  const a = analyze({
    role: "金融 AI",
    r_agent: {
      salary: "650〜1000万",
      description:
        "機械学習 研究開発 データ分析\n求める能力・経験\n【必須】博士 Python 英語 中国語 日本語不問",
    },
  });
  expect(a.points).toEqual(weights);
  expect(a.score).toBe(100);
  expect(
    analyze({ role: "AIウェビナー", r_agent: { salary: "500万" } }).eligibility,
  ).toBe("exclude");
});
it("deduplicates a full run and preserves prior decisions on reimport", () => {
  const rows = Array.from({ length: 1000 }, (_, i) => ({
    company: "企業",
    role: "AI 開発",
    salary: "600〜900万",
    observed: "open",
    description: "機械学習",
    platform_id: String(i + 1),
    job_link: "https://mypage.r-agent.com/joboffers/" + (i + 1),
  }));
  const first = importRagent(blankState(), [...rows, ...rows], {}).state;
  expect(first.jobs).toHaveLength(1000);
  first.jobs[12].status = "abandoned";
  const result = importRagent(first, rows, {}).state;
  expect(result.jobs[12].status).toBe("abandoned");
  expect(result.jobs).toHaveLength(1000);
});
