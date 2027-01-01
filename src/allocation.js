import { aggregate, grouped } from "./outcomes";
import { offset } from "./daily";
import { kitChannel } from "./kitRules";
import { sampleRows } from "./strategy";
const sources = {
  "r-agent": "R-Agent",
  r_agent: "R-Agent",
  linkedin: "LinkedIn",
  mynavi: "Mynavi",
  guopin: "国聘网",
  "jp-direct": "日本官网",
};
export function routeSource(hash, jobs) {
  const [page, id] = hash.slice(1).split("/");
  if (Object.hasOwn(sources, page)) return sources[page];
  if (!["journey", "interview"].includes(page) || !id) return;
  const job = jobs.find((j) => encodeURIComponent(j.id) === id);
  if (!job) return;
  const channel = kitChannel(job);
  return [...Object.values(sources), "国内官网"].includes(channel)
    ? channel
    : undefined;
}
export function attribution(state, history, day, week, usage) {
  const unique = sampleRows(history, state.sameJobPairs, true);
  const trends = Array.from({ length: 4 }, (_, i) => {
    const start = offset(week, -7 * (3 - i)),
      end = offset(start, 7);
    const inWeek = (d) => d >= start && d < end && d <= day;
    const counts = { start, total: unique.filter((r) => inWeek(r.day)).length };
    for (const k of ["reply", "interview", "offer"])
      counts[k] = unique.filter((r) =>
        r.members.some((m) => m.dates?.[k]?.some(inWeek)),
      ).length;
    return counts;
  });
  const times = new Map();
  const start = offset(day, -27);
  for (const [d, sources] of Object.entries(usage))
    if (d >= start && d <= day)
      for (const [source, ms] of Object.entries(sources))
        times.set(source, (times.get(source) || 0) + ms);
  const recent = unique
    .filter((x) => x.day >= start && x.day <= day)
    .map((r) => ({
      ...r,
      source: r.source === "跨平台" ? r.source : kitChannel(r.job),
    }));
  const channels = grouped(recent, "source").map((g) => ({
    ...g,
    ms: times.get(g.key),
  }));
  for (const [key, ms] of times)
    if (!channels.some((g) => g.key === key))
      channels.push({ key, title: key, ms, ...aggregate([]) });
  return { trends, channels };
}
export function expression(state, row) {
  const tags = new Set(
    row.members.map(
      (m) =>
        state.packHistory?.find(
          (p) => p.jobId === m.job.id && p.versionId === (m.versionId || ""),
        )?.strategy || "未标记",
    ),
  );
  return tags.size === 1 ? [...tags][0] : "多种表达";
}
export function allocation({ total, groups, rejected, after }) {
  const lead = groups.find((g) => g.field === "source")?.lead;
  const split =
    total.total < 5
      ? [40, 35, 25]
      : after > 0 && after >= rejected - after
        ? [25, 25, 50]
        : rejected > after || total.interviews === 0
          ? [30, 50, 20]
          : [45, 30, 25];
  return {
    split,
    lead,
    reason:
      total.total < 5
        ? "成熟样本不足，先收集反馈"
        : split[2] === 50
          ? "优先复练已出现的面试问题"
          : split[1] === 50
            ? "优先复核资格与简历开头"
            : "保留有效投递节奏",
  };
}
