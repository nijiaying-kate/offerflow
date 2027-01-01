export function sameJobRoot(pairs = []) {
  const parent = new Map();
  function root(id) {
    let key = id;
    while (parent.has(key)) key = parent.get(key);
    while (parent.has(id)) {
      const next = parent.get(id);
      parent.set(id, key);
      id = next;
    }
    return key;
  }
  for (const [a, b] of pairs) {
    const x = root(a),
      y = root(b);
    if (x !== y) parent.set(x, y);
  }
  return root;
}
