import { sortTime, mailboxOf } from "./mail";
import { timing } from "./schedule";
import { offset } from "./daily";

// Only collapse a matching job task. Two mail actions may need separate replies.
function distinctReminders(rows) {
  const key = (r) => JSON.stringify([r.job.id, sortTime(r.at), r.label.trim()]);
  const scheduled = new Set(
    rows.filter((r) => r.job && !r.uncertain && r.kind !== "task").map(key),
  );
  return rows.filter((r) => r.kind !== "task" || !scheduled.has(key(r)));
}

export function reminderPlan(raw, clock, overdue) {
  const rows = distinctReminders(raw);
  const day = clock.slice(0, 10);
  const horizon = offset(day, 7);
  const uncertain = rows.filter((r) => r.uncertain);
  const late = rows.filter((r) => timing(r, clock) === "late").reverse();
  const soon = rows.filter(
    (r) =>
      !r.uncertain &&
      timing(r, clock) !== "late" &&
      r.at.slice(0, 10) <= horizon,
  );
  const current = soon.filter((r) => r.at.startsWith(day));
  const upcoming = soon.slice(current.length);
  const priority = [
    ...current,
    ...late.slice(0, 2),
    ...uncertain.slice(0, 2),
    ...upcoming,
  ].slice(0, 5);
  const groups = {
    优先处理: priority,
    "近 7 天": soon,
    已逾期: late,
    待核对: uncertain,
    全部: rows,
  };
  const follow = overdue.map(({ job }) => ({
    id: "follow-" + job.id,
    job,
    at: "",
    title: job.company + " · " + job.role,
    label: "投递满 14 天未回复",
  }));
  const sections = {
    今天: current,
    已逾期: late,
    待核对: uncertain,
    待跟进: follow,
    近期: upcoming,
  };
  return {
    rows,
    day,
    clock,
    groups,
    overdue,
    sections,
    pending: Boolean(
      current.length || late.length || uncertain.length || follow.length,
    ),
  };
}

export function desktopItems(rows, alerts, now) {
  const eligible = rows.filter(
    (r) => !r.uncertain && (r.mail ? alerts[mailboxOf(r.mail)] : r.job.journey),
  );
  return distinctReminders(eligible).flatMap((r) => {
    const t = sortTime(r.at);
    const delta = Date.parse(t) - now;
    if (!Number.isFinite(delta) || delta > 86400000 || delta < -900000)
      return [];
    const level = delta <= 0 ? 0 : delta <= 3600000 ? 1 : 24;
    const key = r.mail
      ? ["of-mail", r.id, r.at, level]
      : [
          "flow",
          r.job.id,
          r.kind === "task" ? r.job.journey.due : t,
          r.kind === "task" ? r.job.next_action : r.label,
          level,
        ];
    return [{ key: key.join(":"), item: r }];
  });
}
