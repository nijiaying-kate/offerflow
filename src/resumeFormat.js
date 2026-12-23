export function paragraphs(text) {
  const lines = text.replace(/\r/g, "").split("\n");
  const title = lines[0].replace(/\s/g, "");
  const template = title.startsWith("職務経歴書")
    ? "career"
    : title.startsWith("履歴書")
      ? "history"
      : "research";
  let section = "";
  return lines.flatMap((value, i) => {
    const t = value.trim();
    const pair = t.match(/^(.+?) {4,}(.+)$/);
    const date = t.match(/^(\d{4}\s*年\s*\d{1,2}\s*月)\s+(.+)$/);
    const field = t.match(/^(氏名|現住所|生年月日|電話番号|希望職種)\s+(.+)$/);
    let kind = "body",
      parts = [t];
    if (!i) {
      kind = "title";
      if (pair) parts = pair.slice(1);
    } else if (value.includes("@")) kind = "contact";
    else if (
      /^(?:[A-Z][A-Z &/–-]{3,}|基本情報|学歴|職歴|学歴・職歴|語学・資格|研究内容・志望動機|職務要約|研究・開発実績|職務経歴(?:　.*)?|活用できる技術・個人開発|自己PR|志望動機|スキル|資格|研究業績)$/.test(
        t,
      )
    ) {
      section = t;
      kind = "heading";
    } else if (template === "history" && (date || field)) {
      kind = "entry";
      parts = (date || field).slice(1);
      const split = parts[1].match(/^(.+?)\s+(希望職種)\s+(.+)$/);
      if (field && split)
        return [
          { value, kind, parts: [parts[0], split[1]], template },
          { value: null, kind, parts: split.slice(2), template },
        ];
    } else if (template === "history" && t === "以上") kind = "end";
    else if (template === "history" && /^　{2,}/.test(value)) {
      kind = "entry";
      parts = ["", t];
    } else if (pair && /\d{4}|20XX|Present|現在/.test(pair[2])) {
      kind = "role";
      parts = pair.slice(1);
    } else if (/^(Laboratory on |.*研究室（)/.test(t)) kind = "lab";
    else if (
      template === "research" &&
      section === "RESEARCH EXPERIENCE" &&
      t.length > 0 &&
      t.length < 78 &&
      !/[.!?]$/.test(t)
    )
      kind = "topic";
    else if (section === "SELECTED PUBLICATIONS") kind = "publication";
    else if (template === "career" && /^[^｜]{2,16}｜/.test(t)) {
      kind = "project";
      parts = [t.slice(0, t.indexOf("｜") + 1), t.slice(t.indexOf("｜") + 1)];
    } else if (!section || section === "職務要約") kind = "intro";
    return { value, kind, parts, template };
  });
}
export function sections(rows) {
  const parts = [];
  for (const r of rows) {
    if (!parts.length || r.kind === "heading")
      parts.push({ name: parts.length ? r.value : "基本信息", lines: [] });
    if (r.kind !== "heading" && r.value !== null)
      parts.at(-1).lines.push(r.value);
  }
  return parts.filter((p) => p.lines.join("").trim());
}
const escape = (s) =>
  s
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const ink = "152F46",
  accent = "135D62",
  muted = "455F70";
const run = (s, size = 20, bold = false, color = "233A48") =>
  `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Yu Gothic"/>${bold ? "<w:b/>" : ""}<w:color w:val="${color}"/><w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${escape(s)}</w:t></w:r>`;
const tab = "<w:r><w:tab/></w:r>";
function tableRow(parts) {
  const border = ["top", "left", "bottom", "right", "insideH", "insideV"]
    .map((edge) => `<w:${edge} w:val="single" w:sz="5" w:color="BCCDD2"/>`)
    .join("");
  return `<w:tbl><w:tblPr><w:tblW w:w="10226" w:type="dxa"/><w:tblBorders>${border}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="1840"/><w:gridCol w:w="8386"/></w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr>${parts.map((s, i) => `<w:tc><w:tcPr><w:tcW w:w="${i ? 8386 : 1840}" w:type="dxa"/>${i ? "" : '<w:shd w:fill="F6F9FA"/>'}</w:tcPr><w:p><w:pPr><w:snapToGrid w:val="0"/><w:spacing w:before="90" w:after="90" w:line="288" w:lineRule="exact"/>${i ? "" : '<w:jc w:val="center"/>'}</w:pPr>${run(s, 19, !i, i ? ink : muted)}</w:p></w:tc>`).join("")}</w:tr></w:tbl>`;
}
export function wordRow({ kind, parts, template }) {
  if (kind === "entry") return tableRow(parts);
  const [a, b] = parts;
  const ja = template !== "research",
    head = kind === "heading",
    title = kind === "title",
    role = kind === "role",
    topic = kind === "topic";
  const size = title
    ? 42
    : head
      ? 22
      : role
        ? 21
        : kind === "contact"
          ? 17
          : kind === "lab"
            ? 19
            : 20;
  const color =
    head || kind === "lab"
      ? accent
      : title || role || topic
        ? ink
        : kind === "contact"
          ? muted
          : "233A48";
  let content = run(a, size, title || role || head || topic, color);
  if (b !== undefined)
    content =
      kind === "project"
        ? run(a, 20, true, accent) + run(b)
        : content + tab + run(b, 18, true, title ? accent : muted);
  if (kind === "publication") content = run("•  ", 20, true, accent) + content;
  const border =
    title || head
      ? `<w:pBdr><w:${head && ja ? "left" : "bottom"} w:val="single" w:sz="${title ? 14 : ja ? 20 : 6}" w:space="3" w:color="${title ? ink : ja ? accent : "A7C3C7"}"/></w:pBdr>`
      : "";
  const before = head ? 150 : role || topic ? 55 : 0;
  const after = title ? 150 : head ? 95 : topic ? 22 : 65;
  const height = title ? 550 : head ? 305 : ja ? 314 : 275;
  return `<w:p><w:pPr>${head || role || title || topic ? "<w:keepNext/>" : ""}${border}${head && ja ? '<w:shd w:fill="EDF4F4"/>' : ""}<w:tabs><w:tab w:val="right" w:pos="10210"/></w:tabs><w:snapToGrid w:val="0"/><w:spacing w:before="${before}" w:after="${after}" w:line="${height}" w:lineRule="exact"/>${kind === "end" ? '<w:jc w:val="right"/>' : ""}</w:pPr>${content}</w:p>`;
}

export async function word(name, rows) {
  const { default: Zip } = await import("jszip");
  const zip = new Zip();
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  zip.file(
    "[Content_Types].xml",
    xml +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "_rels/.rels",
    xml +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  const body = rows.map(wordRow).join("");
  zip.file(
    "word/document.xml",
    xml +
      `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="760" w:bottom="760" w:left="840" w:right="840" w:header="320" w:footer="320" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    await zip.generateAsync({
      type: "blob",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }),
  );
  a.download = name + ".docx";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
