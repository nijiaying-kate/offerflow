// Bound memory for entire documents. Unchanged edges are still aligned on large rewrites.
export function compareLines(before, after) {
  const a = before.split("\n"),
    b = after.split("\n");
  const result = [];
  let start = 0,
    n = a.length,
    m = b.length;
  while (start < n && start < m && a[start] === b[start])
    result.push({ kind: "same", line: a[start++] });
  while (n > start && m > start && a[n - 1] === b[m - 1]) {
    n--;
    m--;
  }
  const width = m - start + 1;
  const size = width * (n - start + 1);
  const scores = size <= 1000000 ? new Uint32Array(size) : null;
  const pos = (i, j) => (i - start) * width + j - start;
  if (scores)
    for (let i = n - 1; i >= start; i--)
      for (let j = m - 1; j >= start; j--) {
        const k = pos(i, j);
        scores[k] =
          a[i] === b[j]
            ? 1 + scores[k + width + 1]
            : Math.max(scores[k + 1], scores[k + width]);
      }
  let i = start,
    j = start;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      result.push({ kind: "same", line: a[i++] });
      j++;
    } else if (
      i < n &&
      (j === m || !scores || scores[pos(i + 1, j)] >= scores[pos(i, j + 1)])
    )
      result.push({ kind: "remove", line: a[i++] });
    else result.push({ kind: "add", line: b[j++] });
  }
  while (i < a.length) result.push({ kind: "same", line: a[i++] });
  return result;
}
