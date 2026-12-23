import { useEffect, useMemo, useState } from "react";
import { liveQuery } from "dexie";
import { ChevronLeft, ChevronRight, Clock3, Send } from "lucide-react";
import { readUsage } from "./storage";
import { monday, today, validDate } from "./model";
import { offset, applicationDays, duration } from "./daily";
import { StatusBadge, ExternalLink } from "./components";
import "./daily.css";

export default function DailyActivity({ jobs, open }) {
  const [query, search] = useState("");
  const [limit, more] = useState(20);
  const [now, setNow] = useState(today),
    [picked, pick] = useState(""),
    [usage, setUsage] = useState({}),
    [failed, fail] = useState(false);
  useEffect(() => {
    const sub = liveQuery(readUsage).subscribe({
      next: setUsage,
      error: () => fail(true),
    });
    const id = setInterval(() => setNow(today()), 5000);
    return () => {
      clearInterval(id);
      sub.unsubscribe();
    };
  }, []);
  const day = picked || now,
    week = monday(new Date(day + "T12:00:00"));
  const grouped = useMemo(() => applicationDays(jobs), [jobs]);
  const days = Array.from({ length: 7 }, (_, i) => offset(week, i));
  const count = (d) => grouped.get(d)?.length || 0;
  const rows = grouped.get(day) || [];
  const unknown = grouped.get("unknown") || [];
  const matches = unknown.filter(({ job }) =>
    (job.company + " " + job.role)
      .normalize("NFKC")
      .toLowerCase()
      .includes(query.trim().normalize("NFKC").toLowerCase()),
  );
  const peak = Math.max(1, ...days.map(count));
  const weekTime = days.reduce((s, d) => s + (usage[d] || 0), 0);
  const jump = (d) => {
    if (validDate(d) && d <= now) pick(d === now ? "" : d);
  };
  return (
    <div className="activity">
      <div className="act-row">
        <h1>Daily activity</h1>
        <div className="act-picker">
          <input
            type="date"
            aria-label="查看日期"
            max={now}
            value={day}
            onChange={(e) => jump(e.target.value)}
          />
          <button onClick={() => pick("")}>今天</button>
        </div>
      </div>
      <section className="act-week">
        <div className="act-row">
          <div className="act-picker">
            <button aria-label="上一周" onClick={() => jump(offset(day, -7))}>
              <ChevronLeft size={17} />
            </button>
            <strong>
              {week} — {days[6]}
            </strong>
            <button
              aria-label="下一周"
              disabled={days[6] >= now}
              onClick={() => jump(offset(day, 7) > now ? now : offset(day, 7))}
            >
              <ChevronRight size={17} />
            </button>
          </div>
          <span>
            该周投递 <b>{days.reduce((n, d) => n + count(d), 0)}</b>{" "}
            个岗位　累计使用 <b>{weekTime ? duration(weekTime) : "—"}</b>
          </span>
        </div>
        <div className="act-days">
          {days.map((d, i) => (
            <button
              key={d}
              disabled={d > now}
              aria-label={d}
              aria-pressed={d === day}
              onClick={() => jump(d)}
            >
              <span>
                {d === now ? "今天" : "周" + "一二三四五六日"[i]}{" "}
                {d.slice(5).replace("-", "/")}
              </span>
              <strong>{d > now ? "—" : count(d)}</strong>
              <i>
                <i style={{ width: (100 * count(d)) / peak + "%" }} />
              </i>
              <small>{duration(usage[d])}</small>
            </button>
          ))}
        </div>
      </section>
      <section className="act-detail">
        <div className="act-row">
          <h2>{day}　投递明细</h2>
          <div className="act-picker">
            <Send size={16} />
            {rows.length} 个岗位　
            <Clock3 size={16} />
            {failed ? "读取失败" : duration(usage[day])}
          </div>
        </div>
        {rows.length ? (
          <div className="act-scroll">
            <table>
              <thead>
                <tr>
                  <th>记录时间</th>
                  <th>公司 / 岗位</th>
                  <th>来源</th>
                  <th>当前状态</th>
                  <th>下一步</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ job, at }) => (
                  <tr key={job.id}>
                    <td>
                      {at === null
                        ? "已补填"
                        : new Date(at).toLocaleTimeString("zh-CN", {
                            hour: "2-digit",
                            minute: "2-digit",
                            hour12: false,
                          })}
                      {at &&
                        job.requested_at === new Date(at).toISOString() && (
                          <small> · 首次核实</small>
                        )}
                    </td>
                    <td>
                      <button onClick={() => open("jobs", job)}>
                        <b>{job.company}</b>
                        <br />
                        {job.role}
                      </button>
                      {job.is_archived && <small>已归档</small>}
                    </td>
                    <td>
                      {job.job_link ? (
                        <ExternalLink url={job.job_link}>
                          {job.source || "岗位链接"}
                        </ExternalLink>
                      ) : (
                        job.source || "—"
                      )}
                    </td>
                    <td>
                      {job.r_agent?.observed === "requested" &&
                      ["to_review", "to_apply", "resume_in_progress"].includes(
                        job.status,
                      ) ? (
                        "已应募"
                      ) : (
                        <StatusBadge status={job.status} />
                      )}
                    </td>
                    <td>{job.next_action || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>
            当天暂无投递记录。在 Applications 标记 Applied 或在 R-Agent
            核实已应募后，会自动显示在这里。
          </p>
        )}
      </section>
      {unknown.length > 0 && (
        <details className="act-detail">
          <summary>已投递 · 日期待补（{unknown.length}）</summary>
          <p>
            这些岗位缺少可确认的投递日期，未计入每日合计。点击岗位可补填实际投递日期。
          </p>
          <div className="act-picker">
            <input
              type="search"
              placeholder="搜索公司或岗位"
              aria-label="搜索待补日期的岗位"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                more(20);
              }}
            />
            <small>{matches.length} 条</small>
          </div>
          {matches.slice(0, limit).map(({ job }) => (
            <button
              className="act-undated"
              key={job.id}
              onClick={() => open("jobs", job)}
            >
              {job.company} · {job.role}
            </button>
          ))}
          {matches.length > limit && (
            <button onClick={() => more(limit + 20)}>再显示 20 条</button>
          )}
        </details>
      )}
      <p className="act-help">
        按本机日期统计首次标记 Applied
        或首次核实已应募的时间。点击岗位可更正投递日期。柱条表示投递数，下面是
        OfferFlow 前台使用时长。切换窗口或闲置 2 分钟后暂停，每 5 秒更新。—
        表示暂无时长记录。
      </p>
    </div>
  );
}
