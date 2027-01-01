import { isFact } from "./facts";
import { fields } from "./personalLibrary";
import { languageOf } from "./positioning";
const types = [
  [/志望動機/, "志望動機"],
  [/自己\s*pr/i, "自己PR"],
  [/ガクチカ|学生時代/, "ガクチカ"],
  [/研究内容|研究概要|research summary/i, "研究内容"],
  [/自我介绍|自己紹介|introduce yourself/i, "自我介绍"],
  [/求职动机|申请动机|why (this|our|are you)/i, "申请动机"],
  [/cover letter|求职信/i, "求职信"],
  [/\bes\b|エントリーシート/i, "ES 回答"],
];
export function parseQuestion(prompt) {
  const s = prompt.normalize("NFKC");
  const found = [
    ...s.matchAll(
      /(\d{1,3}(?:,\d{3})+|\d+)\s*(文字|字节|字|バイト|bytes?|chars?(?:acters?)?|words?|単語|词)/gi,
    ),
  ]
    .filter(
      (m) =>
        !/(?:以上|起)/.test(
          s
            .slice(m.index + m[0].length)
            .trim()
            .slice(0, 2),
        ) && !/min(?:imum)?\s*$/i.test(s.slice(0, m.index)),
    )
    .at(-1);
  const unit = found?.[2] || "";
  const limit = Number(found?.[1].replaceAll(",", ""));
  const format = types.find(([re]) => re.test(s))?.[1];
  return {
    prompt,
    language: /文字|バイト|必須|志望動機|自己PR/i.test(s)
      ? "日本語"
      : languageOf(s),
    format: format || "平台申请问答",
    required:
      /必填|必須|required|\*/i.test(s) &&
      !/not required|非必填|非必須/i.test(s),
    limit: Number.isSafeInteger(limit) && limit > 0 ? limit : undefined,
    unit: /byte|バイト|字节/i.test(unit)
      ? "UTF-8"
      : /words?|単語|词/i.test(unit)
        ? "词"
        : "字",
    breaks: /不含换行|改行を除|exclude newlines/i.test(s)
      ? "忽略"
      : /CRLF/i.test(s)
        ? "CRLF"
        : "LF",
  };
}
export function countAnswer(body, { unit, breaks }) {
  const text = body.replace(
    /\r\n?|\n/g,
    breaks === "忽略" ? "" : breaks === "CRLF" ? "\r\n" : "\n",
  );
  return unit === "UTF-8"
    ? new TextEncoder().encode(text).length
    : unit === "词"
      ? text.trim().split(/\s+/).filter(Boolean).length
      : unit === "UTF-16"
        ? text.length
        : Array.from(text).length;
}
export const tooLong = (body, r) => !!r.limit && countAnswer(body, r) > r.limit;
const norm = (s) =>
  s.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
export function parseForm(text) {
  const seen = new Map();
  for (const row of text.split(/\r?\n/)) {
    const prompt = row.trim().replace(/^(?:Q?\d+[.、)）:：]\s*)/i, "");
    if (!prompt) continue;
    const key = norm(prompt);
    if (seen.has(key)) seen.get(key).copies++;
    else seen.set(key, { ...parseQuestion(prompt), copies: 1, body: "" });
  }
  return [...seen.values()];
}
export function checkField(row, rows) {
  if (!row.body.trim()) return row.required ? "必填未完成" : "";
  if (tooLong(row.body, row)) return "超出上限";
  if (
    rows.some((other) => row !== other && norm(row.body) === norm(other.body))
  )
    return "答案重复，请核对";
  return "";
}
export function suggestions(state, row) {
  const lang = { 中文: "zh", 日本語: "ja", English: "en" }[row.language];
  const key = fields.find(
    ([k, , re]) =>
      !["name", "email", "phone", "visa", "salary", "years"].includes(k) &&
      re.test(row.prompt),
  )?.[0];
  return [
    ...(state.answerBank || [])
      .filter(
        (a) =>
          a.language === row.language &&
          ((row.prompt.trim() && norm(row.prompt) === norm(a.prompt)) ||
            (row.format !== "平台申请问答" && a.format === row.format)),
      )
      .map((a) => ({
        id: a.id,
        label: [a.company, a.prompt || a.format].filter(Boolean).join(" · "),
        body: a.body,
      })),
    ...(state.library || [])
      .filter(
        (a) =>
          a.lang === lang &&
          a.verified &&
          a.key === key &&
          (isFact(a) ||
            ["motivation", "summary", "topic", "career"].includes(a.key)),
      )
      .map((a) => ({
        id: "lib-" + a.key,
        label: "已核实 · " + (a.title || key),
        body: a.value,
      })),
  ];
}
export function addAnswer(state, row) {
  const { company = "", prompt = "", body, language, format } = row;
  const list = state.answerBank || [];
  if (!body.trim() || tooLong(body, row)) throw Error("请先核对正文长度");
  if (
    list.some(
      (a) =>
        a.language === language &&
        norm(a.body) === norm(body) &&
        a.format === format &&
        a.company === company,
    )
  )
    throw Error("已有相同答案");
  return {
    ...state,
    answerBank: [
      {
        id: crypto.randomUUID(),
        at: new Date().toISOString(),
        company,
        prompt,
        body,
        language,
        format,
      },
      ...list,
    ],
  };
}
