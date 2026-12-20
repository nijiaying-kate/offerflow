// MyPage displays annual amounts with either shared or repeated units.
export function salaryBounds(value) {
  const s = String(value ?? "")
    .normalize("NFKC")
    .replace(/[,\s]/g, "")
    .replace(/[〜～–—−ー-]/g, "~")
    .replace(/^(想定)?年収[:]?/, "");
  const m = s.match(
    /^(~)?(\d+(?:\.\d+)?)(万円?|円)?(?:~(\d+(?:\.\d+)?)(万円?|円)?)?(以上|から|以下|まで|~|\+)?$/,
  );
  if (!m || !(m[3] || m[5])) return null;
  const yen = (n, u) =>
    Math.round(Number(n) * (u.startsWith("万") ? 10000 : 1));
  const a = yen(m[2], m[3] || m[5]);
  if (m[4]) {
    const b = yen(m[4], m[5] || m[3]);
    return b >= a ? { low: a, high: b } : null;
  }
  if (m[1] || ["以下", "まで"].includes(m[6])) return { low: null, high: a };
  return { low: a, high: m[6] ? null : a };
}
export function salaryEligibility(value, minimum = 4000000) {
  const b = salaryBounds(value);
  if (!b) return "unknown";
  if (b.low > 6500000 || (b.high != null && b.high < minimum)) return "exclude";
  if (b.low == null || (b.high == null && b.low < minimum)) return "unknown";
  return "pass";
}
