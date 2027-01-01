import { isDuplicate } from "./importer";
import { newJob } from "./model";

import { salaryBounds, salaryEligibility } from "../extension/salary.js";
export { salaryEligibility };
const baseWeights = {
  relevance: 20,
  skills: 15,
  requirements: 30,
  experience: 20,
  finance: 5,
  doctorate: 4,
  english: 3,
  chinese: 1,
  japanese: 2,
};
export const weights = {...baseWeights, relevance:25, skills:25, requirements:15, experience:15, finance:3, doctorate:12, japanese:1};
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
export const strictConditions = {
  technical:true, weekend:true, holidays:true, permanent:true,
};

export function workConditions(job) {
  const agent = job.r_agent || {};
  const text = [job.role, agent.description || job.notes, agent.evidence]
    .join("\n").normalize("NFKC").replace(/[ \t]/g,"");
  const days = agent.holidayDays ?? Number(text.match(/年間休日(?:数)?[:：\s]*(\d{2,3})日/)?.[1]);
  // Ignore compensation clauses, not a separate weekend shift in the same ad.
  const exceptions = text
    .replace(/休日出勤は原則なく(?=[、。\n]|$)/g,"")
    .replace(/(?:土日祝?|土曜(?:日)?|日曜(?:日)?|休日)(?:の|に)?(?:出勤|勤務|出社)(?:手当|割増賃金|割増率|割増手当)/g,"")
    .replace(/(?:土日祝?|土曜(?:日)?|日曜(?:日)?|休日)(?:の|に)?(?:出勤|勤務|出社)(?:は|が|を)?[、:]*原則(?:として)?(?:禁止|なし|無し|ありません|ない)|(?:土日祝?|土曜(?:日)?|日曜(?:日)?|休日)(?:の|に)?(?:出勤|勤務|出社)(?:は|が|を)?(?:禁止|なし|無し|ありません|ない)/g,"");
  const possible = /(?:土日祝?|土曜(?:日)?|日曜(?:日)?|休日)(?:の|に)?(?:出勤|勤務|出社)(?:する|した|をさせる)?(?:の|となる)?(?:可能性|場合)/g;
  const confirmed = /(?:土日祝?|土曜(?:日)?|日曜(?:日)?|休日)(?:の|に)?(?:出勤|勤務|出社)|土曜に[^。\n]+出勤|土日祝?を含むシフト/.test(exceptions.replace(possible,""));
  const off = /土日(?:祝)?休|土曜(?:日)?[、・/]*日曜(?:日)?(?:祝日)?(?:休み|[、,。)]|$)|週休2日制[(]土[・、]?日/m.test(text) ||
    (/土曜(?:日)?出勤なし/.test(text) && /日曜(?:日)?出勤なし/.test(text));
  const weekend = confirmed ? false : possible.test(exceptions) || /部署によってはシフト制/.test(text) ? null : off ? true : null;
  const permanent = /契約社員|派遣社員|正社員登用|パート採用/.test(text)
    ? false : /(?:^|\n)(?:雇用形態[:：]?)?正社員(?:のみ|[（(]|$|\n)|正社員$/.test(text) ? true : null;
  return {weekend, permanent, holidays: Number.isFinite(days) ? days >= 120 : null, days: days || null};
}

// A choice group counts once. Keep independent conditions outside the group.
function requirementGroups(text, profile) {
  const groups = [];
  const matched = [];
  let choices = null;
  const tokens = text.replace(/、?加えて/g,"\n加えて").replace(/【[^】]*\d+年以上[^】]*】/g,"")
    .replace(/、(?=(?:以下|下記)の?(?:いずれか|何れか|どれか))/g,"\n")
    .replace(/(?:および|かつ|及び)(?=[^。\n]*経験)/g, (word, offset, full) =>
      full.slice(0,offset).endsWith("経験") ? "\n" : word)
    .split(/(【[^】]+】)|[。\n■;◆]|(?:^|\n)・/).filter(Boolean);
  for (let part of tokens) {
    part = part.trim().replace(/^[・●]\s*/, "");
    if (!part) continue;
    if (/^【/.test(part)) choices = null;
    if (/^(?:【)?(?:以下の?|下記の?)?(?:いずれか|何れか|どれか|one of)/.test(part) && !/2つ以上|二つ以上|2項目以上/.test(part)) {
      choices = [];
      groups.push(choices);
      if (/^【/.test(part)) continue;
      part = part.replace(/^(?:以下の?|下記の?)?(?:いずれか|何れか|どれか|one of)(?:必須)?[:\s]*/, "");
      if (!part || /^(?:の)?(?:ご)?経験をお持ちの方$/.test(part)) continue;
    }
    if (/^【.*】$/.test(part) || /^(以下|下記).*(すべて|全て|両方).*(方|必須|経験|:)$/.test(part)) {
      choices = null;
      if (/^【.*(?:資格|経験|必須).*】$/.test(part) && /n1|toeic|\d+年|資格保有/.test(part)) groups.push([part]);
      continue;
    }
    if (/^(?:海外出張|英語力|日本語|toeic|加えて|上記に加え|かつ|共通必須)/.test(part)) choices = null;
    part = part.replace(/^(?:加えて|共通必須)[:、]?/,"").replace(/^\d+[.)]\s*/, "");
    const options = part.split(/\s+or\s+|(?<=経験)(?:または|もしくは|又は)/).map(s=>s.trim()).filter(Boolean);
    if (choices) choices.push(...options);
    else groups.push(options);
  }
  const pending = [], active = [];
  for (const group of groups.filter(g=>g.length)) {
    const hit = group.find(part => {
      const skill = profile.resume_rules?.verified_skills?.find(([pattern])=>new RegExp(pattern).test(part));
      if (skill) matched.push(skill[1]);
      return skill || profile.verified_requirements?.includes(part) ||
        /^(?:実務)?経験(?:不問|不要)$|^日本語不問$/.test(part) ||
        (profile.academic_ai_research_years > 0 && /^(?:ai|機械学習|人工知能)(?:分野の)?研究経験$/.test(part)) ||
        (profile.full_time_fintech_years > 0 && /^(?:fintech|金融業界|金融技術)(?:での|の)?実務経験$/.test(part));
    });
    active.push(...(hit ? [hit] : group));
    if (!hit) pending.push(group.length > 1 ? "满足其一："+group.join(" / ") : group[0]);
  }
  return {pending, active, matched};
}

