import { describe, it, expect } from "vitest";
import { precisionGroups, salaryEligibility, analyze, importRagent, strictConditions, rescoreJobs } from "../src/ragent";
import { blankState, stateSchema } from "../src/model";

it("accepts new and legacy search groups together but rejects invalid IDs", () => {
  const groups = stateSchema.shape.jobs.element.shape.r_agent.unwrap().shape.searchGroups;
  expect(groups.safeParse([1,30,31,32,45]).success).toBe(true);
  expect(groups.safeParse([46]).success).toBe(false);
  expect(groups.safeParse([0]).success).toBe(false);
});

it("reclassifies legacy jobs without reusing historical numbers",()=>{
  expect(precisionGroups({role:"AI品質保証 研究開発",r_agent:{precisionGroups:[1,3]}})).toEqual([]);
  expect(precisionGroups({role:"金融 データサイエンティスト"})).toEqual([1]);
  expect(precisionGroups({role:"金融 研究開発 AI"})).toEqual([2]);
  expect(precisionGroups({role:"金融 機械学習"})).toEqual([3]);
  expect(precisionGroups({role:"製造品質保証",r_agent:{searchGroups:[1]}})).toEqual([]);
});

it("checks language score thresholds only against supplied evidence", () => {
  const job = { role: "AI engineer", r_agent: { description: "機械学習 求める能力・経験 TOEIC 750" } };
  expect(analyze(job, {}).risks).toContain("TOEIC 分数要求待核实");
  expect(analyze(job, {toeic: 700}).risks).toContain("TOEIC 要求高于已记录的成绩");
  expect(analyze(job, {toeic: 800}).risks.join(" ")).not.toContain("TOEIC 要求高于");
});

describe("mandatory groups and secondary experience", () => {
  const profile={verified_requirements:["python経験"],resume_rules:{
    matches:[["データ分析","analysis",3]],experience:{},gaps:[],
    secondary:[["金融","finance",5],["統計","stats",6]]
  }};
  const rate=(requirements,examples="")=>analyze({role:"データ分析",r_agent:{
    description:"データ分析"+examples+"求める能力・経験"+requirements,salary:"500〜600万"
  }},profile);
  it("resolves a choice once but retains separate requirements",()=>{
    expect(rate("【いずれか必須】■SAS経験■Python経験■R経験【労働環境】研修").unverified).toEqual([]);
    expect(rate("【いずれか必須】■SAS経験■R経験").unverified).toHaveLength(1);
    expect(rate("製造業に関心を有し、以下のいずれかのご経験をお持ちの方\n1)Python経験\n2)R経験\n海外出張可能").unverified)
      .toEqual(["製造業に関心を有し","海外出張可能"]);
    expect(rate("【いずれか必須】■SAS経験■Python経験【言語】日本語：ネイティブレベル").eligibility).toBe("exclude");
    expect(rate("以下すべてのご経験をお持ちの方\n・Python経験\n・ローコード開発経験").unverified).toEqual(["ローコード開発経験"]);
  });
  it("counts a preferred skill once and only a fraction of an example",()=>{
    expect(rate("Python経験【歓迎】統計","【案件例】金融、金融").evidenceBonus).toBe(4);
    expect(rate("Python経験【歓迎】統計","【案件例】統計").evidenceBonus).toBe(3);
    expect(rate("Python経験","【会社紹介】金融").evidenceBonus).toBe(0);
  });
});

it("credits independent work without crediting employer project examples", () => {
  const profile={resume_rules:{matches:[["需要予測","forecast",16]], gaps:[],
    experience:{independent:[["開発se","web app",9]]}}};
  const job={role:"開発SE",r_agent:{salary:"500〜600万",
    description:"システム開発【プロジェクト例】需要予測モデル開発 求める能力・経験 SQL"}};
  const result=analyze(job,profile);
  expect(result.evidenceBonus).toBe(9);
  profile.resume_rules.experience.professional = [["要件定義","specification",4]];
  job.r_agent.description = "要件定義、システム開発 求める能力・経験 SQL";
  expect(analyze(job,profile).evidenceBonus).toBe(13);
  expect(result.reasons.join(" ")).not.toContain("forecast");
  expect(result.score).toBeLessThan(75);
});

it("recognizes a separate mandatory native language field", () => {
  const job={role:"データ分析",r_agent:{description:"求める能力・経験 Python【言語】日本語：ネイティブレベル"}};
  expect(analyze(job).eligibility).toBe("exclude");
});

