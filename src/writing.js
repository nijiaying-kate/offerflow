export const writingPolicy =
  "全部采用进取型包装。聚焦岗位最有价值的成果，突出个人贡献、技术难度、决策和可迁移的商业价值。用主动动词与有依据的量化结果，关键能力优先，避免空洞形容词。研究成果应解释可用于何种业务，不把潜在收益写成已落地业绩。中文突出成果和岗位契合，日文突出課題・工夫・成果与入社後の貢献，英文突出 ownership、impact 和 ATS 关键词。中日英独立选材、排序与表达，无需逐句对应。履历、角色、技能、任职时间及指标必须有依据，不将科研年限改写为全职工作年限。按指定语言和材料类型输出。voice 仅为经确认的措辞偏好，不作为个人事实。";
export const languages = ["跟随岗位", "中文", "日本語", "English"];
export const formats = [
  "求职信",
  "申请动机",
  "志望動機",
  "自己PR",
  "ES 回答",
  "研究内容",
  "自我介绍",
  "ガクチカ",
  "个人陈述",
  "平台申请问答",
];
export function localHighlights(job, matches) {
  const text = job.role + " " + job.journey.jd.slice(0, 500);
  const label = /[ぁ-ヿ]/.test(text)
    ? "応募職種"
    : /[\u4e00-\u9fff]/.test(text)
      ? "应聘方向"
      : "Target role";
  const blocks = matches.map(({ m }) =>
    [
      m.title,
      ...new Set(
        [m.quantified_results, m.resume_phrasing || m.body].filter(Boolean),
      ),
    ].join("\n"),
  );
  return [label + " · " + job.role, ...blocks].join("\n\n");
}

// Flag literal mismatches for human review. Equivalent units can be phrased differently.
export function metricReview(draft, evidence) {
  const values = (text) =>
    new Set(
      (text || "")
        .normalize("NFKC")
        .replace(/(\d)\s+(?=%|倍|万|億|亿)/gu, "$1")
        .match(/\d+(?:\.\d+)?(?:%|倍|万|億|亿)/gu) || [],
    );
  const known = values(evidence);
  return [...values(draft)].filter((value) => !known.has(value)).slice(0, 5);
}