export function precisionGroups(job) {
  const text = (job.role+" "+(job.r_agent?.description||"").split(/求める能力|応募資格|【必須/)[0]).normalize("NFKC").toLowerCase();
  const ai = /\bai\b|人工知能|機械学習|深層学習|llm|machine learning/.test(text);
  const groups = new Set(job.r_agent?.financeGroups || []);
  if (/金融|銀行|保険|証券|信用リスク|与信|fintech|決済|不正検知|カード/.test(job.company+" "+text)) {
    if (/データサイエンティスト|data scientist/.test(text)) groups.add(1);
    if (ai && /研究開発|応用研究|研究員|研究者|先端研究|研究所|アルゴリズム開発|research scientist/.test(text)) groups.add(2);
    if (/機械学習|深層学習|machine learning|deep learning/.test(text)) groups.add(3);
  }
  return [...groups].sort();
}

export function applicationBlocks(job) {
  const a = job.r_agent || {};
  const text = [job.role, a.description || job.notes, a.evidence].join("\n").normalize("NFKC");
  const blocked = [];
  if (salaryBounds(a.salary)?.low >= 8000000) blocked.push("年薪下限 ≥ 800 万日元");
  if (/派遣/.test(text)) blocked.push("含派遣字样");
  if (workConditions(job).permanent === false || /非正社員|非正規雇用|嘱託社員|アルバイト採用|業務委託契約/.test(text))
    blocked.push("非正社员");
  return blocked;
}

