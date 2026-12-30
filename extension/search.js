// Shared MyPage filters: permanent, weekends off, retirement allowance, graduate school.
const common = ["0101", "0207", "0301", "0506"];
export const searches = [
  ["AI 品質保証", { itOnly: true }],
  ["金融 機械学習", {}],
  ["AI 研究開発", { itOnly: true }],
];
export function searchUrl([keyword, options], conditions = {}) {
  const url = new URL("https://mypage.r-agent.com/job_search");
  const q = url.searchParams;
  for (const cc of common) {
    if (cc === "0101" && conditions.permanent === false) continue;
    if (cc === "0207" && conditions.weekend === false) continue;
    q.append("cc", cc);
  }
  for (const cc of options.extras || []) q.append("cc", cc);
  q.set("fw", keyword);
  q.set("inc", "004");
  if (options.industry) q.set("ind_lv1", options.industry);
  for (const code of options.itOnly ? ["110"] : ["110", "120"])
    q.append("occ_lv1", code);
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
