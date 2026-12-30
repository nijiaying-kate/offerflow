// Prefer duties over employer identity. Weights apply to material selection only.
const tracks = {
  general: [
    /数据分析|经营分析|产品|运营|数字化|数据科学|データ分析|データサイエンティスト|data scientist|analyst|product/i,
    /SQL|Excel|BI\b|需求分析|指标|可视化|データ分析|dashboard/i,
    /支付|医药|医疗|产品|运营|決済|payment/i,
    /医药|零售|互联网|小売|healthcare/i,
    /经济学|管理学|工业工程/,
  ],
  finance: [
    /金融|风控|风险管理|信用风险|固收|投资|资金管理|リスク|クオンツ|finance|financial|credit risk/i,
    /财务建模|计量|风险预警|利率|格付|ストレステスト|risk model/i,
    /金融|风险|信用|预测违约|金融工学|credit risk|fintech/i,
    /银行|金融|信托|证券|保险|銀行|証券|bank|insurance/i,
    /经济学|金融学|経済学|economics/i,
  ],
  energy: [
    /功率预测|负荷预测|发电量|需求预测|需給|需要予測|発電量|load forecast|demand forecast|power forecast/i,
    /时间序列|时序|误差分析|预测模型|時系列|time.series|forecasting/i,
    /功率预测|负荷预测|需求预测|能源预测|需要予測|demand forecast|load forecast/i,
    /能源|电投|电力|発電|電力|energy|power/i,
    /电力技术|电气工程/,
  ],
  research: [
    /人工智能|机器学习|大模型|算法|研究开发|智能体|研究员|AI工程师|機械学習|リサーチ|研究開発|AIエンジニア|machine learning|research scientist/i,
    /神经网络|自然语言|机器学习|大模型|可解释|微调|機械学習|深層学習|machine learning|NLP|LLM/i,
    /人工智能|机器学习|可解释|智能问答|機械学習|machine learning|explainable/i,
    /研究院|大学|研究所|laboratory/i,
    /博士|论文|学術|論文|Ph\.?D/i,
  ],
};
export function trackFor(j, jd, evidence) {
  const clean = jd.split(
    /(?:金融版|科研版|通用版|能源版|简历建议|筛选备注)/,
  )[0];
  const duties = clean.split(/任职要求|资格要求|必須要件|qualifications/i)[0];
  return Object.entries(tracks)
    .map(([key, [role, skill, project, sector, degree]]) => {
      const parts = [
        role.test(j.role) ? 40 : role.test(duties) ? 22 : 0,
        skill.test(clean) ? 25 : 0,
        project.test(j.role + " " + clean) &&
        (evidence === undefined || project.test(evidence))
          ? 20
          : 0,
        sector.test(j.company) ? 10 : 0,
        degree.test(clean) ? 5 : 0,
      ];
      return { key, parts, total: parts.reduce((a, b) => a + b, 0) };
    })
    .sort((a, b) => b.total - a.total)[0];
}
export function priority(j, jd, rating, hits, blocked, evidence) {
  const track = trackFor(j, jd, evidence);
  const location =
    /上海|杭州|成都|东京|東京|大阪|名古屋|京都|Shanghai|Hangzhou|Chengdu|Tokyo|Osaka|Nagoya|Kyoto/i.test(
      j.location,
    );
  const agency = /doda|Michael Page|Randstad|猎头|紹介案件|recruitment/i.test(
    j.company,
  );
  const score = Math.min(
    100,
    Math.max(
      0,
      Math.round(
        track.total * 0.55 +
          (rating.score || 0) * 0.3 +
          Math.min(15, hits.length * 5) +
          (location ? 4 : 0) -
          (agency ? 3 : 0),
      ),
    ),
  );
  const grade = blocked
    ? "D"
    : !jd.trim()
      ? "待补 JD"
      : score >= 80 && hits.length >= 2 && !jd.startsWith("公开摘要")
        ? "S"
        : score >= 60
          ? "A"
          : score >= 35
            ? "B"
            : "C";
  return {
    track,
    grade,
    score: blocked ? -1 : !jd.trim() ? 0 : score,
    agency,
    location,
  };
}
export function checkConditions(j, jd, market, flags, blocks, floor) {
  if (market === "CN") {
    if (/必须服从(?:岗位)?调剂|明确要求服从调剂/.test(jd))
      blocks.push("强制服从调剂");
    if (
      /高校|大学|研究院所|事业单位|博士后/.test(j.company + " " + j.role) ||
      j.guopin?.owner === "事业单位"
    ) {
      if (/不纳入(?:事业)?编制|无事业编制|编外聘用|不提供编制/.test(jd))
        blocks.push("明确无正式编制");
      else if (!/纳入事业编制|正式编制内/.test(jd)) flags.push("核实正式编制");
    }
    if (!j.guopin && j.source !== "国聘网") {
      if (/采用劳务派遣|与第三方签订劳动合同|岗位外包/.test(jd))
        blocks.push("非直接用工");
      flags.push("核实国资控股及直接签约");
    }
  } else if (market === "JP") {
    const t = jd.normalize("NFKC").replace(/,/g, "");
    const range = t.match(
      /年収\s*[:：]?\s*(?:約)?\d+\s*(?:万円?)?\s*[-~〜–]\s*(\d+)\s*万円/,
    );
    const top =
      range?.[1] || t.match(/年収\s*(?:上限|最大)\s*(\d+)\s*万円/)?.[1];
    if (floor && top && Number(top) * 10000 < floor)
      blocks.push("年薪上限低于已确认底线");
    else if (
      floor &&
      (!top || Number(range?.[0].match(/\d+/)?.[0] || 0) * 10000 < floor)
    )
      flags.push("核实年薪能否达到下限");
    if (
      /(?:JLPT|日本語能力試験)\s*N[12]\s*(?:の)?(?:資格|合格|取得|証明書)(?:が|は)?必須/i.test(
        t,
      )
    )
      blocks.push("明确要求 N1 或 N2 证书");
  }
}
