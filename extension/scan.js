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
        holidayDays: Number(parts[parts.indexOf("休日")+1]?.match(/^(\d{2,3})日$/)?.[1]) || undefined,
      });
    }
    return [...rows.values()];
  }
  if (location.pathname.replace(/\/$/, "") !== "/joboffers/" + expected)
    return null;
  const parts = lines(document.body.innerText);
  const start = parts.indexOf("仕事内容"),
    req = parts.indexOf("求める能力・経験");
  const head = parts.slice(0, start < 0 ? 35 : start)
    .filter(line=>!["企業スカウト","アドバイザー紹介","おすすめ企業オファー"].includes(line));
  const requested = head.includes("応募済み");
  const i = head.indexOf("年収");
  const identity = i >= 2 ? {
    company:head[i-2], title:head[i-1], salary:head[i+1],
    holidayDays:Number(head[head.indexOf("休日")+1]?.match(/^(\d{2,3})日$/)?.[1]) || undefined,
  } : {};
  // Keep only work-condition evidence from the offer, not account content.
  const evidence = parts.filter(x =>
    /土曜|日曜|土日|週休|年間休日|正社員|契約社員|派遣|外資系|休日出勤|休日勤務|常駐|^\d{2,3}日$/.test(x)
  ).join("\n");
  if (requested && (start < 0 || req <= start)) return {...identity,observed:"requested", evidence};
  if (
    head.some((x) =>
      /^(?:この求人(?:は|の))?(?:すでに|既に)?(?:応募)?(?:受付|募集|掲載)(?:期間)?(?:を|は|が)?終了(?:しました|しています|いたしました)?[。！]?$/.test(
        x.replace(/\s/g, ""),
      ),
    )
  )
    return { ...identity, observed: "closed" };
  if (start < 0 || req <= start || !parts[req + 1]) return null;
  const end = parts.findIndex(
    (x, i) => i > req && /^(学歴|勤務条件|勤務地|給与|その他勤務条件)$/.test(x),
  );
  return {
    ...identity,
    description: parts.slice(start, end < 0 ? req + 2 : end).join("\n"),
    evidence,
    observed: requested ? "requested" : head.includes("応募する") ? "open" : "review",
  };
}
