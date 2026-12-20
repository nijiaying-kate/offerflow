// Self-contained for Chrome's isolated execution world. Never click or submit.
export function scan(expected) {
  if (location.origin !== "https://mypage.r-agent.com") return null;
  const lines = (s) =>
    s
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter(Boolean);
  if (expected.startsWith("done:"))
    return (
      location.pathname === "/joboffers/" + expected.slice(5) + "/recommend" &&
      lines(document.body.innerText)
        .slice(0, 18)
        .includes("応募手続きが完了しました。")
    );
  if (expected === "list") {
    if (!/^\/(job_search|recommend)\/?$/.test(location.pathname)) return null;
    const rows = new Map();
    for (const a of document.querySelectorAll("a[href]")) {
      const id =
        /^https:\/\/mypage\.r-agent\.com\/joboffers\/(\d+)\/?(?:\?|$)/.exec(
          a.href,
        )?.[1];
      if (!id || !a.getClientRects().length) continue;
      const raw = lines(a.innerText),
        parts = raw.filter((x) => x !== "新着"),
        i = parts.indexOf("年収"),
        k = parts.indexOf("勤務地");
      if (i < 2 || k <= i + 1 || !parts[k + 1]) continue;
      rows.set(id, {
        platform_id: id,
        isNew: raw.includes("新着"),
        job_link: a.href,
        company: parts[i - 2],
        role: parts[i - 1],
        salary: parts.slice(i + 1, k).join(""),
        location: parts[k + 1],
      });
    }
    return [...rows.values()];
  }
  if (location.pathname.replace(/\/$/, "") !== "/joboffers/" + expected)
    return null;
  const parts = lines(document.body.innerText);
  const start = parts.indexOf("仕事内容"),
    req = parts.indexOf("求める能力・経験");
  const head = parts.slice(0, start < 0 ? 35 : start);
  if (head.includes("応募済み")) return { observed: "requested" };
  if (
    head.some((x) =>
      /^(?:この求人(?:は|の))?(?:すでに|既に)?(?:応募)?(?:受付|募集|掲載)(?:期間)?(?:を|は|が)?終了(?:しました|しています|いたしました)?[。！]?$/.test(
        x.replace(/\s/g, ""),
      ),
    )
  )
    return { observed: "closed" };
  if (start < 0 || req <= start || !parts[req + 1]) return null;
  const end = parts.findIndex(
    (x, i) => i > req && /^(学歴|勤務条件|勤務地|給与|その他勤務条件)$/.test(x),
  );
  return {
    description: parts.slice(start, end < 0 ? req + 2 : end).join("\n"),
    observed: head.includes("応募する") ? "open" : "review",
  };
}
