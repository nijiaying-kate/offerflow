import { sortTime } from "./mail";
import { policyFor, latestWindow } from "./planRules";
import { appointmentEnds } from "./schedule";
import { localTime } from "./lifecycle";
import { kitProgress } from "./kitRules";
import { todayList } from "./strategy";
import { calendarPlans, goalFor, preference } from "./advance";
import { sourceOf } from "./queueRules";
import { dayDistance } from "./model";
export function planTasks({
  agenda,
  ranked,
  overdue,
  clock,
  forms = [],
  planning,
  plans,
}) {
  const day = clock.slice(0, 10),
    goal = goalFor(planning, day);
  plans ??= calendarPlans(agenda, day, planning, ranked, {
    applicationForms: forms,
  });
  const meetings = agenda
    .map((r) => ({ start: Date.parse(r.at), end: appointmentEnds(r) }))
    .filter((x) => x.end !== null)
    .sort((a, b) => b.start - a.start);
  const byEvent = new Map(plans.flatMap((p) => p.rows.map((r) => [r, p])));
  const prep = plans.filter(
    (p) =>
      !p.complete &&
      p.left > 0 &&
      p.next.active &&
      (!goal.market ||
        p.left <= 3 ||
        !p.row.job ||
        sourceOf(p.row.job)[1] === goal.market),
  );
  const scheduled = new Set(
    plans.filter((p) => p.left > 0).flatMap((p) => p.rows),
  );
  const byId = new Set(
    plans
      .filter((p) => p.left > 0 && p.steps[0].active)
      .map((p) => p.row.job?.id)
      .filter(Boolean),
  );
  const eligible = ranked.filter(
    (r) =>
      (policyFor(planning, r.job).type !== "pause" || byId.has(r.job.id)) &&
      (!goal.market ||
        r.region === goal.market ||
        (r.end && dayDistance(r.end.slice(0, 10), day) <= 3)),
  );
  const preferred = eligible
    .filter(
      (r) =>
        !["暂缓", "不考虑"].includes(r.bucket) &&
        preference(r, planning, day) > 0,
    )
    .sort(
      (a, b) => preference(b, planning, day) - preference(a, planning, day),
    );

  const rankedById = new Map(eligible.map((r) => [r.job.id, r]));
  const ongoing = forms
    .map((f) => {
      const row = rankedById.get(f.jobId);
      if (!row || ["暂缓", "不考虑"].includes(row.bucket)) return null;
      const { done, total } = kitProgress(row.job, f);
      return done < total
        ? { row, progress: done + "/" + total, updated: f.updated }
        : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.updated.localeCompare(a.updated));
  const recent = ongoing[0];
  const list = todayList(
    agenda.filter(
      (r) =>
        !scheduled.has(r) &&
        (!r.at ||
          r.uncertain ||
          r.at.slice(0, 10) <= day ||
          !["apply", "interview", "assessment", "deadline"].includes(r.kind)),
    ),
    eligible.filter((r) => !byId.has(r.job.id)),
    goal.market
      ? overdue.filter((r) => sourceOf(r.job)[1] === goal.market)
      : overdue,
    clock,
  );
  for (const p of prep)
    list.push({
      row: p.row,
      title: p.title,
      label: p.next.label,
      prep: true,
      source: "agenda",
      plan: p,
    });
  for (const row of preferred.slice(0, 5)) {
    if (
      !byId.has(row.job.id) &&
      !list.some((a) => a.row.job?.id === row.job.id)
    )
      list.push({
        row,
        title: row.job.company + " · " + row.job.role,
        label: row.bucket,
        source: "queue",
      });
  }
  if (
    recent &&
    !byId.has(recent.row.job.id) &&
    !list.some((a) => a.row.job?.id === recent.row.job.id && !a.row.mail)
  )
    list.push({
      row: recent.row,
      label: "继续申请包",
      title: recent.row.job.company + " · " + recent.row.job.role,
      source: "queue",
    });

  // Work backwards to prevent simultaneous latest starts across different roles.
  const windows = new Map();
  for (const item of list
    .filter((a) => a.prep || (!a.row.uncertain && a.row.at >= day))
    .sort((a, b) => sortTime(b.row.at).localeCompare(sortTime(a.row.at)))) {
    const timed = (item.prep ? item.plan.rows : [item.row]).filter(
      (r) => r.limit && r.duration,
    );
    const total = timed.reduce((n, r) => n + r.duration, 0);
    if (!total) continue;
    const slot = latestWindow(item.row.at, total, meetings, clock);
    windows.set(item, { ...slot, total });
    meetings.push({ start: slot.start, end: slot.start + total * 60000 });
    meetings.sort((a, b) => b.start - a.start);
  }
  return list
    .map((a) => {
      const { row, source } = a;
      const at = (row.at || row.end || "").slice(0, 10);
      const urgent = !!at && !row.uncertain && at <= day;
      const pack =
        !row.mail &&
        (source === "queue" || row.kind === "apply") &&
        ongoing.find((x) => x.row.job.id === row.job?.id);
      const plan = a.plan || byEvent.get(row);
      const policy = plan?.policy || policyFor(planning, row.job);
      const cost = a.prep
        ? plan.effort
        : row.limit
          ? row.duration || 5
          : appointmentEnds(row) !== null
            ? row.minutes || 60
            : row.mail
              ? row.kind === "interview" && !row.limit
                ? row.minutes || 60
                : 10
              : source === "followup"
                ? 10
                : pack
                  ? 20
                  : row.effort === "需定制或补件"
                    ? 45
                    : row.effort === "材料已备"
                      ? 10
                      : 25;
      const days = at && !row.uncertain ? dayDistance(at, day) : Infinity;
      const window = windows.get(a);
      const continuous = window?.total || 0;
      const risk = urgent || (days <= 3 && !!a.prep);
      const priority = urgent
        ? 10000
        : a.prep
          ? days <= 3
            ? 5000 - days * 500
            : days <= 7
              ? 440
              : 180
          : source === "agenda" && row.uncertain
            ? 240
            : source === "followup"
              ? 180
              : (row.score || 0) +
                (row.bucket === "优先投递" ? 80 : 0) +
                (pack ? 60 : 0) +
                (recent && recent === pack ? 50 : 0);
      return {
        ...a,
        plan,
        policy,
        continuous,
        latest: window ? localTime(window.start) : "",
        short: !!window?.short,
        unknown: a.prep ? plan.unknown : row.limit && !row.duration,
        urgent,
        risk,
        days,
        priority:
          priority +
          (urgent ? 0 : preference(row, planning, day)) +
          (window?.short ? 1000 : 0),
        cost,
        pack,
        label:
          policy.hold &&
          !a.prep &&
          (source === "queue" ||
            row.kind === "apply" ||
            row.kind === "deadline")
            ? "仅准备 · 核对暂缓与截止风险"
            : pack && !urgent && !a.prep
              ? "继续申请包"
              : a.label,
      };
    })
    .sort((a, b) => b.priority - a.priority);
}
export function fitToday(items, mode) {
  const result = [];
  let left = Number(mode) || Infinity;
  const max = { light: 1, research: 2, sprint: 5, rest: 3 }[mode] || 3;
  if (mode === "rest") items = items.filter((x) => x.risk);
  if (mode === "research")
    items = items.filter((x) => x.risk || (x.prep && x.days <= 5));
  if (mode === "sprint")
    items = [...items].sort(
      (a, b) =>
        Number(b.urgent) - Number(a.urgent) ||
        (a.days ?? Infinity) - (b.days ?? Infinity),
    );
  if (mode === "light")
    items = [...items].sort(
      (a, b) =>
        Number(b.urgent) - Number(a.urgent) ||
        Number(b.risk) - Number(a.risk) ||
        a.cost - b.cost,
    );
  for (const x of items) {
    if (result.length >= max) break;
    // For tight budgets reserve a kickoff for each imminent deadline first.
    const reserve = x.risk && x.prep ? x.plan.start : x.cost;
    // Don't spend a small budget on optional work when the next deadline already needs it.
    if (
      !x.risk &&
      result.some((a) => a.risk) &&
      result.reduce((n, a) => n + a.cost, 0) + x.cost > Number(mode)
    )
      continue;
    if (x.urgent || reserve <= left) {
      result.push(x);
      left -= reserve;
    }
  }
  if (!result.length && items.length) result.push(items[0]);
  return result;
}
