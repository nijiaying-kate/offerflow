const descendants = (root, name) =>
  Array.from(root.getElementsByTagNameNS("*", name));

function* paragraphs(document) {
  for (const p of descendants(document, "p")) {
    const parts = [];
    let raw = "";
    for (const node of descendants(p, "*")) {
      const tag = node.localName;
      const text =
        tag === "t"
          ? node.textContent
          : tag === "tab"
            ? "    "
            : tag === "br" || tag === "cr"
              ? "\n"
              : "";
      if (!text) continue;
      parts.push({ node, text });
      raw += text;
    }
    if (raw.trim()) yield { p, parts, raw, text: raw.trim() };
  }
}

// Match the same nonempty paragraphs and line order as a Word import.
export function documentOutline(document) {
  return Array.from(paragraphs(document), ({ p, text }) => {
    const value = (tag) => descendants(p, tag)[0]?.getAttributeNS(p.namespaceURI, "val");
    const pageBreak = descendants(p, "pageBreakBefore").length > 0 &&
      !["false", "0", "off"].includes(value("pageBreakBefore"));
    return { text, style: value("pStyle"), pageBreak };
  });
}

export function documentText(document) {
  return Array.from(paragraphs(document), (p) => p.text).join("\n");
}

function unsafe() {
  throw Error(
    "无法在保留版式的同时映射这些修改。请保留原有行数和制表符，或下载原件后用 Word 调整。",
  );
}

// Keep the longest unchanged prefix and suffix. A change spanning differently
// formatted runs has no unambiguous target in the plain-text editor.
function planChange(nodes, before, after, pending, includeLinks) {
  if (before === after) return;
  let left = 0,
    right = 0;
  while (left < before.length && before[left] === after[left]) left++;
  while (
    right < Math.min(before.length, after.length) - left &&
    before.at(-1 - right) === after.at(-1 - right)
  )
    right++;
  let pos = 0;
  for (const { node, text } of nodes) {
    const end = pos + text.length;
    if (pos <= left && end >= before.length - right) {
      if (
        node.parentNode.localName !== "r" ||
        (node.parentNode.parentNode.localName !== "p" &&
          !(
            includeLinks && node.parentNode.parentNode.localName === "hyperlink"
          )) ||
        node.namespaceURI !== node.parentNode.namespaceURI
      )
        unsafe();
      if (end === left && end < before.length) unsafe();
      const value = after.slice(pos, after.length - (before.length - end));
      pending.push({ node, value });
      return;
    }
    pos = end;
  }
  unsafe();
}

// Plan every change first so a rejected edit never partially updates the DOM.
export function applyWordEdits(document, draft, includeLinks = false) {
  const lines = draft.replace(/\r\n?/g, "\n").split("\n");
  const pending = [];
  let index = 0;
  for (const { p, parts, raw, text } of paragraphs(document)) {
    const count = text.split("\n").length;
    const next = lines.slice(index, index + count).join("\n");
    index += count;
    if (next === text) continue;
    if (
      !next ||
      next !== next.trim() ||
      /[^\n\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u.test(next) ||
      ["p", "fldChar", "fldSimple", "instrText"].some(
        (k) => descendants(p, k).length,
      )
    )
      unsafe();
    // Restore edge whitespace and tab definitions omitted by the importer.
    const full =
      raw.slice(0, raw.length - raw.trimStart().length) +
      next +
      raw.slice(raw.trimEnd().length);
    const groups = full.split(/(\n| {4})/);
    let start = 0,
      i = 0;
    for (let n = 0; n <= parts.length; n++) {
      const part = parts[n];
      if (part?.node.localName === "t") continue;
      const nodes = parts.slice(start, n);
      if (i >= groups.length || (part && groups[i + 1] !== part.text)) unsafe();
      planChange(
        nodes,
        nodes.map((e) => e.text).join(""),
        groups[i],
        pending,
        includeLinks,
      );
      start = n + 1;
      i += 2;
    }
    if (i !== groups.length + 1) unsafe();
  }
  if (index !== lines.length && !(index === 0 && draft === "")) unsafe();
  for (const { node, value } of pending) {
    if (value !== value.trim())
      node.setAttributeNS(
        "http://www.w3.org/XML/1998/namespace",
        "xml:space",
        "preserve",
      );
    node.textContent = value;
  }
}
