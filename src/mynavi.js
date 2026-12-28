export const services = {
  マイナビ転職: "https://tenshoku.mynavi.jp/",
  マイナビ新卒: "https://job.mynavi.jp/",
  マイナビAGENT: "https://mynavi-agent.jp/",
};
export const isMynavi = (j) =>
  Object.hasOwn(services, j.source) || /^mynavi$/i.test(j.source);
export function serviceFor(link) {
  try {
    const host = new URL(link).hostname;
    return Object.keys(services).find((name) => {
      const domain = new URL(services[name]).hostname;
      return host === domain || host.endsWith("." + domain);
    });
  } catch {
    return undefined;
  }
}
export function mynaviId(link) {
  if (!serviceFor(link)) return "";
  const url = new URL(link);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.pathname === "/"
  )
    return "";
  url.hash = "";
  for (const key of [...url.searchParams.keys()])
    if (/^utm_/i.test(key)) url.searchParams.delete(key);
  url.searchParams.sort();
  return url.href;
}
