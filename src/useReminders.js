import { brandName } from "./brand";
import { useEffect, useMemo } from "react";
import { jobFacts } from "./lifecycle";
import { changes, collisions } from "./schedule";
import { agenda, localTime } from "./mail";
import { followups, outcomes } from "./outcomes";
import { reminderPlan, desktopItems } from "./reminderPlan";

export function useReminders(state, observed, { now, alerts }) {
  const clock = localTime(now);
  const day = clock.slice(0, 10);
  const facts = useMemo(() => {
    const map = new Map();
    for (const job of state?.jobs || [])
      map.set(job, jobFacts(job, observed.get(job.r_agent?.platform_id)));
    return map;
  }, [state?.jobs, observed]);
  const raw = useMemo(
    () => (state ? agenda(state, observed, facts) : []),
    [facts, state?.mail, observed],
  );
  const history = useMemo(
    () => (state ? outcomes(state, observed, facts) : []),
    [facts, state?.mail, state?.deskResumes, observed],
  );
  const overdue = useMemo(() => followups(history, day), [history, day]);
  useEffect(() => {
    if (window.Notification?.permission !== "granted") return;
    function deliver() {
      try {
        const fresh = desktopItems(raw, alerts, now).filter(
          ({ key }) => !localStorage.getItem(key),
        );
        if (!fresh.length) return;
        const { item } = fresh[0];
        const notice = new Notification(
          brandName + " · " + fresh.length + " 项求职安排临近",
          {
            body:
              item.label +
              " · " +
              item.at.replace("T", " ") +
              "，打开工作台核对。",
            tag: fresh[0].key,
          },
        );
        notice.onclick = () => {
          window.focus();
          window.location.hash = "plan";
          notice.close();
        };
        fresh.forEach(({ key }) => localStorage.setItem(key, "1"));
      } catch {}
    }
    if (navigator.locks)
      navigator.locks.request("offerflow-reminders", deliver).catch(() => {});
    else deliver();
  }, [now, alerts, raw]);
  const notices = useMemo(() => (state ? changes(state) : []), [state?.mail]);
  return useMemo(() => {
    const plan = reminderPlan(raw, clock, overdue);
    const overlaps = collisions(raw, clock);
    const review = !!(notices.length || overlaps.length);
    return {
      ...plan,
      history,
      facts,
      notices,
      overlaps,
      review,
      pending: plan.pending || review,
    };
  }, [raw, clock, overdue, notices, history, facts]);
}