export function analyze(job, profile = {}, customWeights = weights, conditions = {technical:true}) {
  const norm = (s) =>
    String(s || "")
      .normalize("NFKC")
      .toLowerCase();
  const title = norm(job.role),
    body = norm(job.r_agent?.description || job.notes);
  const content = body.replace(/【[^】]*(?:魅力|福利厚生|会社紹介|当社について|部署紹介|組織紹介|アピールポイント)[^】]*】[\s\S]*?(?=【|求める能力・経験|$)/g, "");
  const [duties, ...rest] = content.split(
    /求める能力・経験|応募資格|必須条件|requirements:|(?=【必須)/,
  );
  const scopedDuties = profile.resume_rules?.experience
    ? duties.split(/【[^】]*(?:プロジェクト例|案件例|導入事例|開発実績|プロジェクト実績|案件事例|企業の特徴|当社の強み)[^】]*】/)[0]
        .split(/[。\n]/).filter(line=>!/実績を誇|実績が豊富|プロジェクト例|案件例|導入事例/.test(line)).join("\n")
    : duties;
  const primary = scopedDuties.split(/その他付随業務|その他の付随業務|付随する業務|付随業務|その他の業務/)[0]
    .replace(/【(?:本ポジションの|仕事の|当社の)?魅力】[\s\S]*?(?=【|$)/g, "");
  const work = title + " " + primary,
    all = title + "\n" + content;
  const mandatory = rest
    .join("\n")
    .split(/【[^】]*(?:歓迎|尚可|求める人物像|優遇|当社とは|企業概要|募集背景|会社概要|背景|当社の特徴)[^】]*】|歓迎条件|歓迎要件|望ましい|尚可|preferred|nice to have/)[0]
    .split(/【(?:データの可視化|労働環境|プロジェクト例|案件例|開発環境|制度|仕事内容|[^】]*とは】)/)[0]
    .replace(/【(?:必須|必須要件|必須条件)】/g,"\n").trim();
  const {pending:unverified, active:parts, matched} = requirementGroups(mandatory,profile);
  const strict = !!profile.resume_rules?.strictEvidence;
  const outreach = strict && profile.resume_rules.outreach;
  const review = outreach && profile.resume_rules.reviews?.[job.r_agent?.platform_id];
  const required = parts.join("\n");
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
  const nonTechnical = /講師|インストラクター|研修トレーナー|教員|保険営業|営業職|法人営業|営業担当|販売スタッフ|人材紹介|採用担当|人事担当|一般事務|営業事務|カスタマーサポート|窓口業務|ファイナンシャルプランナー|キャリアアドバイザー/.test(title) ||
    /セミナー講師(?:業務|および)|fp個別相談業務|個人向け保険営業/.test(primary);
  const cloudRole = /クラウドネイティブ|cloud[- ]?native|finops|sre\b|サイトリライアビリティ|ai(?:インフラ|基盤)|ai infrastructure/.test(title) &&
    /研究開発|研究員|r&d|エンジニア|設計|構築|技術開発|アーキテクト|開発・運用|site reliability engineer|^sre\b/.test(title+" "+primary.slice(0,300));
  const core = cloudRole || /機械学習|深層学習|データサイエンティスト|データアナリスト|データ分析官|クオンツ|数理最適化|統計解析|定量分析|モデル(開発|構築|検証|分析|改善)|予測モデル|アルゴリズム開発|自然言語処理|画像認識|金融工学|スコアリング|machine learning|data scientist|data analyst|research scientist|時系列分析|需要予測|ai(?:の|を用いた)?(?:研究|開発|モデル|エンジニア)|(?:ai|llm).{0,12}(?:実装|学習|検証)|(?:リスク|与信).{0,12}(?:計測|モデル|定量分析)/.test(work) ||
    /データ分析|データ解析|データ・?アナリティクス/.test(title) ||
    (/データ分析|データ解析/.test(primary) && /python|統計|数理|sas\b|機械学習/.test(primary+" "+required));
  const engineering = !!profile.resume_rules?.experience &&
    /システムエンジニア|開発se|上流se|システム開発|webアプリ|フロントエンド|アプリ開発|sasエンジニア|ソフトウェア開発/.test(title+" "+primary.slice(0,180));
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
          ? 20
          : ai
            ? 17
            : data
              ? 14
              : finance
                ? 9
                : 4;
  const skillText = work + " " + required;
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
  ].filter(([pattern]) => pattern.test(skillText));
  points.skills =
    unrelated || sales
      ? 0
      : Math.min(15, (model ? 6 : ai ? 5 : data ? 4 : 0) + 3 * overlap.length);
  if (points.skills && overlap.length)
    reasons.push(overlap.map(([, label]) => label).join("、"));
  const years = profile.full_time_fintech_years ?? 0,
    academic = profile.academic_ai_research_years ?? 0;
  const acceptsResearch = /(?:研究|大学院|アカデミア|博士課程|学生時代|学術).{0,20}(?:含む|でも可|も可|経験可|認め|代替|問わず)|学術研究経験でも/.test(required);
  const junior = /実務経験(?:は|が|を)?(?:不問|不要)|未経験(?:者)?歓迎/.test(title+" "+required) ||
    /博士(?:号取得者)?歓迎|ポスドク歓迎|【歓迎[^】]*】[^【]*博士/.test(all);
  points.experience =
    unrelated || sales
      ? 1
      : research && (ai || data)
        ? 16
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
    if (research && (ai || data)) reasons.push("研究开发");
  }
  if (cloudRole && !sales && !unrelated) {
    points.relevance = Math.max(points.relevance,14);
    reasons.push("云原生、FinOps 或可靠性工程技术岗");
  }
  points.finance = finance ? (ai || data ? 5 : 2) : 0;
  if (finance) reasons.push("金融科技背景");
  points.doctorate = /博士|ph\.?d|doctoral/.test(all)
    ? 4
    : /研究経験|論文|学会/.test(all)
      ? 3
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
  const japaneseExcluded = excludesJapanese(strict ? required : all) || required.split("\n").some(line =>
    !/歓迎|不問|尚可|不要|必須では/.test(line) &&
    /日本語(?:力)?[:\s]*(?:ネイティブ|母語|native)|ネイティブレベルの日本語|native.level japanese|japanese:\s*native/.test(line));
  points.japanese = japaneseExcluded
    ? 0
    : /日本語不問|日本語不要|no japanese required/.test(all)
      ? 2
      : 1;
  // Unknown requirements earn partial credit, never an assumed full match.
  const unspecified =
    !required.trim() || /各参考求人|求人に準じ/.test(required);
  let fit = unspecified ? 6 : 12;
  const manager = /マネージャー?|マネジャー?|管理職|部長|課長|リーダー|プロジェクトマネジメント|\b(?:pm|pl|manager|director|lead)\b|チーム管理|部下育成|マネジメント経験|組織マネジメント|管理経験/.test(title+" "+required);
  const client = /クライアントワーク|顧客.{0,20}提案|提案.{0,15}経験|提案力|顧客折衝|コンサル(?:ティング|タント).{0,12}経験|案件.{0,10}拡大|事業戦略|ビジネス拡大|新規開拓/.test(required);
  const alternatives = /いずれか|何れか|どれか|以下のうち|one of/.test(mandatory);
  let seniorOnly = false;
  let penalty = 0;
  if (
    /機械学習|統計|python|データ分析|定量分析|研究経験|博士|金融業界/.test(
      mandatory,
    )
  )
    fit += 9;
  if (/英語|中国語|fintech|金融業界/.test(required)) fit += 3;
  const gap = (label, cost) => {
    risks.push(label);
    penalty += cost;
  };
  if ((junior || acceptsResearch) && (ai || data || model)) {
    reasons.push(acceptsResearch ? "接受研究经历" : "欢迎博士或可无实务经验");
    points.experience = Math.min(20, points.experience + 5);
    if (!unspecified) fit += 4;
  }
  const sharedYears = mandatory.match(/【[^】]*?(\d+)年以上[^】]*】/);
  if (sharedYears && Number(sharedYears[1]) > years && !acceptsResearch) {
    const minimum = Number(sharedYears[1]);
    seniorOnly = minimum >= 5;
    points.experience = Math.min(points.experience,seniorOnly ? 3 : 10);
    gap("要求至少 "+minimum+" 年实务，已知金融科技工作 "+years+" 年",seniorOnly ? 18 : 8);
  }
  for (const part of parts) {
    const n = Number(
      part.match(/(\d+)\s*年(?:以上|程度|目安|間|の|$|[)])/)?.[1],
    );
    if (!n || /経験不問|経験不要|卒業予定|年度/.test(part)) continue;
    if (/研究経験|研究歴|博士課程|学術研究/.test(part) && !/実務/.test(part)) {
      if (n > academic) gap("需核实 " + n + " 年研究经历", 6);
    } else if (/経験|実務|業務|開発|社会人|勤務/.test(part) && n > years) {
      if (acceptsResearch && n <= academic && !/営業|マネジメント|管理職/.test(part)) continue;
      if (n >= 5 && !alternatives && !/目安|程度|歓迎|尚可/.test(part)) seniorOnly = true;
      points.experience = Math.min(points.experience,n >= 5 ? 3 : 10);
      gap(
        "要求约 " + n + " 年实务，已知金融科技工作 " + years + " 年",
        n >= 5 ? 18 : 8,
      );
    }
  }
  if (manager) {
    gap("管理职级或带队经验待核实", 9);
    points.experience = Math.min(6,points.experience);
  }
  if (client) {
    gap("客户咨询、提案或业务拓展经验待核实", 8);
    points.experience = Math.min(9,points.experience);
  }
  // A technology in a job ad is not evidence of a candidate's proficiency.
  for (const label of matched) reasons.push("必需条件依据："+label);
  if (unverified.length) risks.push("必需条件待核实："+unverified.length+" 组");
  else if (!unspecified) fit += 6;
  if (
    /クラウド|aws|azure|gcp/.test(required) &&
    /構築|設計|運用経験/.test(required)
  )
    gap("云平台实务待核实", 9);
  if (profile.resume_rules && alternatives && /金融工学/.test(required) && /予測モデル構築/.test(required))
    risks.push("可走预测建模路径，研究或实习是否计入业务经验待确认");
  else if (/資産運用に関する知見|金融工学|デリバティブ|投資スキーム/.test(required))
    gap("资管或金融工程专业知识待核实", 7);
  const toeic = /toeic\s*[:：]?\s*(\d{3})/.exec(required);
  if (toeic) {
    if (!Number.isFinite(profile.toeic)) risks.push("TOEIC 分数要求待核实");
    else if (Number(toeic[1]) > profile.toeic) gap("TOEIC 要求高于已记录的成绩", 5);
  }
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
  points.requirements = Math.max(0, Math.min(30, fit) - penalty);
  const value = job.r_agent?.salary;
  const salary = salaryEligibility(value, profile.minimum_salary || 4000000);
  if (salary === "exclude")
    risks.unshift("年收上限低于最低要求");
  if (salary === "unknown") risks.unshift("年收范围待核实");
  const commercial = /提案営業|個人営業|営業スタッフ|営業コンサル|不動産営業|ルート営業|営業[職担当]|セールス|銀行窓口|保険販売|テレアポ|採用コンサル|リクルーター|コールセンター/.test(title) ||
    /(?:営業活動|新規顧客開拓|テレアポ|販売業務|セミナーへの登壇)を(?:中心|担当|お任せ)/.test(primary);
  const technical = nonTechnical || commercial || unrelated || sales || event ? false : core || engineering ? true : null;
  const facts = {...workConditions(job), technical};
  const failed = [], missing = [];
  if (seniorOnly && !outreach) failed.push("实务年限不足（要求至少 5 年）");
  for (const [key,label] of Object.entries({
    technical:"目标技术职责", weekend:"周六日双休", holidays:"年休 ≥ 120 天", permanent:"正社员",
  })) {
    if (!conditions[key]) continue;
    if (facts[key] === false) failed.push(label);
    if (facts[key] == null) missing.push(label);
  }
  if (outreach && /シフト制|部署によってはシフト/.test(all) && !/シフト制なし/.test(all)) missing.push("轮班及周末休息");
  if (failed.length) risks.unshift("不符合："+failed.join("、"));
  if (missing.length) risks.push("待核实："+missing.join("、"));
  if (strict) {
    if (/博士号取得済|博士号を有する/.test(required) && !/見込|入社時/.test(required)) missing.push("博士学位取得时间");
    for (const [,year,month] of required.matchAll(/(20\d\d)年(\d{1,2})月(?:までに|以前に|に)?(?:入社|勤務開始)/g)) {
      if (year+"-"+month.padStart(2,"0") < profile.resume_rules.startMonth) failed.push("入职日期过早");
    }
    if (!outreach && !alternatives && !acceptsResearch && /(?:業務|開発|実務|社会人)経験(?:が|を)?\s*(?:[2-9]|\d{2,})年以上/.test(required)) failed.push("企业工作年限不足");
    if (unspecified || unverified.length || penalty || manager || client) missing.push("必需条件或经验待核实");
  }
  let eligibility = japaneseExcluded || unrelated || event || failed.length || salary === "exclude"
    ? "exclude" : missing.length ? "unknown" : salary;
  if (technical === false) {
    reasons.length = 0;
    for (const k of Object.keys(points)) points[k] = 0;
  }
  const keys = Object.keys(weights);
  const use = keys.every((k) => Number.isFinite(customWeights?.[k]))
    ? customWeights
    : weights;
  let cap = technical == null || eligibility === "exclude" ? 54 :
    manager || client ? 74 : risks.length || eligibility !== "pass" ? 84 : 100;
  let evidenceBonus = 0;
  const rules = profile.resume_rules;
  if (rules && technical && eligibility !== "exclude") {
    const evidence = [];
    let strongest = 0;
    for (const [pattern, label, bonus] of rules.matches) {
      if (!new RegExp(pattern).test(work)) continue;
      evidence.push("履历："+label);
      strongest = Math.max(strongest, bonus);
    }
    let projectBonus = 0;
    const matchedGroups = new Set();
    for (const [category, group] of Object.entries(rules.experience || {})) {
      for (const [pattern, label, bonus] of group) {
        if (!new RegExp(pattern).test(work)) continue;
        matchedGroups.add(category);
        evidence.push("履历："+label);
        projectBonus = Math.max(projectBonus, bonus);
      }
    }
    if (engineering && matchedGroups.has("professional") && matchedGroups.has("independent") &&
        /要件定義|仕様策定|基本設計|上流設計|上流工程/.test(work))
      projectBonus += 4;
    if (engineering && projectBonus && !/データ分析|機械学習|予測モデル|ai開発|データサイエン/.test(title))
      cap = Math.min(cap, 74);
    if (engineering && projectBonus && !core) {
      points.relevance = Math.max(points.relevance, 17);
      if (!manager && !client && !penalty) points.experience = Math.max(points.experience, 10);
      cap = Math.min(cap, 74);
    }
    reasons.unshift(...evidence);
    // Generic skills already contribute to overlap; reward only direct project matches.
    if (strict) evidenceBonus = strongest;
    else if (strongest >= 16 && /予測|モデル|スコアリング|時系列|リスク計測/.test(work))
      evidenceBonus = strongest;
    else if (strongest >= 8 && /回帰分析|計量経済|統計解析/.test(required))
      evidenceBonus = 6;
    evidenceBonus = Math.max(projectBonus, evidenceBonus);
    if (rules.secondary && evidence.length && core && !unspecified && eligibility === "pass") {
      const example = duties.match(/【(?:プロジェクト例|案件例|案件事例)】([^【]*)/)?.[1] || "";
      const preferred = rest.join("\n").match(/(?:【(?:歓迎|歓迎条件|歓迎要件|尚可)】|歓迎条件|歓迎要件)([^【]*)/)?.[1] || "";
      const used = new Set();
      for (const [source, label, weight] of [[preferred,"欢迎条件",0.5],[example,"项目案例",0.2]]) {
        const best = rules.secondary.filter(([pattern, name])=>!used.has(name) &&
          new RegExp(pattern).test(source) && !new RegExp(pattern).test(work))
          .sort((a,b)=>b[2]-a[2])[0];
        if (!best) continue;
        used.add(best[1]);
        const extra = best[2]*weight;
        evidenceBonus += extra;
        reasons.push(label+" "+weight*100+"%："+best[1]+" +"+Number(extra.toFixed(1)));
      }
    }
    if (!evidence.length || unspecified || eligibility !== "pass" || penalty || manager || client)
      cap = Math.min(cap, 74);
    for (const [pattern, label, limit, scope] of rules.gaps) {
      const target = scope === "all" ? all : scope === "required" ? required : title+" "+required;
      if (!new RegExp(pattern).test(target)) continue;
      risks.unshift(label);
      cap = Math.min(cap, limit);
    }
  }
  if (strict) {
    if (eligibility === "pass" && risks.length) eligibility = "unknown";
    if (eligibility !== "pass") cap = Math.min(cap,74);
    if (!unverified.length && !unspecified && technical) points.requirements = Math.max(0,30-penalty);
  }
  for (const key of keys) points[key] = +(points[key]*weights[key]/baseWeights[key]).toFixed(1);
  if (strict) {
    points.experience = technical ? Math.min(15, Math.round(points.experience/5) + evidenceBonus) : 0;
    if (technical && /論文|国際学会|研究実績/.test(required+" "+work)) points.doctorate=weights.doctorate;
    if (technical && /shap|説明可能ai|xgboost|pytorch|時系列|需要予測|モデル評価|不均衡データ/.test(work)) points.skills=Math.min(weights.skills,points.skills+3);
    if (evidenceBonus) reasons.push("项目证据已计入经验分");
  }
  // Rank transferable skills separately from application clearance.
  let challenge = false;
  if (outreach && technical && eligibility !== "exclude") {
    const [kind, note] = review || [];
    const direct = kind === "direct" || kind === "match";
    const stretch = kind === "stretch";
    const specialist = kind === "specialist";
    if (note) (direct ? reasons : risks).unshift(note);
    if (review && (stretch || specialist || /重复|轮班|出差/.test(note)) && eligibility === "pass") eligibility = "unknown";
    challenge = stretch || (!direct && (unverified.length > 0 || penalty > 0 || risks.length > 0));
    const related = core && (model || ai || data) && evidenceBonus >= 6;
    if (related && research) points.doctorate = Math.max(points.doctorate, 9);
    if (related && !unspecified && !seniorOnly) {
      points.requirements = Math.max(points.requirements, penalty ? 4 : 7);
    }
    if (direct || stretch) {
      // Reviewed transferable evidence does not certify mandatory experience.
      points.relevance = kind === "direct" ? 25 : 23;
      points.skills = Math.max(points.skills, stretch ? 20 : 22);
      points.requirements = stretch ? 7 : 14;
      points.experience = Math.max(points.experience, stretch ? 13 : 14);
      points.doctorate = Math.max(points.doctorate, kind === "direct" ? 12 : stretch ? 12 : 8);
    }
    if (specialist) cap = 64;
    else if (seniorOnly || manager || !core || unspecified || !related) cap = Math.min(cap,74);
    else cap = challenge || eligibility !== "pass" ? 84 : 100;
    if (direct || stretch) cap = kind === "direct" ? 100 : 84;
  }
  // Rank closely related duties without certifying experience or changing clearance.
  const focus = rules?.appliedFocus;
  if (focus && outreach && !review && technical && core && ai && eligibility !== "exclude" &&
      !manager && !client && !seniorOnly && !unspecified && evidenceBonus >= 6 &&
      Object.keys(strictConditions).every(k => facts[k] === true)) {
    const tracks = [
      ["research", "应用研究与模型验证", /応用研究|社会実装|モデル.{0,5}(評価|検証)|説明可能ai|機械学習.{0,8}研究開発|ai.{0,5}研究開発/],
      ["finance", "金融科技与建模", /信用リスク|与信|不正検知|決済|金融|モデルリスク|fintech/],
      ["product", "AI 产品与原型实现", /プロトタイプ|技術検証|poc|プロダクト開発|機械学習.{0,8}実装|ai.{0,8}ソリューション開発/],
    ];
    const hits = tracks.filter(([, , pattern]) => pattern.test(work));
    const bonus = Math.min(7, hits.reduce((sum,[key])=>sum+(focus[key] || 0),0));
    if (bonus) {
      const before = points.relevance + points.skills;
      points.relevance = Math.min(weights.relevance, points.relevance + bonus);
      points.skills = Math.min(weights.skills, before + bonus - points.relevance);
      const gain = +(points.relevance + points.skills - before).toFixed(1);
      if (gain > 0) reasons.unshift(hits.map(([,label])=>label).join("、")+" +"+gain);
    }
  }
  const blocks = applicationBlocks(job);
  for (const label of blocks) if (!failed.includes(label)) failed.push(label);
  if (blocks.length) {
    eligibility = "exclude";
    risks.unshift("禁止应募："+blocks.join("、"));
  }
  const ranked = /リーダー?|マネー?ジャー?|主任|係長|課長|部長|室長|本部長|責任者|管理職|シニア|リードエンジニア|チームリード|ディレクター|\b(?:ld|lead|leader|manager|senior|director|principal|head of|mgr)\b/.test(title);
  // Choosing a domain does not waive a minimum shared by every domain.
  const domainYears = mandatory.match(/(?:いずれか|何れか)の(?:領域|分野|業務)における\s*(\d+)年以上の実務経験/);
  if (seniorOnly || (domainYears && +domainYears[1] >= 5 && +domainYears[1] > years && !acceptsResearch)) {
    cap = Math.min(cap,74);
    risks.unshift("实务年限不足：最高 B");
  }
  const onsite = (all+"\n"+norm(job.r_agent?.evidence)).split(/[。\n]/).some(line =>
    /(?:客先|顧客先|取引先|お客様先)(?:での|に)?常駐/.test(line) &&
    !/常駐(?:勤務)?(?:は|が|の予定は)?(?:なし|無し|ない|ありません|ございません|一切なし)/.test(line));
  const prep = /データ(?:の)?(?:整備|抽出|加工)/.test(work) &&
    /機械学習用|分析用データ|分析・機械学習に活用/.test(work) &&
    !/モデル(?:の)?(?:構築|開発|設計|学習|実装|評価)/.test(primary);
  const business = /事業開発|事業戦略|収益モデル設計/.test(work) && /ai|生成ai/.test(work) &&
    !/モデル(?:の)?(?:構築|開発|学習|実装)/.test(primary);
  if (onsite || prep || business) {
    cap = Math.min(cap,64);
    if (onsite) risks.unshift("客户常驻风险");
    if (prep) risks.unshift("以数据准备为主，非模型开发");
    if (business) risks.unshift("AI 商业化，非技术研发");
  }
  const foreign = /外資(?:系)?(?:企業|会社|メーカー|大手|it|コンサル|金融|銀行|証券|保険|ベンダー|グローバル)|外資系/.test(
    title.replace(/外資[^、。/【】]{0,16}(?:向け|顧客|支援|担当|案件|クライアント)/g,"")
  ) || /(?:当社|弊社|当行)(?:は|が)[^。\n]{0,25}外資系(?:企業|会社|メーカー|ベンダー|銀行|金融機関)(?:です|である|として|であり)/.test(body+"\n"+norm(job.r_agent?.evidence));
  const industry = /銀行|証券|保険|信託|カード|決済|fintech|フィンテック|金融/.test(norm(job.company)+" "+title);
  const financeBoost = technical && eligibility !== "exclude" && (industry || finance) ? (industry ? 6 : 3) : 0;
  if (financeBoost) reasons.unshift("金融"+(industry ? "行业" : "业务")+" +"+financeBoost);
  let score = Math.min(cap, financeBoost + Math.round(
    (strict ? 0 : evidenceBonus) + (100 * keys.reduce((n, k) => n + (points[k] * use[k]) / weights[k], 0)) /
      (keys.reduce((n, k) => n + use[k], 0) || 1),
  ));
  if (ranked) {
    cap = Math.min(cap,54);
    score = Math.min(score,cap);
    risks.unshift("职级岗位：D");
  } else if (foreign) {
    reasons.unshift("外资企业：同分优先");
  }
  // Keep evidence gaps in the rating, not in the outreach clearance gate.
  if (outreach && eligibility !== "exclude") {
    const hard = Object.keys(strictConditions).map(key => facts[key]);
    const blocked = missing.some(label => label !== "必需条件或经验待核实") ||
      /重复|轮班/.test(review?.[1] || "") || !body.trim() || excludesJapanese(all);
    eligibility = hard.includes(false) ? "exclude" :
      blocked || hard.some(value => value !== true) || salary !== "pass" ? "unknown" : "pass";
    if (eligibility === "pass") missing.length = 0;
  }
  return {
    foreign, facts, failed, missing, points, unverified, cap, evidenceBonus,
    score,
    grade: gradeFor(score),
    gradeType: outreach && gradeFor(score)==="A" ? (challenge ? "挑战型" : "匹配型") : "",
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
export function verifyHistory(state, rows, profile) {
  const byId = new Map(rows.map(r=>[r.id,r]));
  const norm = s=>String(s || "").normalize("NFKC").replace(/\s/g,"");
  return {...state,jobs:state.jobs.map(job=>{
    const old=job.r_agent, row=byId.get(old?.platform_id);
    if (!row || job.source!=="R-Agent" || norm(row.company)!==norm(job.company) ||
        norm(row.title)!==norm(job.role) || (!row.description && row.observed!=="closed")) return job;
    const agent = {...old, evidence:row.evidence ?? old.evidence,
      holidayDays:row.holidayDays ?? old.holidayDays,
      description:row.description || old.description,
      salary:salaryBounds(row.salary) ? row.salary : old.salary,
      observed:old.observed==="requested" ? "requested" : row.observed,
      verifiedAt:new Date().toISOString(),analysis_hash:""};
    const next={...job,r_agent:agent};
    agent.analysis=analyze(next,profile,weights,strictConditions);
    return next;
  })};
}

export function rescoreJobs(state, profile, include = () => true) {
  return {...state, jobs:state.jobs.map(job => {
    if (job.source !== "R-Agent" || !job.r_agent || !include(job)) return job;
    const analysis = analyze(job, profile, weights, strictConditions);
    return {...job, r_agent:{...job.r_agent, analysis, analysis_hash:""}};
  })};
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
    const searchGroups = [...new Set([
      ...(old?.searchGroups || []), ...(row.searchGroups || []),
    ])].sort((a, b) => a - b);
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
        searchGroups,
        financeGroups: [...new Set([...(old?.financeGroups||[]), ...(row.precisionGroups||[])])],
        evidence: row.evidence ?? old?.evidence,
        verifiedAt: old?.verifiedAt,
        holidayDays: row.holidayDays ?? old?.holidayDays,
        salary: row.salary,
        description: row.description,
        analysis_hash: "",
        analysis: null,
      },
    };
    const hash = JSON.stringify([
      "candidate-fit-v7", source.r_agent.financeGroups,
      source.r_agent.evidence,
      source.r_agent.holidayDays,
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
        if ((row.job_link && existing.job_link !== row.job_link) ||
            searchGroups.length !== (old.searchGroups?.length || 0))
          jobs[index] = {
            ...existing,
            job_link: row.job_link || existing.job_link,
            r_agent: { ...old, searchGroups },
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
