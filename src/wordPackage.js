// Only change the selected WordprocessingML text runs. Paragraphs, cell spans,
// pictures, page settings and all other package parts stay in the source file.
const xml = (s) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const invalid = () => {
  throw Error("无法将文字放回原文档，请核对输入。");
};
export function validateEdits(changes) {
  if (!changes || typeof changes !== "object" || Array.isArray(changes))
    invalid();
  const pairs = Object.entries(changes);
  if (pairs.length > 1000) invalid();
  for (const [k, v] of pairs) {
    if (
      !/^(0|[1-9]\d{0,4})$/.test(k) ||
      typeof v !== "string" ||
      v.length > 4000 ||
      /[^\n\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u.test(v)
    )
      invalid();
  }
}
const externalLink = (old, value) => {
  const text = value.trim();
  if (/^mailto:/i.test(old) && /^[^\s@]+@[^\s@]+$/.test(text))
    return "mailto:" + text;
  if (/^tel:/i.test(old) && /^\+?[\d ()-]+$/.test(text))
    return "tel:" + text.replace(/[ ()-]/g, "");
  if (
    /^https:\/\//.test(old) &&
    /^(?:https:\/\/)?(?:www\.)?linkedin\.com\/in\/[\w%-]+\/?$/i.test(text)
  )
    return "https://www." + text.replace(/^(?:https:\/\/)?(?:www\.)?/i, "");
  return "";
};
export async function updatePackage(bytes, changes) {
  validateEdits(changes);
  if (!Object.keys(changes).length) return bytes;
  const { default: Zip } = await import("jszip");
  const archive = await Zip.loadAsync(bytes);
  const main = "word/document.xml",
    rels = "word/_rels/document.xml.rels";
  let links = (await archive.file(rels)?.async("string")) || "";
  const doc = await archive.file(main).async("string");
  let index = 0,
    touched = 0;
  const runPattern = /<w:t(?=[\s>])[^>]*>[^<]*<\/w:t>/g;
  function replaceRun(run) {
    const id = index++;
    if (!Object.hasOwn(changes, id)) return run;
    touched++;
    return changes[id]
      .split("\n")
      .map((s) => '<w:t xml:space="preserve">' + xml(s) + "</w:t>")
      .join("<w:br/>");
  }
  let result = doc.replace(
    /<w:hyperlink\b[^>]*>[\s\S]*?<\/w:hyperlink>|<w:t(?=[\s>])[^>]*>[^<]*<\/w:t>/g,
    (group) => {
      if (!group.startsWith("<w:hyperlink")) return replaceRun(group);
      const first = index,
        count = touched;
      const revised = group.replace(runPattern, replaceRun);
      if (count === touched) return group;
      const rid = group.match(/\br:id="([^"]+)"/)?.[1];
      let active = false;
      links = links.replace(/<Relationship\b[^>]*\/>/g, (entry) => {
        if (
          !rid ||
          !entry.includes('Id="' + rid + '"') ||
          !entry.includes('/hyperlink"')
        )
          return entry;
        const next = externalLink(
          entry.match(/\bTarget="([^"]*)"/)?.[1] || "",
          changes[first] || "",
        );
        if (!next || first + 1 !== index) return "";
        active = true;
        return entry.replace(
          /Target="[^"]*"/,
          () => 'Target="' + xml(next) + '"',
        );
      });
      return active
        ? revised
        : revised.replace(/^<w:hyperlink[^>]*>|<\/w:hyperlink>$/g, "");
    },
  );

  // Empty cells have no existing text runs. Address those slots by the
  // paragraph index in the unmodified template, independently of run IDs.
  if (Object.keys(changes).some((k) => Number(k) >= 50000)) {
    let i = 0;
    result = result.replace(
      /<w:p(?=[\s>])[^>]*?(?:\/>|>[\s\S]*?<\/w:p>)/g,
      (p) => {
        const id = 50000 + i++;
        if (!Object.hasOwn(changes, id)) return p;
        if (
          !p.endsWith("</w:p>") ||
          /<w:(?:t|r|drawing|object)\b/.test(p) ||
          !p.includes("</w:pPr>")
        )
          invalid();
        const runStyle = p.match(/<w:rPr>[\s\S]*?<\/w:rPr>/)?.[0] || "";
        const value = changes[id];
        if (!value.trim() || value.includes("\n")) invalid();
        touched++;
        const text =
          "<w:r>" +
          runStyle +
          '<w:t xml:space="preserve">' +
          xml(value) +
          "</w:t></w:r>";
        return p.slice(0, -6) + text + "</w:p>";
      },
    );
  }
  if (touched !== Object.keys(changes).length) invalid();
  archive.file(main, result);
  if (links) archive.file(rels, links);
  return archive.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