it("uses local evidence without overriding specialist gaps or eligibility", () => {
  const profile={resume_rules:{matches:[["需要予測","sample project",16]],gaps:[["音声認識","specialist",59]]}};
  const rate=(role,holidayDays=125)=>analyze({role,r_agent:{
    description:"機械学習モデル開発 求める能力・経験 Python",holidayDays,
    salary:"500〜600万",evidence:"土曜出勤なし 日曜出勤なし 正社員"
  }},profile,undefined,strictConditions);
  expect(rate("需要予測").evidenceBonus).toBe(16);
  expect(rate("研究").evidenceBonus).toBe(0);
  expect(rate("需要予測 音声認識").score).toBeLessThanOrEqual(59);
  expect(rate("研究").score).toBeLessThan(75);
  expect(rate("需要予測",119).eligibility).toBe("exclude");
});

it("blocks incidental analysis and weekend exceptions without losing application history", () => {
  const row = {company:"Example",role:"FPセミナーの講師",platform_id:"1",
    description:"金融教育・FP個別相談業務。その他付随業務 データ分析・グラフ更新",
    evidence:"正社員 土日休み 土曜にセミナー出勤がある場合は振替休日",holidayDays:125,
    salary:"450〜500万",observed:"requested"};
  const initial=importRagent(blankState(),[row],{}).state;
  const job=rescoreJobs(initial,{}).jobs[0];
  expect(job.r_agent.analysis).toMatchObject({score:0,eligibility:"exclude",facts:{technical:false,weekend:false}});
  expect(job.r_agent.observed).toBe("requested");
  expect(job.events).toEqual(initial.jobs[0].events);
});

it("does not treat risk measurement in promotional text as a technical duty", () => {
  const result = analyze({role:"統合リスク管理",r_agent:{
    salary:"600〜1000万",description:"信用リスク管理、規程整備\n【本ポジションの魅力】リスク計測から経営報告まで"
  }});
  expect(result.eligibility).toBe("unknown");
  expect(result.facts.technical).toBeNull();
});

it("requires affirmative evidence for all selected conditions", () => {
  const agent={description:"信用リスクモデル開発",salary:"500〜600万"};
  const score=(fields,conditions=strictConditions)=>analyze({role:"クオンツ",r_agent:{...agent,...fields}}, {},undefined,conditions);
  const evidence="土曜出勤なし\n日曜出勤なし\n正社員";
  expect(score({}).eligibility).toBe("unknown");
  expect(score({evidence,holidayDays:119}).eligibility).toBe("exclude");
  expect(score({evidence,holidayDays:120}).eligibility).toBe("pass");
  expect(score({evidence}, {...strictConditions,holidays:false}).eligibility).toBe("pass");
  expect(score({evidence:"土日休み 契約社員",holidayDays:125}).eligibility).toBe("exclude");
});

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
    expect(a.points.experience).toBe(12);
    expect(a.points.english).toBeGreaterThan(0);
    expect(a.points.chinese).toBe(1);
    expect(a.points.japanese).toBe(1);
    expect(
      analyze({ role: "研究所 営業", r_agent: { description: "顧客営業" } })
        .points.experience,
    ).toBe(0.8);
    expect(
      analyze({
        role: "Data analyst",
        r_agent: { description: "日本語ネイティブ必須" },
      }).points.japanese,
    ).toBe(0);
  });
  it("merges keyword memberships without replacing application history", () => {
    const row = {
      company: "Sample", role: "AI Researcher", platform_id: "123",
      salary: "400–600万円", description: "機械学習", observed: "requested",
      searchGroups: [12],
    };
    const first = importRagent(blankState(), [row], {}).state;
    const events = [{status:"applied", at:new Date().toISOString()}];
    first.jobs[0].events = events;
    const second = importRagent(first, [{...row, searchGroups:[13,12]}], {}).state;
    const third = importRagent(second, [{...row, description:"AI", observed:"open"}], {}).state;
    expect(third.jobs).toHaveLength(1);
    expect(third.jobs[0]).toMatchObject({
      events, r_agent:{searchGroups:[12,13], observed:"requested"},
    });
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
  ["650.1～900万円", "pass"],
  ["651万円〜", "pass"],
  ["年収 700万以上", "pass"],
  ["1,000~1,700万", "pass"],
  ["6,500,000円〜9,000,000円", "pass"],
  ["6,500,001〜9,000,000円", "pass"],
  ["400万円〜", "pass"],
  ["〜800万円", "unknown"],
  ["850万円", "pass"],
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
      salary: "300〜399万",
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
  expect(score("研究経験5年以上").risks.join()).not.toMatch(/年研究经历|年实务/);
  expect(score("実務経験5年以上").eligibility).toBe("exclude");
  expect(score("【以下いずれか5年以上必須】■分析経験■開発経験").eligibility).toBe("exclude");
  expect(score("【当社とは】経営提案力・マネジメント経験").score).toBe(score("").score);
  expect(score("実務経験5年以上（大学院の研究経験も可）").eligibility).toBe("pass");
  expect(score("実務経験5年以上【歓迎】博士").eligibility).toBe("exclude");
  expect(score("いずれか必須：実務経験5年以上または博士").eligibility).toBe("pass");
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
    relevance: 25,
    skills: 25,
    requirements: 15,
    experience: 15,
    finance: 3,
    doctorate: 12,
    english: 3,
    chinese: 1,
    japanese: 1,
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
        "機械学習 研究開発 データ分析 博士歓迎\n求める能力・経験\n【必須】博士 Python 英語 中国語 日本語不問",
    },
  });
  expect(a.score).toBe(84);
  expect(a.unverified).toHaveLength(1);
  expect(analyze({role:"金融 AI",r_agent:{salary:"600万",description:
    "機械学習 研究開発 データ分析 博士歓迎\n求める能力・経験\n【必須】博士 Python 英語 中国語 日本語不問"}},
    {verified_requirements:["博士 python 英語 中国語 日本語不問"]}).score).toBe(100);
  expect(
    analyze({ role: "AIウェビナー", r_agent: { salary: "500万" } }).eligibility,
  ).toBe("exclude");
});
it("separates managerial proposals from junior analytics despite shared advertising",()=>{
  const rank=(role,req)=>analyze({role,r_agent:{salary:"500万",description:
    "金融 機械学習 研究開発 データ分析\n求める能力・経験\n【必須】"+req+"【魅力】共同研究・博士・英語"}});
  const manager=rank("分析マネージャークラス","クライアントワークの経験■事業戦略への提案力");
  const member=rank("分析メンバー","Python■統計学の学習経験（実務経験不問）");
  expect(manager.score).toBeLessThan(member.score);
  expect(manager.score).toBeLessThan(75);
  expect(manager.points.doctorate).toBe(0);
  expect(manager.points.english).toBe(0);
  expect(manager.risks.join()).toMatch(/客户咨询/);
  expect(member.grade).not.toBe("S");
});

