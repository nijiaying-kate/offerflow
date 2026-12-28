import { gradeFor, weights } from "./ragent";

// Score evidence in the requirements and duties, separately from the search query.
export function scoreLinkedIn({
  role,
  evidence: e,
  skills,
  related,
  focus,
  mismatch,
  senior,
  years,
}) {
  const work = [role, e.tasks, e.required].join(" ");
  const has = (re) => re.test(work);
  const specialist =
    /電波通信|アンテナ|回路設計|無線|衛星ミッション|搭載機器|ハードウェア|electronics|intelligence systems operator|isr operator|光波システム|sales director|最高技術責任者|\bcto\b|技術部長|首席技术官/i.test(
      role,
    );
  const management =
    senior || /manager|マネージャ|管理職|负责人|最高技術責任者/i.test(role);
  const modeling = has(
    /machine learning|data scien|deep learning|模型|建模|算法|数据分析|机器学习|深度学习|機械学習|深層学習|モデル|統計分析|データ分析|予測|forecast|artificial intelligence|\bml\b|分类|预测|pytorch|xgboost/i,
  );
  const finance = has(
    /fintech|信用|与信|风控|金融|financial|payment|決済|支付|授信|银行|銀行/i,
  );
  const direct = has(
    /time[ -]series|時系列|时间序列|时序|信用リスク|与信|风控|信用风险|credit risk|財務分析|財務予測|financial distress|需要予測|需求预测|电价预测|demand forecast|tree.?shap|\bshap\b|gru\b|不均衡|決済|支付|hive\b|計量経済|econometric/i,
  );
  const research = has(/research|研究|论文|論文|publication|学会/i);
  const doctorate = has(/博士|ph\.?\s?d\b|doctorate/i);
  const coreSkills = skills.filter(
    (t) =>
      work.includes(t.toLowerCase()) &&
      !/遥感影像|卫星数据|forecast|预测|予測/.test(t),
  );
  const tech = coreSkills.filter(
    (t) =>
      !/^[a-z0-9]+$/i.test(t) || new RegExp("\\b" + t + "\\b", "i").test(work),
  ).length;
  const technicalTitle =
    /機械学習|データサイエン|数据科学|算法|机器学习|data scien|analyst|research scientist|machine learning|\bml\b/i.test(
      role,
    );
  const close = direct && e.matched && !specialist && !e.strict;
  const strongResearch = research && modeling && tech >= 2 && e.matched;
  const transferable =
    e.matched && !specialist && (modeling || finance || research || tech >= 2);
  const targeted = (focus.length || related.length) && technicalTitle;
  const uncertain =
    e.degreeGap ||
    e.specific ||
    e.yearsGap ||
    e.languageGap ||
    management ||
    mismatch ||
    (e.hasGap && !years);
  const long = years?.minimum >= 8;
  const conflict = mismatch || specialist;
  const points = {
    relevance: specialist
      ? 5
      : close
        ? 25
        : technicalTitle && modeling
          ? 23
          : transferable
            ? 20
            : targeted
              ? 17
              : modeling
                ? 14
                : focus.length
                  ? 10
                  : 5,
    skills: Math.min(
      25,
      (modeling ? 8 : 0) +
        (close ? 5 : 0) +
        tech * 4 +
        (e.matched && technicalTitle ? 3 : 0),
    ),
    requirements:
      conflict || e.languageGap
        ? 0
        : long
          ? 2
          : e.yearsGap
            ? 4
            : uncertain
              ? 7
              : e.matched
                ? e.explicit
                  ? 15
                  : 12
                : 5,
    experience: specialist
      ? 2
      : close
        ? 15
        : transferable
          ? 12
          : e.matched
            ? 8
            : tech
              ? 4
              : 0,
    finance: finance ? 3 : 0,
    doctorate:
      doctorate && research
        ? 12
        : doctorate
          ? 10
          : research && modeling
            ? 8
            : modeling
              ? 4
              : 0,
    english: has(/english|英语|英語|toeic/i) ? 3 : 0,
    chinese: has(/mandarin|chinese|中文|中国語/i) ? 1 : 0,
    japanese: !e.languageGap && has(/日本語|日语|japanese|jlpt/i) ? 1 : 0,
  };
  const limits = [];
  function limit(max, label) {
    limits.push([max, label]);
  }
  if (mismatch) limit(45, "职位类型不符");
  if (specialist) limit(54, "核心岗位方向与履历不符");
  if (e.degreeGap) limit(74, "指定专业待核实");
  if (e.languageGap) limit(64, "语言门槛高于履历");
  if (long) limit(64, "资历门槛高");
  else if (e.yearsGap || management) limit(74, "实务年限或管理经验待确认");
  if (!transferable && !close) limit(64, "直接项目证据不足");
  else if (e.strict || (e.special && !close)) limit(74, "核心专项经验待核实");
  else if (uncertain || !(close || strongResearch) || !e.explicit)
    limit(
      84,
      uncertain
        ? "存在待核实的技术要求"
        : !e.explicit
          ? "未明确区分必需条件"
          : "主要依靠可迁移经验",
    );
  const raw = Object.keys(weights).reduce(
    (total, k) => total + Math.min(weights[k], points[k]),
    0,
  );
  const [cap, why] = limits.sort((a, b) => a[0] - b[0])[0] || [100, ""];
  const score = Math.min(raw, cap);
  const grade = gradeFor(score);
  return {
    points,
    score,
    grade,
    gradeType: grade === "A" ? (uncertain ? "挑战型" : "匹配型") : "",
    cap,
    raw,
    reason: why
      ? why + "，最高 " + cap + " 分"
      : "依据直接项目经历及岗位要求评分",
  };
}
