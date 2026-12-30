// Only open known job and review pages. No content scripts run on application forms.
export function reviewTarget(input) {
  try {
    const u = new URL(input),
      detail =
        u.origin === "https://www.iguopin.com" && u.pathname === "/job/detail";
    if (
      !detail &&
      !(u.origin === "https://c.iguopin.com" && u.pathname === "/apply")
    )
      return "";
    if (u.username || u.password || u.hash || u.port) return "";
    const param = detail ? "id" : "job_id",
      id = u.searchParams.get(param);
    if (
      !/^\d{1,30}$/.test(id || "") ||
      u.searchParams.getAll(param).length !== 1
    )
      return "";
    const canonical = u.origin + u.pathname + "?" + param + "=" + id;
    if (detail) return canonical;
    const extra = new URLSearchParams();
    for (const field of ["project_id", "resume_id", "template_id"]) {
      const value = u.searchParams.get(field);
      if (
        !/^\d{1,30}$/.test(value || "") ||
        u.searchParams.getAll(field).length !== 1
      )
        return "";
      extra.set(field, value);
    }
    return canonical + "&" + extra;
  } catch {
    return "";
  }
}
export async function openReviews(urls, api) {
  if (
    !Array.isArray(urls) ||
    !urls.length ||
    urls.length > 500 ||
    urls.some((u) => !u || reviewTarget(u) !== u)
  )
    return 0;
  const tabs = await api.query({ url: "https://*.iguopin.com/*" });
  const existing = new Set(tabs.map((t) => reviewTarget(t.url)));
  let count = 0;
  for (const url of new Set(urls)) {
    if (!existing.has(url))
      try {
        await api.create({ url, active: false });
      } catch {
        continue;
      }
    count++;
  }
  return count;
}