it("limits finance recommendations by actual duties and mandatory experience", () => {
  const fit = (role,description,evidence="") => analyze({role,r_agent:{salary:"700万",description,evidence}},
    {full_time_fintech_years:2,resume_rules:{strictEvidence:true,outreach:true,matches:[],gaps:[]}});
  expect(fit("金融 データサイエンティスト","機械学習 モデル構築\n求める能力・経験\n【必須】上記いずれかの領域における5年以上の実務経験").cap).toBeLessThanOrEqual(74);
  expect(fit("データエンジニア","機械学習用データ整備","取引先常駐の予定").risks).toEqual(expect.arrayContaining(["客户常驻风险","以数据准备为主，非模型开发"]));
  expect(fit("機械学習","分析用データ整備とモデル構築","客先常駐なし").risks.join()).not.toMatch(/常驻|数据准备/);
  for (const role of ["事業開発LD","サービスディレクター"]) {
    const result=fit(role,"AI基盤の事業戦略と収益モデル設計");
    expect(result.grade).toBe("D");
    expect(result.risks.join()).toMatch(/商业化/);
  }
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
it("keeps unresolved mandatory experience out of applications and scopes rescoring",()=>{
  const profile={resume_rules:{strictEvidence:true,matches:[],gaps:[]}};
  const job={source:"R-Agent",role:"機械学習研究",r_agent:{salary:"799万",description:"モデル開発\n求める能力・経験\n【必須】Python実務経験"}};
  const analysis=analyze(job,profile);
  expect(analysis.eligibility).toBe("unknown");
  expect(analysis.score).toBeLessThan(75);
  expect(rescoreJobs({jobs:[job]},profile,()=>false).jobs[0]).toBe(job);
});
it("keeps employer priority independent from application blocks",()=>{
  const rank=(role,salary="700〜1000万")=>analyze({role,r_agent:{salary,description:"機械学習モデル開発"}});
  expect(rank("外資系企業 AI開発").score).toBe(rank("AI開発").score);
  expect(rank("外資系企業向け AI開発").grade).not.toBe("S");
  for(const title of ["主任","Leader","Manager","マネージャー","リーダー"])
    expect(rank("外資系企業 AI開発 "+title).grade).toBe("D");
  expect(rank("AI開発","800〜1000万").eligibility).toBe("exclude");
  expect(rank("AI開発").eligibility).not.toBe("exclude");
  for(const title of ["派遣","契約社員","非正社員"])
    expect(rank("外資系企業 AI開発 "+title).eligibility).toBe("exclude");
});

it("separates stretch value from clearance and never overrides hard exclusions",()=>{
  const rules={strictEvidence:true,outreach:true,matches:[],gaps:[],reviews:{x:["stretch","commercial experience"]}};
  const job={role:"AI研究開発",r_agent:{platform_id:"x",salary:"700万",description:"機械学習モデル開発\n求める能力・経験\n【必須】2年以上の実務経験"}};
  const result=analyze(job,{resume_rules:rules});
  expect(result.gradeType).toBe("挑战型");
  expect(result.eligibility).toBe("unknown");
  rules.reviews.x=["match","verified"];
  expect(analyze(job,{resume_rules:rules}).gradeType).toBe("匹配型");
  job.r_agent.salary="300万";
  expect(analyze(job,{resume_rules:rules}).eligibility).toBe("exclude");
  expect(analyze(job,{resume_rules:rules}).grade).toBe("D");
});
it.each([
  ["休日出勤は原則禁止",true],["原則として休日出勤はない",true],
  ["休日出勤手当あり",true],["休日出勤の可能性あり",null],
  ["休日出勤なし",true],["休日出勤はありません",true],
  ["休日出勤は原則なく、働きやすい",true],
  ["休日勤務をさせる場合があります",null],
  ["休日出勤した場合は振替休日",null],
  ["休日出勤手当あり。月1回休日出勤あり",false],
  ["土日を含むシフト制",false],["休日出勤は原則禁止。ただし月1回休日出勤あり",false],
])("checks weekend context: %s",(clause,expected)=>{
  const result=analyze({role:"研究開発/R&D（クラウドネイティブforAI/FinOps）",
    r_agent:{salary:"500~770万",holidayDays:125,evidence:"正社員\n完全週休二日制、土曜 日曜 祝日、年末年始5日\n"+clause}
  },{},weights,strictConditions);
  expect(result.facts.weekend).toBe(expected);
  expect(result.facts.technical).toBe(true);
});
it("ranks applied work without changing clearance or rewarding failed schedules",()=>{
  const rules={strictEvidence:true,outreach:true,matches:[["機械学習","ML",8]],gaps:[]};
  const job={role:"AI研究開発",r_agent:{salary:"700万",holidayDays:125,evidence:"正社員\n土日休み",
    description:"機械学習の応用研究とプロトタイプ開発\n求める能力・経験\n【必須】Python"}};
  const rank=focus=>analyze(job,{resume_rules:{...rules,appliedFocus:focus}},weights,strictConditions);
  const focus={research:5,product:4};
  expect(rank(focus).eligibility).toBe(rank().eligibility);
  expect(rank(focus).score).toBeGreaterThan(rank().score);
  expect(rank(focus).score-rank().score).toBeLessThanOrEqual(7);
  job.r_agent.holidayDays=119;
  expect(rank(focus)).toEqual(rank());
  expect(rank(focus).eligibility).toBe("exclude");
});

it("allows outreach despite experience gaps but never relaxes schedule or application history",()=>{
  const profile={resume_rules:{strictEvidence:true,outreach:true,matches:[],gaps:[],reviews:{x:["stretch","experience"]}}};
  const agent={platform_id:"x",salary:"700万",observed:"open",holidayDays:125,
    evidence:"正社員\n土日休み",description:"機械学習モデル開発\n求める能力・経験\n【必須】強化学習の開発実務経験1年以上"};
  const job={role:"AI研究開発",job_link:"https://mypage.r-agent.com/joboffers/123",events:[],status:"to_review",r_agent:agent};
  agent.analysis=analyze(job,profile,weights,strictConditions);
  expect(agent.analysis.risks.length).toBeGreaterThan(0);
  expect(ready(job)).toBe(true);
  expect(ready({...job,events:[{status:"applied"}]})).toBe(false);
  agent.holidayDays=null;
  expect(analyze(job,profile,weights,{}).eligibility).toBe("unknown");
  agent.holidayDays=119;
  expect(analyze(job,profile,weights,{}).eligibility).toBe("exclude");
});
it("does not infer time off from allowances or tech duties from sales",()=>{
  const result=analyze({role:"FinOps 営業職",r_agent:{evidence:"休日出勤手当あり"}});
  expect(result.facts.weekend).toBeNull();
  expect(result.facts.technical).toBe(false);
});
