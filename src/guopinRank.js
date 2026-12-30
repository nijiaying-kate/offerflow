export const levels = [
  "央企总部或直属研究院",
  "国有大行或政策性银行",
  "央企核心子公司",
  "地方国企",
  "国有控股企业",
  "三级及以下子公司",
];
export const options = {
  owner: ["签约主体性质", ...levels, "非国企", "事业单位"],
  contract: [
    "用工形式",
    "长期直签",
    "固定期限直签",
    "项目制直签",
    "派遣、外包或第三方",
  ],
  eligible: ["专业、毕业时间与应届资格", "符合", "不符合"],
  business: ["主营业务与经营保障", "核心业务有保障", "一般", "经营风险高"],
  hours: ["工作强度", "规律", "偶尔加班", "频繁加班或倒班"],
  growth: ["发展空间", "明确晋升或技术通道", "一般", "有限"],
  pay: ["待遇", "达到预期", "接近预期", "低于预期"],
};
const skills = [
  [
    /时序|时间序列|功率预测|负荷预测|需求预测/,
    "时序预测",
    "突出滚动验证、基线对比和预测工具交付",
  ],
  [
    /风险预警|风控|风险预测|信用风险|风险建模|风险管理/,
    "风险分析",
    "展示企业财务指标、类别不平衡处理与风险归因",
  ],
  [
    /机器学习|深度学习|算法|人工智能|模型训练|PyTorch/i,
    "机器学习",
    "列出模型对比、误差分析和独立承担的工作",
  ],
  [
    /数据分析|数据治理|数据科学|SQL|Hive|数据开发/i,
    "数据分析",
    "写清业务指标、数据质量检查和决策用途",
  ],
  [/金融科技|信贷|支付|贷后/, "金融科技", "突出机构对接、支付测试与异常监控"],
  [
    /大模型|LLM|可解释|SHAP/i,
    "模型解释与报告",
    "说明如何核对模型证据和报告内容",
  ],
];
export const active = (j) =>
  ["to_review", "to_apply", "registering", "resume_in_progress"].includes(
    j.status,
  );
// For a curated note, only the employer's job summary describes requirements.
// Questions, applicant preferences and draft answers are not posting evidence.
function workArrangements(job) {
  const notes = job.notes || "";
  const summary = notes.match(/^【岗位要点】([^\n]+)/m)?.[1];
  const description =
    summary || notes.split(/【(?:申请|拟向招聘方|本人意向|单位比较)/)[0];
  const clauses = [job.role, description].join("\n").split(/[。！？；\n]/);
  const mentionsWork =
    /出差|驻场|驻点|驻厂|轮岗|轮换岗位|现场支援|现场实施|现场支持|深入一线|管培生/;
  let review = false;
  for (const clause of clauses) {
    if (!mentionsWork.test(clause)) continue;
    if (
      /是否|有无|待核|尚未|若需|如果|暂缓|不接受|不考虑|不投|不承诺|可选|自愿|非强制|视情况/.test(
        clause,
      )
    ) {
      review = true;
      continue;
    }
    const work = clause.replace(
      /(?:无需|无须|不用|不需要|不涉及|不要求|不安排|没有|无)(?:接受|参加|安排|进行)?(?:频繁|长期|强制|异地|定期|技术)?(?:出差|驻场|驻点|驻厂|轮岗)(?:[、或及和](?:出差|驻场|驻点|驻厂|轮岗))*/g,
      "",
    );
    if (
      /(?:频繁|长期|经常|高频|常年|异地|跨省|全国各地|项目制)(?:性|到外地|异地)?出差/.test(
        work,
      ) ||
      /(?:必须|要求|须|需|强制|入职后|实行|接受|服从|进行|参加|长期|定期|全员)(?:要|能|在)?(?:接受|参加|服从|适应|进行|安排)?(?:到|在)?(?:客户|客户现场|项目现场|项目|异地|外地|跨部门|基层|技术|多岗位)?(?:驻场|驻点|驻厂|轮岗|轮换岗位)/.test(
        work,
      ) ||
      /^(?:驻场|驻点|驻厂|轮岗制)|(?:驻场|驻点|驻厂|轮岗)(?:工作|办公|一年|半年|[0-9一二三四五六]+个月)/.test(
        work,
      )
    )
      return "exclude";
    if (mentionsWork.test(work)) review = true;
  }
  return review ? "check" : "";
}

