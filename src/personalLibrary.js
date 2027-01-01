import { isGPFact } from "./guopinLibrary";
// Patterns classify explicit headings only. Never calculate experience from dates.
export const fields = [
  ["name", "姓名", /^(?:姓名|名字|氏名|お名前|full name|name)$/i],
  ["email", "邮箱", /^(?:邮箱|电子邮箱|メール|e-?mail)$/i],
  [
    "phone",
    "联系电话",
    /^(?:手机|联系电话|电话|電話番号|携帯電話|tel|mobile|phone)$/i,
  ],
  ["education", "教育经历", /教育背景|教育经历|学历|学歴|education/i],
  [
    "work",
    "工作经历",
    /工作经历|工作经验|職歴|職務経歴|(?:work|professional) experience/i,
  ],
  ["intern", "实习经历", /实习|インターン|internships?/i],
  ["research", "研究经历", /科研|研究经历|研究経歴|research experience/i],
  ["projects", "项目经历", /项目经历|项目经验|プロジェクト|projects?/i],
  ["papers", "论文与成果", /论文|发表成果|論文|業績|publications?/i],
  ["skills", "技术技能", /技能|技术栈|スキル|skills?/i],
  ["languages", "语言能力", /语言能力|外语|語学|languages?/i],
  ["certs", "资格证书", /资格证书|資格|certifications?/i],
  ["intent", "求职意向", /求职意向|希望職種|career objective/i],
  [
    "summary",
    "自我评价",
    /自我评价|自我介绍|自己PR|自己紹介|summary|about me/i,
    "answer",
  ],
  [
    "motivation",
    "求职动机 · Why this position?",
    /求职动机|申请动机|志望動機|why (?:this|are you interested)/i,
    "check",
  ],
  ["topic", "研究内容", /研究内容|研究概要|research summary/i, "answer"],
  [
    "results",
    "项目成果",
    /项目成果|项目业绩|成果実績|project results/i,
    "answer",
  ],
  ["career", "职业规划", /职业规划|キャリアプラン|career goals/i, "answer"],
  [
    "years",
    "相关工作年限 · Years of experience",
    /工作年限|经验年数|経験年数|years of experience/i,
    "check",
  ],
  [
    "salary",
    "期望薪资 · Expected salary",
    /期望薪资|期望薪酬|希望年収|expected salary/i,
    "check",
  ],
  [
    "visa",
    "签证担保 · Visa sponsorship",
    /签证担保|ビザサポート|visa sponsorship/i,
    "check",
  ],
  [
    "permit",
    "工作许可 · Work authorization",
    /工作许可|在留資格|就労資格|work authorization/i,
    "check",
  ],
  [
    "start",
    "可入职时间 · Available starting date",
    /入职时间|到岗时间|入社可能日|available starting date|start date/i,
    "check",
  ],
];
// Additional records are displayed only when present in the local library.
export const extraFields = [
  ...Object.entries({
    nameParts: "姓名分栏与常用名",
    experience: "经验统计",
    availability: "到岗条件",
    honors: "荣誉与集体表彰",
    other: "交流、教学与志愿经历",
    conditions: "用工与调剂条件",
    payRules: "薪资筛选条件",
    privateJP: "日本在留记录",
    privateCN: "中国网申历史",
    privateExam: "非公开考试记录",
  }).map(([k, t]) => [k, t]),
  ...Object.entries({
    strengths: "个人优势",
    differentiator: "核心竞争力",
    research_contribution: "研究创新点",
    why_phd: "读博原因",
    leaving: "离职原因",
    why_japan: "为什么选择日本工作",
    why_china: "为什么考虑回国就业",
    why_ai: "为什么选择 AI 岗位",
    why_fintech: "为什么选择金融科技",
    why_soe: "为什么选择国央企",
    visaStatus: "当前在留资格",
    languageDraft: "语言水平表述",
    case0: "案例 · 金融产品运营",
    case1: "案例 · 支付产品",
    case2: "案例 · 医疗 AI",
    case3: "案例 · 能源预测",
    case4: "案例 · 问答与个人开发",
  }).map(([k, t]) => [k, t, k, k === "visaStatus" ? "check" : "answer"]),
];
const sensitive =
  /身份证|护照|银行账号|密码|パスワード|マイナンバー|passport|password|social security|\b\d{17}[\dX]\b/i;
export function collectSuggestions(items, resumes) {
  const out = new Map();
  function put(k, v, source) {
    v = v.trim();
    if (!v || sensitive.test(v) || v.length > 8000) return;
    if (!out.has(k)) out.set(k, new Map());
    const bucket = out.get(k);
    if (!bucket.has(v)) bucket.set(v, { value: v, source });
  }
  for (const [title, text, material] of [
    ...items.map((m) => [m.title, m.body, true]),
    ...items.flatMap((m) => [
      [m.title + " · 简历表述", m.resume_phrasing, true],
      [m.title + " · 面试表述", m.interview_phrasing, true],
      ["项目成果 · " + m.title, m.quantified_results, true],
    ]),
    ...[...resumes]
      .sort((a, b) => Number(b.is_final_version) - Number(a.is_final_version))
      .map((r) => [r.name, r.resume_draft, false]),
  ]) {
    if (!text) continue;
    const source = (material ? "素材 · " : "简历 · ") + title;
    if (material) {
      const match = fields.find((f) => f[2].test(title.trim()));
      if (match) put(match[0], text, source);
    }
    let section,
      body = [];
    function flush() {
      if (section) put(section, body.join("\n"), source);
      body = [];
      section = null;
    }
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim().replace(/^#{1,6}\s*|\*\*/g, "");
      if (!line) continue;
      if (sensitive.test(line)) {
        flush();
        continue;
      }
      for (const phone of line.match(
        /(?:^|[\s|｜])(?:\+\d{1,3}[- ]?)?(?:1[3-9]\d{9}|0[789]0[- ]?\d{4}[- ]?\d{4})(?=$|[\s|｜])/g,
      ) || [])
        put("phone", phone, source);
      for (const email of line.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi) || [])
        put("email", email, source);
      const [, heading, value] =
        line.match(/^([^:：]{1,42})[:：]\s*(.*)$/) || [];
      const label = (heading || line).trim().replace(/^[【\[]|[】\]]$/g, "");
      const field =
        label.length <= 42 &&
        fields.find((f) => {
          const m = label.match(f[2]);
          return m && m[0].length === label.length;
        });
      if (field) {
        flush();
        if (value) put(field[0], value, source);
        else if (!["name", "email", "phone"].includes(field[0]))
          section = field[0];
      } else if (/^#|^【/.test(raw)) flush();
      else if (section) body.push(line);
    }
    flush();
  }
  return new Map([...out].map(([k, v]) => [k, [...v.values()]]));
}
export function saveLibrary(state, changes, original) {
  const rows = state.library || [];
  const id = (r) => r.lang + ":" + r.key;
  const keys = new Set(changes.map(id));
  for (const row of changes) {
    if (
      rows.find((r) => id(r) === id(row))?.updated !==
      original.find((r) => id(r) === id(row))?.updated
    )
      throw Error("资料已变更，请刷新后重试");
  }
  return {
    ...state,
    library: [
      ...rows.filter((r) => !keys.has(id(r))),
      ...changes
        .filter((r) => r.value.trim())
        .map((r) => ({
          ...r,
          verified:
            (isGPFact(r.key) || /^fact:[a-z]+:[\w-]+$/.test(r.key) || [...fields, ...extraFields].some(
              (f) => f[0] === r.key && f[3] !== "check",
            )) && r.verified,
          updated: new Date().toISOString(),
        })),
    ],
  };
}
