import { openDocx } from "./resumeImport";
import { applyWordEdits, documentText } from "./wordEdits";
import { updatePackage } from "./wordPackage";
import { locateFields } from "./locateFields";

const unpack = (data) => Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
const to64 = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 16384)
    s += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(s);
};
const wordNS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const local = () =>
  location.protocol === "http:" &&
  ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname);
const request = (body) => {
  if (!local()) throw Error("请在本机 OfferBloom 中编辑。");
  return fetch("/_wordLayout", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-OfferFlow-Layout": "1" },
    redirect: "error",
    credentials: "omit",
    cache: "no-store",
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(40000),
  });
};
const digestOf = async (data) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");

export async function findLayout(record) {
  const bytes = unpack(record.original.data);
  const digest = await digestOf(bytes);
  let writable = false;
  if (local()) {
    const res = await request({ digest, probe: true });
    writable = res.status === 204;
  }
  if (!writable && !record.word_layout) return null;
  const { document } = await openDocx(bytes);
  const nodes = () => Array.from(document.getElementsByTagNameNS(wordNS, "t"));
  function rowIsFixed(node) {
    let row = node.parentElement;
    while (row && row.localName !== "tr") row = row.parentElement;
    return (
      row
        ?.getElementsByTagNameNS(wordNS, "trHeight")[0]
        ?.getAttributeNS(wordNS, "hRule") === "exact"
    );
  }
  const sourceText = documentText(document);
  const japanese = /[ぁ-んァ-ヿ]/.test(sourceText);
  const tableForm = japanese && sourceText.startsWith("履歴書");
  const latin = !japanese && !/[一-龥]/.test(sourceText);
  function typography(node) {
    const run = node.parentElement;
    const style =
      run.parentElement
        .getElementsByTagNameNS(wordNS, "pStyle")[0]
        ?.getAttributeNS(wordNS, "val") || "";
    const bold = run.getElementsByTagNameNS(wordNS, "b")[0];
    const family = latin
      ? '"Times New Roman",serif'
      : tableForm
        ? '"Times New Roman","Hiragino Maru Gothic ProN",sans-serif'
        : japanese
          ? '"YuMincho","Hiragino Mincho ProN",serif'
          : /^(Heading|Title)/.test(style)
            ? '"Times New Roman","PingFang SC",sans-serif'
            : '"Times New Roman","Songti SC",serif';
    return {
      family,
      bold: bold
        ? !["0", "false"].includes(bold.getAttributeNS(wordNS, "val"))
        : /^(Heading1|Title)$/.test(style) &&
          !run.previousElementSibling?.matches("r"),
    };
  }
  const fields = nodes()
    .map((node, id) => ({
      id,
      text: node.textContent,
      fixed: rowIsFixed(node),
      ...typography(node),
    }))
    .filter((f) => f.text.trim());
  let changes = record.word_layout?.changes || {};
  // Older saved text edits must not silently revert when switching editors.
  const migrate =
    !record.word_layout && record.resume_draft !== documentText(document);
  if (migrate) {
    applyWordEdits(document, record.resume_draft, true);
    const edited = nodes();
    changes = Object.fromEntries(
      fields
        .filter((f) => f.text !== edited[f.id].textContent)
        .map((f) => [f.id, edited[f.id].textContent]),
    );
  }
  if (tableForm) addEmptyCells(document, nodes(), fields);
  return { bytes, digest, fields, changes, writable };
}

// Regular three-column date grids in Japanese forms use a fixed row height.
// Derive blank entry positions from the nearest populated year and grid widths.
function addEmptyCells(doc, nodes, fields) {
  const all = (n, tag) => Array.from(n.getElementsByTagNameNS(wordNS, tag));
  const ps = all(doc, "p"),
    value = (el, key) => el?.getAttributeNS(wordNS, key);
  for (const table of all(doc, "tbl")) {
    const widths = all(table, "gridCol").map((c) => Number(value(c, "w")) / 20);
    if (widths.length !== 3 || widths.some((w) => !w)) continue;
    const rows = all(table, "tr");
    const sizes = rows.map((row) => all(row, "trHeight")[0]);
    const h = Number(value(sizes[0], "val")) / 20;
    if (
      !h ||
      sizes.some(
        (s) =>
          value(s, "hRule") !== "exact" || Number(value(s, "val")) / 20 !== h,
      )
    )
      continue;
    let anchor;
    rows.forEach((row, i) => {
      const cells = all(row, "tc");
      if (cells.length !== 3 || all(row, "p").length !== 3) return;
      const year = all(cells[0], "t")[0];
      if (/^\d{4}$/.test(year?.textContent || "")) {
        anchor = { id: nodes.indexOf(year), row: i };
        return;
      }
      if (!anchor || all(cells[0], "t").length || all(cells[1], "t").length)
        return;
      const label = cells[2].textContent.trim();
      if (label && value(all(cells[2], "jc")[0], "val") !== "left") return;
      const p = all(row, "p")[0],
        at = ps.indexOf(p);
      const next = nodes.find(
        (n) => p.compareDocumentPosition(n) & 4 && n.textContent.trim(),
      );
      const place = next
        ? fields.findIndex((f) => f.id === nodes.indexOf(next))
        : fields.length;
      const slots = cells.flatMap((cell, col) => {
        if (all(cell, "t").length || all(cell, "r").length) return [];
        const slot = {
          anchor: anchor.id,
          dy: (i - anchor.row) * h,
          dx: widths.slice(0, col).reduce((a, b) => a + b, 0) - widths[0] / 2,
          width: widths[col],
          label:
            (label || "第 " + (i + 1) + " 行") +
            " · " +
            ["年", "月", "内容"][col],
        };
        return [
          {
            id: 50000 + at + col,
            text: "",
            fixed: true,
            slot,
            family: fields[0].family,
          },
        ];
      });
      fields.splice(place, 0, ...slots);
    });
  }
}

