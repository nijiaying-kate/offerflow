import { sortTime } from "./mail";
import { offset } from "./daily";

export const companyKey = (s) =>
  s.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();

export const policies = {
  dream: ["梦想企业", "深度定制，交叉复核", 260],
  priority: ["重点企业", "提前准备，等待本人审核", 180],
  practice: ["练手企业", "快速准备，积累面试经验", 25],
  backup: ["保底企业", "优先复用，控制时间", -30],
  pause: ["暂缓企业", "保留期限，暂停交审", -100],
};
export function policyKeys(j, batch) {
  const name = companyKey(j.company);
  return {
    job: JSON.stringify(["job", name, j.id]),
    ...(batch
      ? { batch: JSON.stringify(["batch", name, companyKey(batch)]) }
      : {}),
    role: JSON.stringify(["role", name, companyKey(j.role)]),
    company: JSON.stringify(["company", name]),
  };
}
export function policyFor(p, j) {
  const rules = p?.policies;
  const batch = j && (p?.batches?.[j.id] || j.direct_cohort);
  const key =
    j && rules && Object.values(policyKeys(j, batch)).find((k) => rules[k]);
  const rule = key && rules[key];
  const type = rule?.type;
  return {
    type,
    batch,
    key,
    weight: policies[type]?.[2] || 0,
    hold: !!(p?.goal?.hold || rule?.hold || type === "pause"),
  };
}

export const isDeadline = (r) =>
  r.kind === "apply" || r.kind === "deadline" || !!r.limit;
export function eventKey(r) {
  return JSON.stringify([
    r.job ? "job" : "mail",
    r.job?.id || r.mail?.id,
    sortTime(r.at),
  ]);
}
// Count confirmed limits once per linked role and instant. Keep all source actions.
export function deadlines(rows, clock, ranked = []) {
  const day = clock.slice(0, 10),
    week = offset(day, 7),
    horizon = offset(day, 14);
  const now = Date.parse(clock),
    groups = new Map();
  const sources = [...rows];
  const tracked = new Set(
    rows.filter((r) => r.kind === "apply").map((r) => r.job?.id),
  );
  for (const r of ranked)
    if (
      r.end &&
      !tracked.has(r.job.id) &&
      !["暂缓", "不考虑"].includes(r.bucket)
    )
      sources.push({ ...r, kind: "apply", at: r.end });
  for (const r of sources) {
    if (!isDeadline(r) || r.uncertain || !r.at) continue;
    const at = sortTime(r.at);
    if (at < clock || at.slice(0, 10) > horizon) continue;
    const key = eventKey(r);
    if (!groups.has(key))
      groups.set(key, {
        key,
        at,
        rows: [],
        band:
          Date.parse(at) - now <= 48 * 3600000
            ? 0
            : at.slice(0, 10) <= week
              ? 1
              : 2,
      });
    groups.get(key).rows.push(r);
  }
  return [...groups.values()].sort((a, b) => a.at.localeCompare(b.at));
}

// Find the latest uninterrupted window before the limit, avoiding fixed appointments.
export function latestWindow(at, minutes, meetings, clock) {
  let end = Date.parse(sortTime(at));
  const size = minutes * 60000;
  for (const slot of meetings) {
    if (slot.start < end && slot.end > end - size) end = slot.start;
  }
  return { start: end - size, short: end - size < Date.parse(clock) };
}
