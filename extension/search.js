// Shared MyPage filters: permanent, weekends off, retirement allowance, graduate school.
const common = ["0101", "0207", "0301", "0506"];
// IT includes 研究開発. Keep software-focused fintech queries open to IT vendors.
const finance = { industry: "2500" };
const tech = { itOnly: true };
export const searches = [
  ["信用リスク モデル", finance],
  ["与信 AI", {}],
  ["与信 スコアリング", finance],
  ["不正検知 機械学習", {}],
  ["金融 データサイエンティスト", finance],
  ["金融 AI 開発", {}],
  ["モデル検証", finance],
  ["クオンツ 機械学習", finance],
  ...[
    "機械学習 研究開発 モデル",
    "AI 研究員",
    "AI 博士",
    "機械学習 アルゴリズム開発",
  ].map((k) => [k, tech]),
  ["信用リスク 機械学習", {}],
  ...[
    "数理最適化",
    "説明可能 AI",
  ].map((k) => [k, tech]),
  ...[
    "データサイエンティスト Python",
    "時系列 予測",
    "需要予測 機械学習",
    "統計解析 モデル",
    "予測モデル 開発",
  ].map((k) => [k, {}]),
  ...[
    "生成AI 研究開発",
    "自然言語処理 機械学習",
    "LLM ファインチューニング",
    "AIエージェント 研究開発",
  ].map((k) => [k, tech]),
  ...[
    "金融 モデルリスク",
    "機械学習 英語 研究開発",
    "AI 中国語",
    "異常検知 機械学習",
  ].map((k) => [k, {}]),
  ["博士 データ分析", tech],
  ["データサイエンティスト ポテンシャル", tech],
  ...[
    "AI 応用研究", "AI 社会実装", "AI プロトタイプ 開発", "AI PoC 技術開発",
    "AI プロダクト開発", "AI 新規事業 開発", "AI ソリューション 開発",
    "機械学習 実装", "AI 技術検証", "先端技術 AI 開発", "説明可能AI",
    "AI モデル評価", "金融 生成AI 開発", "AI ガバナンス モデル", "AI 博士 ポスドク",
  ].map(k => [k, tech]),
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
