import { postingOf } from "./jobPacket";
export const tracks = [
  [
    "Research Scientist",
    /research|研究|科研|研究員|リサーチ|r&d/i,
    "研究创新与实验设计",
    "从基线、方法和对照结果说明贡献",
    "如何验证方法优于基线，局限是什么",
    "实验 研究 論文 publication benchmark",
  ],
  [
    "Data Scientist",
    /data scien|data analy|数据|數據|データ|統計/i,
    "数据分析与决策",
    "从业务问题、指标与验证说明决策价值",
    "指标如何定义，如何排除偏差",
    "统计 分析 統計 SQL Python statistics",
  ],
  [
    "AI Engineer",
    /\bai\b|机器学习|機械学習|算法|アルゴリズム|深度学习|生成ai|machine learning|llm|ml engineer/i,
    "模型工程与交付",
    "从约束、模型取舍和可复现实验说明落地能力",
    "延迟、成本和精度之间如何取舍",
    "模型 部署 モデル PyTorch Python inference",
  ],
  [
    "Fintech",
    /金融|fintech|フィンテック|银行|銀行|风控|quant\b|risk analyst/i,
    "风险与金融建模",
    "说明模型验证、可解释性与风险控制",
    "如何防止数据泄漏，如何评估误判成本",
    "金融 风险 リスク risk validation",
  ],
  [
    "Consultant",
    /consult|咨询|コンサル|アドバイザ/i,
    "问题拆解与影响力",
    "从客户问题、选项比较和建议说明价值",
    "如何争取意见不同的利益相关方支持",
    "分析 战略 戦略 提案 strategy stakeholder",
  ],
  [
    "国央企科技岗",
    /国企|央企|国有|国聘|国资/i,
    "技术攻关与协同",
    "按资格要求突出项目职责、验收与成果转化",
    "个人承担的任务与团队成果如何区分",
    "研发 攻关 专利 技术 项目",
  ],
];
export function trackFor(j = {}) {
  const match = (text) => tracks.find((t) => t[1].test(text || ""));
  return (
    match(j.role) ||
    match(j.role_category) ||
    match([j.employerType, j.source].join(" ")) ||
    match(postingOf(j).slice(0, 1800))
  );
}
export function angle(j) {
  const t = trackFor(j);
  return t && [t[0], t[2], t[3], "面试准备", t[4]].join(" · ");
}
export function languageOf(s) {
  return /[ぁ-ヿ]|志望動機|自己PR|研究内容.{0,6}文字/i.test(s)
    ? "日本語"
    : /[\u4e00-\u9fff]/.test(s)
      ? "中文"
      : /[a-z]/i.test(s)
        ? "English"
        : "跟随岗位";
}
const terms = [
  "Python",
  "Java",
  "C++",
  "SQL",
  "R",
  "AI",
  "LLM",
  "NLP",
  "PyTorch",
  "TensorFlow",
  "AWS",
  "Docker",
  "Linux",
  "Spark",
  "Tableau",
  "Excel",
  "Git",
  "Kubernetes",
  "React",
  "Go",
  "Rust",
  "Scala",
  "RAG",
  "BI",
  "API",
  "GCP",
  "Azure",
  "機械学習",
  "机器学习",
  "machine learning",
  "深層学習",
  "深度学习",
  "データ分析",
  "数据分析",
  "統計",
  "统计",
  "研究",
  "开发",
  "開発",
  "建模",
  "分析",
  "预测",
  "実験",
  "实验",
  "部署",
  "検証",
  "优化",
  "提案",
  "設計",
  "项目管理",
  "风险管理",
  "云计算",
  "自然语言处理",
  "英語",
  "英语",
  "日本語",
];
export function contains(s, w) {
  return /^[a-z0-9+.# -]+$/i.test(w)
    ? new RegExp(
        "(^|[^a-z0-9])" + w.replace(/[+.]/g, "\\$&") + "(?![a-z0-9])",
        "i",
      ).test(s)
    : s.toLowerCase().includes(w.toLowerCase());
}
export const skillsIn = (s) => terms.filter((w) => contains(s, w));
export const paragraphsOf = (body) =>
  [...body.matchAll(/[^\r\n]+/g)]
    .filter((m) => m[0].trim())
    .map((m) => ({ start: m.index, text: m[0] }));
export function replacePart(body, p, text) {
  if (!p || body.slice(p.start, p.start + p.text.length) !== p.text)
    throw Error("原段已更新，请重新选择");
  return body.slice(0, p.start) + text + body.slice(p.start + p.text.length);
}
export function diagnose(body, jd, company, extra = "") {
  const lines = paragraphsOf(body)
    .map((p) => p.text.trim())
    .filter((t) => t.length >= 8);
  const words = [
    ...new Set([
      ...skillsIn(jd),
      ...extra
        .split(/[,，、;\n；]/)
        .map((s) => s.trim())
        .filter(Boolean),
    ]),
  ].slice(0, 50);
  const missing = words.filter((w) => !contains(body, w));
  const req = jd
    .split(/[\n。；;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => ({ s, keys: words.filter((w) => contains(s, w)) }))
    .filter((r) => r.keys.length);
  const gaps = req.filter((r) => !r.keys.some((k) => contains(body, k)));
  const ratio = (title, n, d, note) => ({
    title,
    value: d ? Math.round((100 * n) / d) : null,
    note: (d ? n + "/" + d + " · " : "") + note,
  });
  const linesWith = (title, predicate, note) =>
    ratio(title, lines.filter(predicate).length, lines.length, note);
  return [
    ratio(
      "JD 覆盖",
      req.length - gaps.length,
      req.length,
      gaps.length
        ? "未覆盖 · " + gaps[0].s.slice(0, 100)
        : "含可识别术语的要求中，至少命中一项",
    ),
    ratio(
      "关键词",
      words.length - missing.length,
      words.length,
      missing.length
        ? "待核实 · " + missing.join("、")
        : "岗位术语与自填关键词",
    ),
    linesWith(
      "成果表达",
      (s) =>
        /\d[\d.]*\s*(?:%|倍|万|件|ms|人|秒)|提升|降低|削減|向上|改善|達成|improv|reduc|deliver/i.test(
          s,
        ),
      "含指标或成果动词",
    ),
    linesWith(
      "技术深度",
      (s) =>
        skillsIn(s).length > 0 &&
        /实现|开发|设计|训练|验证|構築|実装|検証|開発|設計|built|train|develop|implement|design|validat/i.test(
          s,
        ),
      "同时写出技术与动作",
    ),
    ratio(
      "企业针对性",
      Number(!!company && contains(body, company)) +
        Number(!!req.length && req.length > gaps.length),
      Number(!!company) + Number(!!req.length),
      "公司名称、岗位要求各一项，仅作提示",
    ),
    linesWith(
      "可读性",
      (s) =>
        languageOf(s) === "English"
          ? s.split(/\s+/).length <= 35
          : Array.from(s).length <= 100,
      "每行 ≤100 字或 35 个英文词",
    ),
  ];
}
