const privateRules = import.meta.env.DEV
  ? Object.values(
      import.meta.glob("../private/linkedin-evidence.json", {
        eager: true,
        import: "default",
      }),
    )[0]
  : null;
const local = import.meta.env.EXPERIENCE_DEFAULTS || {};
const clean = (value) =>
  value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ \t]+/g, " ");
const compile = (rules) =>
  (rules || []).map(([pattern, label]) => [new RegExp(pattern, "i"), label]);
const priorityMatches = compile(privateRules?.priorityMatches);
const priorityGaps = compile(privateRules?.priorityGaps);
const specificRules = (privateRules?.specific || []).map(
  ([pattern, fit, gap]) => [new RegExp(pattern, "i"), fit, gap],
);
const matching = compile(privateRules?.matches);
const pending = compile(privateRules?.gaps);
const agentMatches = compile(local.resume_rules?.matches);
const agentGaps = compile(local.resume_rules?.gaps);
function evidence(rules, parts) {
  for (const part of parts) {
    const found = rules.find(([re]) => re.test(part));
    if (found) return found[1];
  }
}
export function explainJob(job, { years, mismatch, senior, skills, group }) {
  if (!job.linkedin_jd?.trim())
    return { fit: "缺少 JD，无法判断匹配度", gap: "补齐职位描述后再核对要求" };
  const role = clean(job.role);
  const jd = clean(job.linkedin_jd);
  const sections = jd.split(
    /(?:your skills and experience|minimum qualifications|basic qualifications|required qualifications|requirements|what you bring|必須条件|必須要件|応募資格|任职要求|任职资格|岗位要求|职位要求|资格要求)/i,
  );
  const required = (
    sections.length > 1 ? sections.slice(1).join(" ") : jd
  ).split(
    /preferred qualifications|nice to have|歓迎|优先条件|加分项|尚可/i,
  )[0];
  const tasks = sections[0]
    .split(
      /(?:仕事内容|業務内容|岗位职责|工作职责|responsibilities|what you.ll do)/i,
    )
    .at(-1);
  const jobText = [role, required, tasks];
  const special = specificRules.find(([pattern]) => pattern.test(role));
  const combined = jobText.join(" ");
  const core = evidence(priorityMatches, [combined]);
  const specialty = evidence(priorityGaps, [combined]);
  const match =
    special?.[1] ||
    core ||
    evidence(matching, jobText) ||
    evidence(agentMatches, [role, required]);
  const fit =
    match ||
    (skills.length
      ? "JD 提到 " + skills.slice(0, 2).join("、")
      : group.length
        ? "职位名称符合搜索方向 " + group[0]
        : "现有履历中未找到直接对应的项目");
  const gaps = [];
  if (mismatch) gaps.push("实习或兼职，与全职偏好不符");
  const jlpt = required.match(
    /(?:jlpt|日本語能力試験|日语)\s*n([1-5])(?!\d)|\bn([1-5])\s*(?:以上|必須|required)/i,
  );
  if (jlpt && Number(jlpt[1] || jlpt[2]) < privateRules?.jlpt)
    gaps.push(
      "日语要求 N" + (jlpt[1] || jlpt[2]) + "，履历为 N" + privateRules.jlpt,
    );
  const toeic = required.match(/toeic\D{0,10}(\d{3})/i);
  if (toeic && Number(toeic[1]) > privateRules?.toeic)
    gaps.push("TOEIC 要求 " + toeic[1] + "，履历为 " + privateRules.toeic);
  const languageGap = gaps.length > Number(mismatch);
  const business =
    /(?:industry|professional|commercial|full.time|实务|工作经验|工作经历|実務|業務経験|社会人)/i.test(
      required,
    );
  const months = Math.round(local.full_time_fintech_years * 12);
  if (
    years &&
    (years.minimum >= 5 || (business && months < years.minimum * 12))
  ) {
    gaps.push(
      "JD 提到 " +
        years.label +
        (business && months
          ? "，已记录金融科技全职 " + months + " 个月"
          : "，需确认是否计入科研经历"),
    );
  }
  const yearsGap = gaps.length > Number(mismatch) + Number(languageGap);
  const degreeGap =
    !!privateRules &&
    /计算机(?:科学)?相关专业|计算机类专业|情報工学(?:専攻|系学科)|degree in computer science(?! or|,| and)/i.test(
      required,
    );
  if (degreeGap) gaps.push("指定计算机相关专业，需确认现有学位是否符合");
  const specific =
    specialty ||
    special?.[2] ||
    evidence(pending, jobText) ||
    evidence(agentGaps, [role, required]);
  if (
    privateRules &&
    /python (?:and|&) java|java (?:and|&) python/i.test(required)
  )
    gaps.push("同时要求 Python 和 Java，Java 工程交付经验未确认");
  if (specific) gaps.push(specific);
  if (specialty && special && !gaps.includes(special[2])) gaps.push(special[2]);
  if (senior) gaps.push("需确认带队及技术决策职责");
  if (!gaps.length && years)
    gaps.push("核对 " + years.label + " 的经验口径及科研经历是否适用");
  if (!gaps.length) {
    const clue = required.match(
      /\b(?:tensorflow|scala|java|golang|kubernetes|docker|linux|hadoop|sas|matlab|tableau|power bi|rust|snowflake|databricks|arcgis|qgis|opencv|ros2|verilog|salesforce|sap|bigquery)\b/i,
    );
    if (clue) gaps.push("履历中未核实 " + clue[0] + " 的项目经验");
  }
  const hasGap = gaps.length > 0;
  if (!gaps.length)
    gaps.push(
      match
        ? "未识别出明确差距，需对照原文确认硬性条件"
        : "尚无足够项目证据判断是否胜任",
    );
  return {
    fit,
    gap: gaps.slice(0, 2).join("；"),
    evidence: {
      required,
      tasks,
      degreeGap,
      languageGap,
      yearsGap,
      business,
      hasGap,
      matched: !!match,
      core: !!core,
      special: !!special,
      specific: !!specific,
      strict: !!specialty,
      explicit: sections.length > 1,
    },
  };
}
