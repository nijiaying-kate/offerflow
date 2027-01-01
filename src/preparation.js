import { jobPacket, postingOf } from "./jobPacket";
import { needsReview } from "./facts";
import { norm } from "./linkedinJobs";
import { needsReceipt } from "./lifecycle";
export function offerBudget(t, rate) {
  const annual = t.salary * 12 + t.bonus;
  const monthly = annual / 12 - t.deductions - t.rent - t.expenses;
  return {
    annual,
    monthly,
    cny:
      t.currency === "CNY" ? monthly : rate > 0 ? (monthly * rate) / 100 : null,
  };
}
const langOf = (text) =>
  /[ぁ-んァ-ヿ]/.test(text)
    ? "ja"
    : /[\u4e00-\u9fff]{4}/.test(text)
      ? "zh"
      : /[a-z]{3,}\s+[a-z]{3,}/i.test(text)
        ? "en"
        : "";
const differs = (a, b) => a && b && norm(a) !== norm(b);
export function preflight(
  j,
  r,
  lang,
  jobs,
  library,
  submission = j.direct_draft ?? j.submission,
) {
  const warnings = [];
  const files = submission?.files || [];
  const names = files.map((f) => f.name);
  const answers = [submission?.answers, submission?.motivation]
    .filter(Boolean)
    .join("\n");
  if (needsReceipt(j)) warnings.push("已有待核对回执，请先核对是否已提交。");
  if (!j.company || !j.role || j.company === "待补充")
    warnings.push("请补齐公司和岗位名称。");
  if (r) {
    if (differs(r.target_company, j.company))
      warnings.push(
        "简历目标公司为 " + r.target_company + "，与当前公司不同。",
      );
    if (differs(r.target_role, j.role) || (r.job_id && r.job_id !== j.id))
      warnings.push(
        "简历关联岗位与当前岗位不同，请核对 " +
          (r.target_role || r.name) +
          "。",
      );
    if (
      r.is_template ||
      (!r.resume_draft.trim() && !r.original && !r.pdf_snapshot)
    )
      warnings.push("当前简历是模板或没有可用正文及附件。");
    if (needsReview(r, library))
      warnings.push("简历引用的个人事实有变化，请复核。");
    const likely = langOf(r.resume_draft);
    if (likely !== lang)
      warnings.push(
        likely
          ? "简历正文语言可能与要求不一致。"
          : "无法判断简历正文语言，请人工检查。",
      );
    if (!r.target_company && !r.target_role)
      warnings.push("通用简历未标注公司和岗位，请核对抬头。");
  } else if (!submission?.no_file)
    warnings.push("未指定可核对的简历，请确认平台简历或上传版本。");
  if (answers && langOf(answers) && langOf(answers) !== lang)
    warnings.push("申请回答语言可能与要求不一致。");
  if (!files.length && !submission?.no_file && !r?.original && !r?.pdf_snapshot)
    warnings.push("没有可核对的附件，请检查是否需要上传文件。");
  if (new Set(names.map(norm)).size < names.length)
    warnings.push("附件存在重复文件名。");
  if (files.some((f) => !f.data || !/[.](pdf|docx?)$/i.test(f.name)))
    warnings.push("附件缺少文件内容或格式需要复核。");
  const all = norm(
    [r?.name, r?.original?.name, r?.resume_draft, answers, ...names].join("\n"),
  );
  if (
    /\[.*?(company|role|公司|岗位).*?\]|xxx公司|株式会社〇〇|待填写/i.test(all)
  )
    warnings.push("材料中可能有未替换的占位文字。");
  const others = new Set();
  const company = norm(j.company);
  for (const x of jobs) {
    const name = norm(x.company);
    if (name.length < 3 || company.includes(name) || !all.includes(name))
      continue;
    others.add(x.company);
    if (others.size >= 3) break;
  }
  if (others.size)
    warnings.push(
      "材料中出现其他公司名，请区分任职经历和申请抬头 · " +
        [...others].join("、"),
    );
  return warnings;
}
export function questionBank(notes, key = "questions") {
  const index = new Map();
  for (const note of notes) {
    const seen = new Set();
    for (const line of (note[key] || "").split(/[\n？?]+/)) {
      const text = line
        .trim()
        .replace(/^(?:[-•*]|\d+[.、)：:)])\s*/, "")
        .trim();
      const id = norm(text).replace(/[。.!！]+$/, "");
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const entry = index.get(id) || { id, text, count: 0, rounds: [] };
      entry.count++;
      entry.rounds.push(note);
      index.set(id, entry);
    }
  }
  return [...index.values()].sort((a, b) => b.count - a.count);
}
const clip = (s, n = 145) => s?.replace(/\s+/g, " ").trim().slice(0, n);
export function practice(state, j) {
  const packet = jobPacket(state, j);
  const jd = postingOf(j);
  const sentences = jd.split(/[\n。；]+/).filter((s) => s.trim());
  const need =
    sentences.find((s) =>
      /负责|要求|業務|必須|responsib|require|develop|build/i.test(s),
    ) || sentences[0];
  const resume = packet.snapshots[0]?.resume_draft;
  const proof =
    resume
      ?.split("\n")
      .find((s) => /\d+%|提升|改善|achieved|reduced|開発/i.test(s)) ||
    resume?.split("\n").find((s) => s.trim().length > 20);
  const prior = packet.rounds.find((n) => n.improve || n.feedback);
  const prompts = [
    `为什么选择 ${j.company} 的 ${j.role}？请用一个具体项目说明你的优势。`,
  ];
  if (need)
    prompts.push(
      `岗位提到「${clip(need)}」。你会怎样拆解这项工作，如何衡量结果？`,
    );
  if (proof)
    prompts.push(
      `你提交的简历写到「${clip(proof)}」。具体由你完成了哪部分？基线和验证方法是什么？`,
    );
  if (prior)
    prompts.push(
      `上轮复盘提到「${clip([prior.feedback, prior.improve].filter(Boolean).join(" · "))}」。请用新证据重新作答。`,
    );
  const frequent = questionBank(packet.rounds)[0];
  if (frequent) prompts.push("历史追问 · " + clip(frequent.text) + "？");
  return prompts;
}
