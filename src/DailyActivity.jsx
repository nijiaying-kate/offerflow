import OfferCompare from "./OfferCompare";
import Insights from "./Insights.jsx";
import { isMynavi } from "./mynavi";
import { useEffect, useMemo, useState } from "react";
import { liveQuery } from "dexie";
import { ChevronLeft, ChevronRight, Clock3, Send } from "lucide-react";
import { readUsage } from "./storage";
import { dateKey, newReview, weeklyCounts, monday, today, validDate } from "./model";
import { offset, groupApplications, applicationTotals, duration } from "./daily";
import { StatusBadge, ExternalLink } from "./components";
import "./daily.css";

export default function DailyActivity({
  state,openJob,mutate,notify,
  reminders,
  jobs,
  notes = [],
  open,
  reviews,
  deleteItem,
  navigate,
}) {
  const [reviewMode, setReviewMode] = useState(false);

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
  const grouped = useMemo(() => groupApplications(reminders.history), [reminders.history]);
  const { total, unique } = useMemo(
    () => applicationTotals(grouped, week, state.sameJobPairs),
    [grouped, week, state.sameJobPairs],
  );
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
  const counts = useMemo(() => weeklyCounts(jobs, week), [jobs, week]);
  const review = reviews.find((r) => r.week_start_date === week);
  const feedback = notes
    .filter(note => (note.feedback.trim() || note.improve.trim()) &&
      days.includes(dateKey(new Date(note.updated))))
    .sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated));
  const sources = new Map();
  for (const d of days)
    for (const { job } of grouped.get(d) || []) {
      const key = job.source || "其他";
      sources.set(key, (sources.get(key) || 0) + 1);
    }
  const weekTime = days.reduce((s, d) => s + (usage[d] || 0), 0);
  const jump = (d) => {
    if (validDate(d) && d <= now) pick(d === now ? "" : d);
  };
  return (
    <div className="activity">
      <div className="act-row">
        <h1>投递与复盘</h1>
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
            该周投递 <b>{total}</b> 次 · <b>{unique}</b> 个独立岗位　累计使用 <b>{weekTime ? duration(weekTime) : "—"}</b>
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
      <div className="act-row act-switch">
        <div className="act-picker">
          <button
            aria-pressed={!reviewMode}
            onClick={() => setReviewMode(false)}
          >
            每日明细
          </button>
          <button aria-pressed={reviewMode} onClick={() => setReviewMode(true)}>
            每周复盘
          </button>
        </div>
        <button onClick={() => navigate("applications")}>投递总览 ↗</button>
      </div>
      <Insights {...{state,reminders,week,openJob}} weekly={reviewMode}/>
      <OfferCompare {...{state,mutate,notify,openJob}}/>
      {reviewMode ? (
        <section className="act-detail">
          <div className="act-row">
            <h2>{week} · 周复盘</h2>
            <button
              className="act-write"
              onClick={() => open("reviews", review || { ...newReview(jobs, week), jobs_applied: total })}
            >
              {review ? "编辑周报" : "填写周报"}
            </button>
          </div>
          <div className="act-metrics">
            {[
              ["投递次数", total],
              ["收到回复", counts.responses_received],
              ["面试", counts.interviews_received],
              ["Offer", counts.offers_received],
              ["未通过", counts.rejections_received],
            ].map(([name, n]) => (
              <div key={name}>
                {name}
                <strong>{n}</strong>
              </div>
            ))}
          </div>
          <div className="act-picker">
            {[...sources].map(([name, n]) => (
              <button
                key={name}
                onClick={() =>
                  navigate(
                    isMynavi({ source: name })
                      ? "mynavi"
                      : name === "LinkedIn"
                        ? "linkedin"
                        : name === "R-Agent"
                          ? "r_agent"
                          : "applications",
                  )
                }
              >
                {name} · {n} ↗
              </button>
            ))}
          </div>
          {review ? (
            <div className="act-notes">
              {Object.entries({
                next_week_priorities: "下周重点",
                main_blockers: "主要困难",
                top_active_opportunities: "重点岗位",
                resume_or_strategy_changes: "简历与策略调整",
                energy_notes: "精力与信心",
                freeform_reflection: "复盘笔记",
              }).map(
                ([key, title]) =>
                  review[key] && (
                    <div key={key}>
                      <b>{title}</b>
                      <p>{review[key]}</p>
                    </div>
                  ),
              )}
              <button onClick={() => deleteItem("reviews", review, "review")}>
                删除周报
              </button>
            </div>
          ) : (
            <p>本周还没有周报，填写时会自动带入上面的统计。</p>
          )}
          {!!feedback.length && (
            <div className="act-notes prep-week">
              <h3>本周更新的面试复盘</h3>
              {feedback.map(note => (
                <div key={note.id}>
                  <button onClick={() => navigate("interview/" +
                    encodeURIComponent(note.jobId) + "/" + encodeURIComponent(note.id))}>
                    {note.role || "通用准备"} · {note.round} ↗
                  </button>
                  {note.feedback.trim() && <p><b>反馈　</b>{note.feedback}</p>}
                  {note.improve.trim() && <p><b>改进　</b>{note.improve}</p>}
                </div>
              ))}
            </div>
          )}
          {!!reviews.length && (
            <details>
              <summary>历史周报 · {reviews.length}</summary>
              {[...reviews]
                .sort((a, b) =>
                  b.week_start_date.localeCompare(a.week_start_date),
                )
                .map((r) => (
                  <div key={r.id} className="act-row">
                    <button
                      onClick={() => {
                        pick(r.week_start_date);
                        if (
                          monday(new Date(r.week_start_date + "T12:00:00")) !==
                          r.week_start_date
                        )
                          open("reviews", r);
                      }}
                    >
                      {r.week_start_date} · {r.jobs_applied} 个投递
                    </button>
                    <button onClick={() => open("reviews", r)}>编辑</button>
                  </div>
                ))}
            </details>
          )}
        </section>
      ) : (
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
                        [
                          "to_review",
                          "to_apply",
                          "resume_in_progress",
                        ].includes(job.status) ? (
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
      )}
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
        每条投递记录计一次。独立岗位仅在所选周内按已确认的同岗关系去重。按本机日期统计首次标记 Applied
        或首次核实已应募的时间。点击岗位可更正投递日期。柱条表示投递数，下面是
        OfferBloom 前台使用时长。切换窗口或闲置 2 分钟后暂停，每 5 秒更新。—
        表示暂无时长记录。
      </p>
    </div>
  );
}
