import { dayDistance, today } from "./model";
export const ranges = { short: "短期", medium: "中期", long: "长期" };
export function period(t, day = today()) {
  if (t.horizon !== "auto") return t.horizon;
  if (!t.deadline) return "short";
  const days = dayDistance(t.deadline, day);
  return days < 7 ? "short" : days < 30 ? "medium" : "long";
}
export function upcoming(t, day = today()) {
  return (
    t.status !== "done" &&
    (t.priority ||
      t.status === "doing" ||
      (!!t.deadline && dayDistance(t.deadline, day) < 7))
  );
}
export function sortTasks(a, b) {
  return (
    Number(b.priority) - Number(a.priority) ||
    (a.deadline || "z").localeCompare(b.deadline || "z") ||
    b.updated_at.localeCompare(a.updated_at)
  );
}
export function schedule(jobs) {
  return jobs
    .filter(
      (j) =>
        j.journey &&
        !j.is_archived &&
        !["abandoned", "rejected", "offer"].includes(j.status),
    )
    .flatMap((j) => {
      const sent = [
        "applied",
        "interviewing",
        "assessment",
        "waiting_for_response",
      ].includes(j.status);
      const events = [];
      if (j.deadline && !sent)
        events.push({
          job: j,
          when: j.deadline + "T23:59",
          action: "申请截止",
        });
      if (j.journey.due)
        events.push({
          job: j,
          when: j.journey.due,
          action: j.next_action || "跟进",
        });
      if (!events.length)
        events.push({ job: j, when: "", action: sent ? "等待反馈" : "待投递" });
      return events;
    })
    .sort((a, b) => (a.when || "z").localeCompare(b.when || "z"));
}