export function rank(j, day) {
  const r = j.guopin || {},
    text = j.role + " " + (j.notes || "");
  const matched = skills.filter(([re]) => re.test(text));
  const exclude = [],
    check = [];
  const work = workArrangements(j);
  if (work === "exclude") exclude.push("明确要求特殊出差、驻场或轮岗");
  if (work === "check" && !r.checked) check.push("核对出差、驻场及轮岗安排");
  if (j.deadline && j.deadline < day) exclude.push("报名已截止");
  if (
    r.owner === "非国企" ||
    /单位性质[：:]\s*(民营|外资|私营|民企)/.test(text)
  )
    exclude.push("非国资用人单位");
  if (
    r.contract === "派遣、外包或第三方" ||
    /劳务派遣制|采用劳务派遣|岗位外包|外包岗|第三方签约|与第三方签订|用工形式[：:]\s*(派遣|外包)/.test(
      text.replace(/(?:非|不采用|不属于)劳务派遣制?/g, ""),
    )
  )
    exclude.push("非直接用工");
  if (r.eligible === "不符合") exclude.push("不满足招聘条件");
  if (!levels.includes(r.owner))
    check.push(r.owner === "事业单位" ? "事业单位单列" : "核实国资控股及层级");
  if (!r.signer?.trim() || !r.proof?.trim())
    check.push("补充签约单位及核实依据");
  if (!options.contract.slice(1, 3).includes(r.contract))
    check.push("核实长期用工和续签");
  if (r.eligible !== "符合") check.push("核对专业、毕业时间及既往工作经历限制");
  if (!j.deadline) check.push("确认截止日期");
  if (!matched.length) check.push("缺少履历匹配依据");
  if (r.business === "经营风险高" || r.owner === levels[5])
    check.push("复核经营风险或下属层级");
  if (/派遣|外包|第三方合同|民企|外资企业|民营企业/.test(text) && !r.checked)
    check.push("复核用工或企业性质关键词");
  const points = (key, values) => values[options[key].indexOf(r[key]) - 1] || 0;
  const parts = {
    稳定与用工: points("contract", [35, 25, 5]),
    层级与经营:
      points("owner", [12, 12, 11, 9, 7, 3]) + points("business", [8, 4, 0]),
    履历匹配: Math.min(
      20,
      matched.length * 8 + Number(matched.some(([re]) => re.test(j.role))) * 4,
    ),
    工作强度: points("hours", [10, 5, 0]),
    发展: points("growth", [10, 5, 0]),
    待遇: points("pay", [5, 2, 0]),
  };
  const score = Object.values(parts).reduce((a, b) => a + b, 0);
  const bucket = exclude.length
    ? "已排除"
    : r.owner === "事业单位"
      ? "事业单位"
      : check.length
        ? "待核实"
        : "推荐";
  return {
    bucket,
    score,
    parts,
    grade:
      bucket === "推荐"
        ? score >= 85
          ? "S"
          : score >= 70
            ? "A"
            : "B"
        : bucket,
    reason: (exclude.length ? exclude : check).join(" · "),
    match: matched.map((x) => x[1]).join("、"),
    tip: matched[0]?.[2],
    missing: Object.keys(options)
      .filter((k) => !r[k])
      .map((k) => options[k][0])
      .join("、"),
  };
}

export function screeningNote(notes = "") {
  const [heading, match, risk] = notes.split(/\r?\n/, 3);
  const label = /^核实优先级 ([SAB])｜(.{1,30}版)$/.exec(heading);
  if (!label) return { order: 3, heading: "" };
  return { order: "SAB".indexOf(label[1]), heading, match, risk };
}

// The local review note is the only source of the label and the user's order.
// Never infer intent from a high score, a deadline, or a company name.
export function priorityLabel(job) {
  const marker = /^【必投\s*·\s*([^【】\r\n]{1,50}?)\s+([1-9]\d*)\/[1-9]\d*】/m;
  const match = marker.exec(job.notes || "");
  if (!match || job.is_archived || job.status === "abandoned") return null;
  return { name: match[1].trim(), order: job.guopin?.decision?.priorityOrder ?? Number(match[2]) };
}

export function priorityCompanies(jobs) {
  const companies = new Map();
  for (const job of jobs) {
    if (job.source !== "国聘网") continue;
    const tag = priorityLabel(job);
    if (!tag) continue;
    if (!companies.has(job.company))
      companies.set(job.company, { name: tag.name, jobs: [] });
    companies.get(job.company).jobs.push(job);
  }
  for (const item of companies.values()) {
    item.jobs.sort((a, b) => priorityLabel(a).order - priorityLabel(b).order);
  }
  return companies;
}

export function priorityDeadline(job, exact = false) {
  if (!job.deadline) return "待查";
  const stamp =
    /^【报名截止】(\d{4}-\d\d-\d\d) ([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?（北京时间）/m.exec(
      job.notes || "",
    );
  return stamp?.[1] === job.deadline
    ? job.deadline + " " + stamp[2] + ":" + stamp[3] + (exact && stamp[4] ? stamp[4] : "")
    : job.deadline;
}
