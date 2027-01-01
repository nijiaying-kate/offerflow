import { preferenceMatch } from "./knowledge";
import { sameJobRoot } from "./jobGroups";
import { aggregate, grouped, channelName } from "./outcomes";
import { timing } from "./schedule";
import { dayDistance } from "./model";
import { buckets } from "./queueRules";

export const employerOf = (j) =>
  j.employerType?.trim() || j.guopin?.owner?.trim() || "未分类";
const mixed = (rows, key, label) =>
  new Set(rows.map((r) => r[key])).size === 1 ? rows[0][key] : label;

// Follow explicit associations only. A duplicate warning is never enough to merge statistics.
export function sampleRows(rows, pairs = [], unique = false, days = 0, asOf) {
  const root = sameJobRoot(unique ? pairs : []);
  const groups = new Map();
  for (const row of rows) {
    const key = root(row.job.id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const result = [];
  for (const items of groups.values()) {
    items.sort((a, b) => (a.day || "9999").localeCompare(b.day || "9999"));
    const first = items[0];
    if (days && (!first.day || dayDistance(asOf, first.day) < days)) continue;
    const members = days
      ? items
          .filter((r) => r.day && dayDistance(r.day, first.day) < days)
          .map((r) => {
            const inWindow = (key) =>
              !!r.dates?.[key]?.some(
                (d) => d >= r.day && dayDistance(d, first.day) < days,
              );
            return {
              ...r,
              reply: inWindow("reply"),
              interview: inWindow("interview"),
              offer: inWindow("offer"),
            };
          })
      : items;
    const hit = (key) => members.some((r) => r[key]);
    const multiple = mixed(members, "versionId", null) === null;
    result.push({
      ...first,
      members,
      source: mixed(members, "source", "跨平台"),
      direction: mixed(members, "direction", "多方向"),
      employer: mixed(members, "employer", "多类型"),
      ...(multiple
        ? { version: "多个版本", versionId: "multi-version", versionDate: null }
        : {}),
      reply: hit("reply"),
      interview: hit("interview"),
      offer: hit("offer"),
    });
  }
  return result;
}
export const dimensions = {
  direction: "岗位方向",
  employer: "企业类型",
  source: "招聘平台",
};
export function patterns(rows) {
  const overall = aggregate(rows);
  const maps = {};
  for (const field of Object.keys(dimensions)) {
    maps[field] = new Map();
    for (const g of grouped(rows, field)) {
      if (
        g.total < 5 ||
        !g.key ||
        ["未分类", "多类型", "多方向", "跨平台"].includes(g.key)
      )
        continue;
      const score = (g.interviews + 2 * g.offers) / (g.total + 5);
      const baseline =
        (overall.interviews + 2 * overall.offers) / (overall.total + 5);
      const boost = Math.max(
        -4,
        Math.min(6, Math.round(12 * (score - baseline * 0.6))),
      );
      maps[field].set(g.key, { ...g, boost });
    }
  }
  return maps;
}
export function rankQueue(rows, maps, day, memory) {
  if (!maps) return rows;
  const ranked = rows.map((row, index) => {
    const j = row.job;
    const signals = [
      maps.direction.get(j.role_category?.trim()),
      maps.source.get(channelName(j)),
      maps.employer.get(employerOf(j)),
    ].filter(Boolean);
    const history = Math.max(
      -8,
      Math.min(
        10,
        signals.reduce((n, x) => n + x.boost, 0),
      ),
    );
    const preference = preferenceMatch(memory, row);
    const grade = row.desk?.fit?.grade || j.r_agent?.analysis?.grade;
    const match =
      ({ S: 20, A: 16, B: 10, C: 4 }[grade] ?? 0) +
      ({ prioritize: 8, try: 4, verify: -4, pass: -8 }[
        j.journey?.ai?.recommendation
      ] ?? 0);
    const end = row.end ? dayDistance(row.end.slice(0, 10), day) : Infinity;
    const urgency = end <= 1 ? 30 : end <= 3 ? 20 : end <= 7 ? 10 : 0;
    const cost =
      j.direct_ready ||
      ["resume_ready", "final_version_submitted"].includes(j.materials_status)
        ? 0
        : j.materials_status?.startsWith("needs_") ||
            row.bucket === "材料待准备"
          ? 12
          : 5;
    const effort =
      cost === 0 ? "材料已备" : cost === 12 ? "需定制或补件" : "需检查材料";
    return {
      ...row,
      index,
      signals,
      history,
      match,
      urgency,
      effort,
      preference,
      score: history + match + urgency - cost + preference.points,
    };
  });
  return ranked.sort(
    (a, b) =>
      buckets.indexOf(a.bucket) - buckets.indexOf(b.bucket) ||
      (["可以投递", "优先投递", "材料待准备"].includes(a.bucket)
        ? b.urgency - a.urgency || b.score - a.score
        : 0) ||
      a.index - b.index,
  );
}
export function todayList(agenda, queue, overdue, clock) {
  const day = clock.slice(0, 10),
    result = [],
    seen = new Set();
  function add(row, label, title, source) {
    // Separate deadlines and tasks on one job, but don't suggest the same job again from the queue.
    const key = source === "agenda" ? row.id : row.job?.id;
    if (key && seen.has(key)) return;
    if (key) seen.add(key);
    if (source === "agenda" && row.job) seen.add(row.job.id);
    result.push({ row, label, title, source });
  }
  const urgent = agenda.filter(
    (r) => !r.uncertain && r.at && r.at.slice(0, 10) <= day,
  );
  const upcoming = [], late = [];
  for (const row of urgent) {
    const status = timing(row, clock);
    (status === "late" ? late : upcoming).push({ row, status });
  }
  for (const { row: r, status } of [...upcoming, ...late.reverse()])
    add(
      r,
      (status === "late"
        ? "已逾期 · "
        : status === "ongoing"
          ? "进行中 · "
          : "") + (r.label || "核对安排"),
      r.title,
      "agenda",
    );
  for (const r of queue.filter((x) => x.bucket === "优先投递").slice(0, 2))
    add(r, "核对后投递", r.job.company + " · " + r.job.role, "queue");
  for (const r of agenda.filter((x) => x.uncertain).slice(0, 1))
    add(r, "核实日程", r.title, "agenda");
  for (const r of overdue.slice(0, 1))
    add(r, "跟进回复", r.job.company + " · " + r.job.role, "followup");
  for (const r of queue) {
    if (result.length >= 5) break;
    if (["不考虑", "暂缓"].includes(r.bucket)) continue;
    add(r, r.bucket, r.job.company + " · " + r.job.role, "queue");
  }
  const queued = new Set(result.filter(x => x.source === "queue").map(x => x.row.job.id));
  for (const r of agenda) {
    if (result.length >= 5) break;
    if (r.uncertain || !r.at || r.at.slice(0, 10) <= day) continue;
    if (r.kind === "apply" && queued.has(r.job?.id)) continue;
    add(r, "提前准备 · " + r.label, r.title, "agenda");
  }
  return result;
}
