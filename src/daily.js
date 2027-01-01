import { sameJobRoot } from "./jobGroups";
import { hasSubmission } from "./lifecycle";
import { dateKey, applicationDay } from "./model";

export const idleLimit = 120000;
export function offset(day, n) {
  const d = new Date(day + "T12:00:00");
  d.setDate(d.getDate() + n);
  return dateKey(d);
}
export function applicationDays(jobs,observed) {
  return groupApplications(jobs.filter(job => hasSubmission(job, observed?.get(job.r_agent?.platform_id)))
    .map(job => ({ job, day: applicationDay(job) })));
}
export function groupApplications(history) {
  const days = new Map();
  for (const { job, day: date } of history) {
    let at = job.requested_at ? Date.parse(job.requested_at) : Infinity;
    for (const e of job.events)
      if (e.status === "applied") at = Math.min(at, Date.parse(e.at));
    const day = date || "unknown";
    if (job.applied_date || !Number.isFinite(at)) at = null;
    if (!days.has(day)) days.set(day, []);
    days.get(day).push({ job, at });
  }
  for (const rows of days.values()) rows.sort((a, b) => b.at - a.at);
  return days;
}
export function applicationTotals(grouped, week, pairs) {
  const root = sameJobRoot(pairs);
  const ids = new Set();
  let total = 0;
  for (let i = 0; i < 7; i++) {
    for (const { job } of grouped.get(offset(week, i)) || []) {
      total++;
      ids.add(root(job.id));
    }
  }
  return { total, unique: ids.size };
}
export function accumulate(usage, start, end, source) {
  // Writers share one IndexedDB transaction. Count an overlapping interval once.
  let t = Math.max(start, usage.until || 0);
  while (t < end) {
    const d = new Date(t),
      key = dateKey(d);
    d.setHours(24, 0, 0, 0);
    const next = Math.min(end, d.getTime());
    usage.days[key] = (usage.days[key] || 0) + next - t;
    if(source){
      const channels=(usage.platforms??={})[key]??={}
      channels[source]=(channels[source]||0)+next-t
    }
    t = next;
  }
  usage.until = Math.max(usage.until || 0, end);
  return usage;
}
export function duration(ms) {
  if (ms == null) return "—";
  const s = Math.floor(ms / 1000),
    m = Math.floor(s / 60);
  return m >= 60
    ? Math.floor(m / 60) + " 小时 " + (m % 60) + " 分"
    : m
      ? m + " 分 " + (s % 60) + " 秒"
      : s + " 秒";
}
export function monitor(save) {
  let route=window.location.hash
  function navigate(){tick();route=window.location.hash}
  const visible = () =>
    document.visibilityState === "visible" && document.hasFocus();
  let start = visible() ? Date.now() : null,
    last = start;
  function tick(stop = false) {
    const now = Date.now();
    if (start !== null) {
      const end = Math.min(now, last + idleLimit);
      if (end > start && now - start < 30000) save(start, end,route);
      start = stop || !visible() || now >= last + idleLimit ? null : now;
    }
  }
  function active() {
    if (!visible()) return;
    const now = Date.now();
    if (start === null || now - last >= idleLimit) {
      tick(true);
      start = now;
    }
    last = now;
  }
  const stop = () => tick(true);
  const visibility = () => (visible() ? active() : stop());
  const events = {
    hashchange:navigate,
    popstate:navigate,
    focus: active,
    blur: (e) => {
      if (e.target === window) stop();
    },
    pagehide: stop,
    pageshow: visibility,
    pointerdown: active,
    pointermove: active,
    keydown: active,
    scroll: active,
    wheel: active,
    touchstart: active,
  };
  for (const [name, handler] of Object.entries(events))
    window.addEventListener(name, handler, { capture: true, passive: true });
  document.addEventListener("visibilitychange", visibility);
  const id = setInterval(tick, 5000);
  return () => {
    stop();
    clearInterval(id);
    document.removeEventListener("visibilitychange", visibility);
    for (const [name, handler] of Object.entries(events))
      window.removeEventListener(name, handler, true);
  };
}
