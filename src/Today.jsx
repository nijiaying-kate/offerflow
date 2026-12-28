import { useEffect, useState } from "react";
import { applicationDays, offset } from "./daily";
import { monday, today } from "./model";
import CareerView from "./CareerView";
import "./sections.css";

export default function Today({
  jobs,
  due,
  interviews,
  navigate,
  filterTracker,
  openJob,
}) {
  const [day, setDay] = useState(today);
  useEffect(() => {
    const timer = setInterval(() => setDay(today()), 30000);
    return () => clearInterval(timer);
  }, []);
  const week = monday(new Date(day + "T12:00:00"));
  const days = applicationDays(jobs);
  const total = Array.from(
    { length: 7 },
    (_, i) => days.get(offset(week, i))?.length || 0,
  ).reduce((a, b) => a + b, 0);
  const waiting = jobs.filter(
    (j) => !j.is_archived && j.status === "waiting_for_response",
  );
  const tasks = jobs
    .flatMap((j) => {
      if (
        j.is_archived ||
        ["offer", "rejected", "abandoned"].includes(j.status)
      )
        return [];
      const rows = [];
      const at = j.journey?.due;
      if (at && at.slice(0, 10) <= offset(day, 7))
        rows.push({ j, at, note: j.next_action || "跟进岗位" });
      if (
        due.includes(j) ||
        (["to_apply", "to_review", "resume_in_progress"].includes(j.status) &&
          j.deadline &&
          j.deadline < day)
      )
        rows.push({ j, at: j.deadline, note: "申请截止" });
      return rows;
    })
    .sort((a, b) => a.at.localeCompare(b.at));
  return (
    <section className="todayDesk">
      <h1>今日求职</h1>
      <div className="deskMetrics">
        {[
          ["本周投递", total, () => navigate("daily")],
          ["未来 7 天内截止", due.length, () => filterTracker("", true)],
          [
            "等待回复",
            waiting.length,
            () => filterTracker("waiting_for_response"),
          ],
          ["面试中", interviews.length, () => filterTracker("interviewing")],
        ].map(([name, value, click]) => (
          <button key={name} onClick={click}>
            {name}
            <strong>{value}</strong>
          </button>
        ))}
      </div>
      <div className="deskPanel">
        <header>
          <h2>近期安排</h2>
          <button onClick={() => navigate("journey")}>＋ 分析岗位</button>
        </header>
        {!tasks.length && <p>暂无逾期或近期到期的岗位事项。</p>}
        {tasks.map(({ j, at, note }, i) => (
          <button className="deskRow" key={j.id + i} onClick={() => openJob(j)}>
            <time className={at.slice(0, 10) < day ? "late" : ""}>
              {at.slice(0, 10) < day ? "已逾期 · " : ""}
              {at.replace("T", " ").slice(0, 16)}
            </time>
            <strong>
              {j.company} · {j.role}
            </strong>
            <span>{note} →</span>
          </button>
        ))}
      </div>
      <CareerView />
    </section>
  );
}
