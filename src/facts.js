import { fields } from "./personalLibrary";

export const categories = fields.filter(([key]) =>
  [
    "education",
    "work",
    "intern",
    "research",
    "projects",
    "papers",
    "skills",
    "languages",
    "certs",
    "results",
  ].includes(key),
);
export const languages = { zh: "中文", en: "英文", ja: "日文" };
export const category = (row) =>
  row.key.startsWith("fact:") ? row.key.split(":")[1] : row.key;
export const titleOf = (row) =>
  row.title || categories.find(([k]) => k === category(row))?.[1] || row.key;
export const isFact = (row) => categories.some(([k]) => k === category(row));
export const same = (a, b) => a.key === b.key && a.lang === b.lang;
export function factStatus(link, library) {
  const row = library.find((f) => same(f, link));
  if (!row) return "来源已移除";
  if (!row.verified) return "待核实";
  return row.value === link.value && row.source === link.source
    ? "一致"
    : "已更新";
}
export function usages(fact, resumes, archive = []) {
  return [
    ...resumes.map((r) => ({ r, editable: !r.captured_at })),
    ...archive.map(({ file: r }) => ({ r, editable: false })),
  ].filter(({ r }) => r.fact_links?.some((link) => same(link, fact)));
}
function linkOf({ key, lang, source, updated, title, value }) {
  return { key, lang, source, updated, title, value };
}
export function attachFact(r, row) {
  if (
    !row?.verified ||
    r.captured_at ||
    !isFact(row) ||
    r.fact_links?.some((f) => same(f, row))
  )
    return null;
  const text = r.resume_draft;
  return {
    resume_draft: text.includes(row.value)
      ? text
      : [text, row.value].filter(Boolean).join("\n\n"),
    fact_links: [...(r.fact_links || []), linkOf(row)],
  };
}
export function needsReview(r, library = []) {
  return (
    !r.captured_at &&
    r.fact_links?.some(
      (link) =>
        factStatus(link, library) !== "一致" ||
        !r.resume_draft.includes(link.value),
    )
  );
}
export function refreshFact(r, row, from = row) {
  if (r.captured_at || !row?.verified || !isFact(row) || row.key !== from.key)
    return null;
  if (!same(row, from) && r.fact_links?.some((f) => same(f, row))) return null;
  const old = r.fact_links?.find((f) => same(f, from));
  if (!old) return null;
  const at = r.resume_draft.indexOf(old.value);
  if (at < 0 || at !== r.resume_draft.lastIndexOf(old.value)) return null;
  return {
    resume_draft:
      r.resume_draft.slice(0, at) +
      row.value +
      r.resume_draft.slice(at + old.value.length),
    fact_links: r.fact_links.map((f) => (same(f, old) ? linkOf(row) : f)),
  };
}