export async function inspectLayout(pdfData, fields) {
  const [pdf, { default: worker }] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdf.GlobalWorkerOptions.workerSrc = worker;
  const task = pdf.getDocument({
    data: unpack(pdfData),
    isEvalSupported: false,
    useSystemFonts: true,
  });
  try {
    const doc = await task.promise;
    if (doc.numPages > 12) throw Error("文档页数超过编辑范围。");
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const { width, height } = page.getViewport({ scale: 1 });
      const { items } = await page.getTextContent();
      pages.push({ page, width, height, items });
    }
    const filled = fields.filter((f) => f.text);
    const mapped = locateFields(filled, pages);
    if (mapped.length !== filled.length)
      throw Error(
        "部分文字超出了可见区域或无法定位。请缩短内容或调整断行后重试。",
      );
    const byId = new Map(mapped.map((f) => [f.id, f]));
    const complete = fields.map((f) => {
      if (f.text) return { ...f, ...byId.get(f.id) };
      const { anchor, dx, dy, width } = f.slot;
      const target = byId.get(anchor),
        r = target.rects[0];
      return {
        ...f,
        page: target.page,
        rects: [
          {
            ...r,
            x: r.x + r.width / 2 + dx + 5,
            y: r.y + dy,
            width: width - 10,
          },
        ],
      };
    });
    for (const [i, page] of pages.entries()) {
      page.fields = complete.filter((f) => f.page === i);
    }
    return { pages, close: () => task.destroy() };
  } catch (e) {
    await task.destroy();
    throw e;
  }
}

export function validateLayout(base, latest) {
  if (base.length !== latest.length)
    throw Error("这次修改改变了页数，请缩短内容后再保存。");
  base.forEach((source, i) => {
    const target = latest[i];
    if (
      Math.abs(source.width - target.width) > 0.1 ||
      Math.abs(source.height - target.height) > 0.1 ||
      target.fields.some((f, k) => f.id !== source.fields[k]?.id) ||
      source.fields.length !== target.fields.length
    )
      throw Error("文字会移到另一页，请调整长度，保留原有分页。");
    if (
      target.fields.some(
        (f, k) => f.fixed && f.rects.length > source.fields[k].rects.length,
      )
    )
      throw Error(
        "这一格的行高固定，换行会遮住文字。请缩短内容或改用半角空格。",
      );
    const rects = target.fields.flatMap((f) => f.rects);
    for (let a = 0; a < rects.length; a++) {
      const u = rects[a];
      for (const v of rects.slice(a + 1)) {
        const overlapX =
          Math.min(u.x + u.width, v.x + v.width) - Math.max(u.x, v.x);
        const overlapY =
          Math.min(u.y + u.height, v.y + v.height) - Math.max(u.y, v.y);
        if (overlapX > 2 && overlapY > Math.min(u.height, v.height) * 0.32)
          throw Error("文字出现重叠，请缩短后重试。");
      }
    }
  });
}

export async function composeLayout(record, source, changes, existing) {
  const edited = Object.keys(changes).length > 0;
  let pdf = existing || record.original_preview;
  if (edited && !existing) {
    const res = await request({
      digest: source.digest,
      source: record.original.data,
      changes,
    });
    if (!res.ok || res.headers.get("content-type") !== "application/pdf")
      throw Error(
        res.status === 429
          ? "本机正在排版，请稍后重试。"
          : "本机排版未完成，未覆盖上次保存的内容。请检查本机排版服务。",
      );
    pdf = to64(new Uint8Array(await res.arrayBuffer()));
  }
  const word = await updatePackage(source.bytes, changes);
  const { document } = await openDocx(word);
  const draft = documentText(document);
  const fields = source.fields.map((f) => ({
    ...f,
    text: changes[f.id] ?? f.text,
  }));
  const view = await inspectLayout(pdf, fields);
  return { word, pdf, changes, draft, view };
}
export const downloadPdfBytes = unpack;
