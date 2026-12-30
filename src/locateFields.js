// Match in PDF content-stream order. Sorting cells by screen position would
// interleave adjacent columns and Word table rows with wrapped content.
const compact = (s) =>
  s.normalize("NFKC").replace(/[\s\u00ad\u200b\ufeff]/gu, "");

function positions(words, stream, edges, backward) {
  const offsets = Array(words.length).fill(-1);
  let cursor = backward ? stream.length : 0;
  for (let step = 0; step < words.length; step++) {
    const i = backward ? words.length - step - 1 : step;
    const word = words[i];
    if (!word) continue;
    let from = backward ? cursor - word.length : cursor;
    while (from >= 0 && from <= stream.length - word.length) {
      const at = backward
        ? stream.lastIndexOf(word, from)
        : stream.indexOf(word, from);
      if (at < 0) break;
      // TextContent lacks glyph widths inside an item. Never split a
      // proportional run by counting characters or guess a click target.
      if (edges.has(at) && edges.has(at + word.length)) {
        offsets[i] = at;
        cursor = backward ? at : at + word.length;
        break;
      }
      from = at + (backward ? -1 : 1);
    }
  }
  return offsets;
}

function rectangles(items, { width, height }) {
  const lines = [];
  for (const { item } of items) {
    const [a, b, c, d, x, y] = item.transform;
    const size = item.height || d;
    if (
      !(a > 0 && d > 0 && size > 0 && item.width > 0) ||
      Math.abs(b) > 0.01 ||
      Math.abs(c) > 0.01 ||
      item.dir === "ttb"
    )
      return [];
    const baseline = height - y;
    const top = Math.max(0, baseline - 0.86 * size);
    const bottom = Math.min(height, baseline + 0.22 * size);
    const left = Math.max(0, x);
    const right = Math.min(width, x + item.width);
    if (!(right > left && bottom > top)) return [];
    const line = lines.at(-1);
    if (line && Math.abs(line.baseline - baseline) < size * 0.32) {
      line.left = Math.min(line.left, left);
      line.right = Math.max(line.right, right);
      line.top = Math.min(line.top, top);
      line.bottom = Math.max(line.bottom, bottom);
      line.fontSize = Math.max(line.fontSize, size);
    } else {
      lines.push({ left, right, top, bottom, baseline, fontSize: size });
    }
  }
  return lines.map(({ left, right, top, bottom, fontSize }) => ({
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
    fontSize,
  }));
}

// All coordinates are in unscaled PDF points from the page's top left.
export function locateFields(fields, pages) {
  const items = [];
  const edges = new Map([[0, 0]]);
  let stream = "";
  pages.forEach(({ items: pageItems }, page) => {
    for (const item of pageItems) {
      if (!item.str) continue;
      const text = compact(item.str);
      if (!text) continue;
      stream += text;
      items.push({ item, page });
      edges.set(stream.length, items.length);
    }
  });
  const words = fields.map(({ text }) => compact(text));
  const first = positions(words, stream, edges, false);
  const last = positions(words, stream, edges, true);
  const result = [];
  fields.forEach(({ id }, i) => {
    const start = first[i];
    // Both scans must agree. Extra headers, bullets and page numbers are
    // harmless, but an ambiguous repeated value is safer left unmarked.
    if (start < 0 || start !== last[i]) return;
    const run = items.slice(
      edges.get(start),
      edges.get(start + words[i].length),
    );
    const page = run[0].page;
    if (page !== run.at(-1).page) return;
    const rects = rectangles(run, pages[page]);
    if (rects.length) result.push({ id, page, rects });
  });
  return result;
}
