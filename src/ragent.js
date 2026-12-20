import { isDuplicate } from "./importer";
import { newJob } from "./model";

import { salaryBounds, salaryEligibility } from "../extension/salary.js";
export { salaryEligibility };
export const weights = {
  relevance: 30,
  skills: 20,
  requirements: 20,
  experience: 15,
  finance: 5,
  doctorate: 4,
  english: 3,
  chinese: 1,
  japanese: 2,
};
export function gradeFor(score) {
  return score >= 85
    ? "S"
    : score >= 75
      ? "A"
      : score >= 65
        ? "B"
        : score >= 55
          ? "C"
          : "D";
}
export function excludesJapanese(text) {
  const normalized = text.normalize("NFKC").toLowerCase();
  let required = false;
  for (const part of normalized.split(/(?=【)|[\n。;；■,、]/)) {
    const line = part.trim();
    if (/^(【|必須|歓迎|尚可|required:|preferred:)/.test(line))
      required = /^(【[^】]*必須|必須|required:)/.test(line);
    if (
      /歓迎|尚可|望ましい|不問|不要|必須では|必須でない|preferred|optional|a plus|not required|not mandatory|or n2|またはn2|n1[・/〜~]n2/.test(
        line,
      )
    )
      continue;
    const strict =
      /\bn\s*1\b|n1(?=[必資取保以])|(?:business|native)(?:[ -]level)?\s+japanese|japanese\s*[:( -]*\s*(?:business|native)|日本語(?:力)?(?:は|が|の|:|\s)*(?:ビジネス|ネイティブ|上級|母語)|(?:ビジネス|ネイティブ|上級)(?:レベル)?の日本語|^ネイティブレベル必須/.test(
        line,
      );
    if (
      strict &&
      (required ||
        /必須|必需|が必要|required|mandatory|must (?:have|be|speak)/.test(line))
    )
      return true;
  }
  return false;
}
export function analyze(job, profile = {}, customWeights = weights) {
  const norm = (s) =>
    String(s || "")
      .normalize("NFKC")
      .toLowerCase();
  const title = norm(job.role),
    body = norm(job.r_agent?.description || job.notes);
  const [duties, ...rest] = body.split(
    /求める能力・経験|応募資格|必須条件|requirements:|(?=【必須)/,
  );
  const work = title + " " + duties,
    all = title + "\n" + body;
  const required = rest
    .join("\n")
    .split(/【?歓迎|望ましい|尚可|preferred|nice to have/)[0];
  const reasons = [],
    risks = [];
  const finance =
    /金融|銀行|証券|資産運用|クオンツ|与信|信用リスク|fintech|credit risk|不正検知/.test(
      work + " " + norm(job.company),
    );
  const model =
    /機械学習|深層学習|モデル(開発|構築|検証|分析|改善)|予測モデル|数理最適化|自然言語処理|クオンツ|machine learning|deep learning|スコアリング|時系列|需要予測|アルゴリズム開発/.test(
      work,
    );
  const ai =
    model ||
    /\bai\b|人工知能|llm|データサイエン|data scien|生成ai|research scientist/.test(
      work,
    );
  const data =
    /データ分析|統計|データ基盤|データエンジニア|定量分析|data analy|信用リスク|与信/.test(
      work,
    );
  const sales = /技術営業|営業職|\bfae\b|セールスエンジニア/.test(title);
  const unrelated =
    /機械設計|エンジン設計|内燃機関|機械実験|一般事務|保険事務|事務企画|品質管理|生産管理|品質評価|インフラ運用|監視運用/.test(
      title,
    ) &&
    !/機械学習モデル|ai開発|aiモデル|モデル(構築|開発)|予測モデル|画像認識/.test(
      work,
    );
  const research =
    /研究|アルゴリズム|モデル(開発|検証|構築)|research|r&d|論文/.test(work);
  const points = {};
  // Separate work performed from technical overlap and evidence of experience.
  const event = /ウェビナー|説明会|応募意思不問|webinar/.test(title);
  points.relevance =
    event || unrelated
      ? 0
      : sales
        ? 4
        : model
          ? 30
          : ai
            ? 26
            : data
              ? 20
              : finance
                ? 9
                : 4;
  const technical = work + " " + required;
  const overlap = [
    [
      /機械学習|深層学習|学習モデル|machine learning|deep learning|予測モデル|モデル開発|モデル構築/,
      "机器学习",
    ],
    [/python|pytorch|tensorflow|scikit/, "Python"],
    [/統計|数理|定量分析|モデル検証|時系列|アルゴリズム/, "统计与建模"],
    [
      /データ分析|データ活用|データサイエン|data scien|データ解析|分析手法/,
      "数据分析",
    ],
    [/自然言語処理|生成ai|テキスト分析|llm|画像認識|言語モデル/, "AI 应用"],
  ].filter(([pattern]) => pattern.test(technical));
  points.skills =
    unrelated || sales
      ? 0
      : Math.min(20, (model ? 10 : ai ? 8 : data ? 6 : 0) + 4 * overlap.length);
  if (points.skills && overlap.length)
    reasons.push(overlap.map(([, label]) => label).join("、"));
  points.experience =
    unrelated || sales
      ? 1
      : research && (ai || data)
        ? 15
        : model
          ? 13
          : ai && finance
            ? 12
            : ai || data
              ? 9
              : finance
                ? 6
                : 1;
  if (!unrelated && !sales) {
    if (model) reasons.push("模型与算法");
    else if (ai) reasons.push("AI 与数据科学");
    else if (data) reasons.push("数据分析或工程");
    if (points.experience === 15) reasons.push("研究开发");
  }
  points.finance = finance ? (ai || data ? 5 : 2) : 0;
  if (finance) reasons.push("金融科技背景");
  points.doctorate = /博士|ph\.?d|doctoral/.test(all)
    ? 4
    : /研究経験|論文|学会/.test(all)
      ? 3
      : points.experience === 15
        ? 2
        : 0;
  if (points.doctorate >= 3) reasons.push("博士研究背景");
  points.english = /英語|english|toeic/.test(all)
    ? 3
    : /海外チーム|グローバル/.test(work)
      ? 1
      : 0;
  points.chinese = /中国語|mandarin|chinese/.test(all) ? 1 : 0;
  if (points.english === 3) reasons.push("英语");
  if (points.chinese) reasons.push("中文");
  const japaneseExcluded = excludesJapanese(all);
  points.japanese = japaneseExcluded
    ? 0
    : /日本語不問|日本語不要|no japanese required/.test(all)
      ? 2
      : 1;
  // Unknown requirements earn partial credit, never an assumed full match.
  const unspecified =
    !required.trim() || /各参考求人|求人に準じ/.test(required);
  let fit = unspecified ? 8 : 12;
  const years = profile.full_time_fintech_years ?? 0,
    academic = profile.academic_ai_research_years ?? 0;
  let penalty = 0;
  if (
    /機械学習|統計|python|データ分析|定量分析|研究経験|博士|金融業界/.test(
      required,
    )
  )
    fit += 5;
  if (/英語|中国語|fintech|金融業界/.test(required)) fit += 3;
  const gap = (label, cost) => {
    risks.push(label);
    penalty += cost;
  };
  for (const part of required.split(/[。\n■;・]/)) {
    const n = Number(
      part.match(/(\d+)\s*年(?:以上|程度|目安|間|の|$|[)])/)?.[1],
    );
    if (!n || /不問|不要|卒業|卒業予定|年度/.test(part)) continue;
    if (/研究経験|研究歴|博士課程|学術研究/.test(part) && !/実務/.test(part)) {
      if (n > academic) gap("需核实 " + n + " 年研究经历", 6);
    } else if (/経験|実務|業務|開発|社会人|勤務/.test(part) && n > years) {
      gap(
        "要求约 " + n + " 年实务，已知金融科技工作 " + years + " 年",
        n >= 5 ? 18 : 8,
      );
    }
  }
  if (
    /マネジメント経験|組織マネジメント|管理職として|pmまたはpl|プロジェクトマネージャー経験/.test(
      required,
    )
  )
    gap("管理或带队经验待核实", 14);
  if (
    /クラウド|aws|azure|gcp/.test(required) &&
    /構築|設計|運用経験/.test(required)
  )
    gap("云平台实务待核实", 9);
  if (/資産運用に関する知見|金融工学|デリバティブ|投資スキーム/.test(required))
    gap("资管或金融工程专业知识待核实", 7);
  if (/toeic\s*[:：]?\s*(\d{3})/.exec(required)?.[1] > 815)
    gap("英语分数要求高于 TOEIC 815", 5);
  if (/n2/.test(required) || /n2\s*(必須|required)/.test(body))
    risks.push("需核实 N2 资格");
  if (unspecified) risks.push("必須条件待核实");
  if (japaneseExcluded) risks.push("日语硬性要求超出范围");
  if (sales) gap("核心职责偏销售", 12);
  if (unrelated) risks.push("核心职责与 AI 方向不符");
  if (/entra id|認証連携/.test(required)) gap("身份认证集成经验待核实", 4);
  if (/mcp|function calling/.test(required))
    gap("生成式 AI 外部集成经验待核实", 3);
  if (event) risks.push("说明会或活动，非直接招聘");
  points.requirements = Math.max(0, Math.min(20, fit) - penalty);
  const value = job.r_agent?.salary;
  const salary = salaryEligibility(value, profile.minimum_salary || 4000000);
  if (salary === "exclude")
    risks.unshift(
      salaryBounds(value)?.low > 6500000
        ? "年收下限超过 650 万"
        : "年收上限低于最低要求",
    );
  if (salary === "unknown") risks.unshift("年收范围待核实");
  const eligibility =
    japaneseExcluded || unrelated || event ? "exclude" : salary;
  const keys = Object.keys(weights);
  const use = keys.every((k) => Number.isFinite(customWeights?.[k]))
    ? customWeights
    : weights;
  const score = Math.round(
    (100 * keys.reduce((n, k) => n + (points[k] * use[k]) / weights[k], 0)) /
      (keys.reduce((n, k) => n + use[k], 0) || 1),
  );
  return {
    points,
    score,
    grade: gradeFor(score),
    eligibility,
    salary,
    japaneseExcluded,
    reasons,
    risks: [...new Set(risks)],
  };
}
export function parseRagentRows(raw) {
  const lines = raw.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) throw new Error("请粘贴带表头的 TSV 数据。");
  const headers = lines
    .shift()
    .split("\t")
    .map((s) => s.trim().toLowerCase());
  const field = (row, names) => {
    const i = headers.findIndex((h) => names.includes(h));
    return i < 0 ? "" : (row[i] || "").trim();
  };
  return lines.map((line) => {
    const row = line.split("\t");
    const company = field(row, ["company", "会社", "企業名", "公司"]);
    const role = field(row, ["role", "title", "求人名", "職種", "职位"]);
    if (!company || !role) throw new Error("每行须有 company 和 role。");
    const link = field(row, ["url", "link", "job_link", "求人url"]);
    if (link && !/^https:\/\//i.test(link))
      throw new Error("岗位链接须为 HTTPS。");
    return {
      company,
      role,
      job_link: link,
      location: field(row, ["location", "勤務地", "地点"]),
      salary: field(row, ["salary", "年収", "薪资"]),
      description: field(row, ["description", "jd", "仕事内容", "岗位描述"]),
      platform_id: field(row, ["id", "job_id", "求人id"]),
    };
  });
}
export function importRagent(state, rows, profile, customWeights) {
  let added = 0,
    updated = 0;
  const jobs = [...state.jobs];
  const byId = new Map(),
    unidentified = new Set();
  jobs.forEach((job, index) => {
    if (job.source !== "R-Agent") return;
    if (job.r_agent?.platform_id) byId.set(job.r_agent.platform_id, index);
    else unidentified.add(index);
  });
  for (let row of rows) {
    let index = row.platform_id ? byId.get(row.platform_id) : undefined;
    if (index === undefined) {
      for (const candidate of row.platform_id ? unidentified : jobs.keys()) {
        if (
          jobs[candidate].source === "R-Agent" &&
          isDuplicate(row, jobs[candidate])
        ) {
          index = candidate;
          break;
        }
      }
    }
    index ??= jobs.length;
    if (row.platform_id) {
      byId.set(row.platform_id, index);
      unidentified.delete(index);
    } else unidentified.add(index);
    const existing = jobs[index];
    const old = existing?.r_agent;
    row = {
      ...row,
      description: row.description || old?.description || "",
      observed:
        old?.observed === "requested"
          ? "requested"
          : row.observed || old?.observed || "",
    };
    const source = {
      ...row,
      r_agent: {
        observed: row.observed,
        platform_id: row.platform_id,
        salary: row.salary,
        description: row.description,
        analysis_hash: "",
        analysis: null,
      },
    };
    const hash = JSON.stringify([
      "kate-v4",
      row.company,
      row.role,
      row.location,
      row.salary,
      row.description,
      row.observed,
      customWeights,
      profile?.minimum_salary,
    ]);
    if (existing) {
      if (existing.r_agent?.analysis_hash === hash) {
        if (row.job_link && existing.job_link !== row.job_link)
          jobs[index] = {
            ...existing,
            job_link: row.job_link,
          };
        continue;
      }
      const next = {
        ...existing,
        company: row.company,
        role: row.role,
        location: row.location,
        job_link: row.job_link || existing.job_link,
        r_agent: {
          ...source.r_agent,
          review_note:
            existing.r_agent?.description === source.r_agent.description
              ? existing.r_agent?.review_note
              : undefined,
          analysis_hash: hash,
          analysis: analyze(source, profile, customWeights),
        },
        updated_at: new Date().toISOString(),
      };
      jobs[index] = next;
      updated++;
    } else {
      const analysis = analyze(source, profile, customWeights);
      jobs.push(
        newJob({
          company: row.company,
          role: row.role,
          location: row.location,
          job_link: row.job_link,
          source: "R-Agent",
          status: "to_review",
          r_agent: { ...source.r_agent, analysis_hash: hash, analysis },
        }),
      );
      added++;
    }
  }
  return { state: { ...state, jobs }, added, updated };
}
