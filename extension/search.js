// Fictional sample searches. Use a local copy for personal search criteria.
export const searches = ["品質管理", "商品企画", "物流管理"].map((keyword) => [
  keyword,
  {},
]);
export function searchUrl([keyword, options = {}], conditions = {}) {
  const url = new URL("https://mypage.r-agent.com/job_search");
  const q = url.searchParams;
  for (const code of options.extras || []) q.append("cc", code);
  if (conditions.permanent) q.append("cc", "0101");
  if (conditions.weekend) q.append("cc", "0207");
  q.set("fw", keyword);
  if (options.industry) q.set("ind_lv1", options.industry);
  q.set("sort", "newest");
  return url.href;
}
export function newest() {
  if (
    location.origin !== "https://mypage.r-agent.com" ||
    location.pathname !== "/job_search"
  )
    return false;
  const radio = [...document.querySelectorAll("input[type=radio]")].find(
    (r) =>
      r.labels?.[0]?.innerText.trim() === "新着順" ||
      r.parentElement.innerText.trim() === "新着順",
  );
  if (!radio) return false;
  if (radio.checked) return true;
  radio.click();
  return false;
}

export function selectBatch(groups, skip, limit = Infinity) {
  const seen = new Set(skip),
    rows = [];
  for (let i = 0; i < Math.max(...groups.map((g) => g.length), 0); i++) {
    for (const group of groups) {
      const row = group[i];
      if (!row || seen.has(row.platform_id)) continue;
      seen.add(row.platform_id);
      rows.push(row);
      if (rows.length === limit) return rows;
    }
  }
  return rows;
}
