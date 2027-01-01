import React, { useState } from "react";
import { ArrowLeft, CalendarDays } from "lucide-react";
import { QueueButton } from "./GuopinShortlist.jsx";
import { reviewable } from "./guopinDecisions";
import { stages } from "./channels";
import { safeUrl } from "./model";
import "./guopinMonth.css";

export default function GuopinMonth({
  month,
  summary,
  open, openJob,
  decided,
  ratings,
  toggle, saving,
  back,
}) {
  const [group, setGroup] = useState("全部");
  const [search, setSearch] = useState("");
  const { entries, employers } = summary;
  const filters = ["全部", "未投递", "已投递", "已放弃", "待查回执"];
  const visible = entries.filter(
    ({ job: j, group: g }) =>
      (group === "全部" || group === g) &&
      [j.company, j.role, j.location]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const [year, m] = month.split("-");
  return (
    <section className="gp gp-month">
      <button onClick={back}>
        <ArrowLeft size={15} /> 返回国聘网
      </button>
      <header>
        <div>
          <small>国聘网 · 北京时间</small>
          <h2>
            {year} 年 {Number(m)} 月截止岗位
          </h2>
          <span>按截止时间从早到晚排列，已归档岗位不计入。</span>
        </div>
        <strong>
          <CalendarDays size={20} /> {entries.length} 个岗位 · {employers}{" "}
          家单位
        </strong>
      </header>
      <div className="gp-actions">
        {filters.map((f) => {
          const n =
            f === "全部"
              ? entries.length
              : entries.filter((x) => x.group === f).length;
          return f !== "待查回执" || n || group === f ? (
            <button
              key={f}
              aria-pressed={group === f}
              onClick={() => setGroup(f)}
            >
              {f} {n}
            </button>
          ) : null;
        })}
        <input
          type="search"
          aria-label="搜索一月岗位"
          placeholder="搜索岗位、单位或城市"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="gm-table">
        <div className="gm-row gm-label">
          <span>截止时间 ↑</span>
          <span>岗位与单位</span>
          <span>投递进度</span>
          <span>职位链接</span>
        </div>
        {visible.map(({ job: j, stamp, group: g }) => {
          const time = stamp.slice(11);
          const midnight = /^00:00(:00)?$/.test(time);
          const link = safeUrl(j.job_link);
          const pending = g === "未投递";
          return (
            <div className="gm-row" key={j.id}>
              <time
                dateTime={time ? stamp.replace(" ", "T") + "+08:00" : stamp}
              >
                <b>{stamp.slice(5, 10).replace("-", " / ")}</b>{" "}
                {time || "时间未列"}
                {midnight && <small>零点截止，前一天办完</small>}
              </time>
              <button className="gm-job" onClick={() => openJob(j)}>
                <b>{j.role}</b>
                <small>
                  {j.company}
                  {j.location && " · " + j.location}
                </small>
              </button>
              <div>
                <span data-status={g}>{g}</span>
                <small>
                  {pending
                    ? j.status === "resume_in_progress"
                      ? stages[j.status]
                      : decided(j)?.label || ratings.get(j.id)?.bucket
                    : g === "已投递" && stages[j.status] !== g
                      ? stages[j.status]
                      : ""}
                </small>
              </div>
              <div>
              <button onClick={() => open("jobs", j)}>编辑岗位</button>
              {link && (
                <a href={link} target="_blank" rel="noreferrer">
                  原文 ↗
                </a>
              )}
              {reviewable(j) && <QueueButton {...{ job:j, saving, toggle }} />}
              </div>
            </div>
          );
        })}
        {!visible.length && (
          <p>
            {entries.length ? "当前筛选下没有岗位。" : "该月暂无截止岗位。"}
          </p>
        )}
      </div>
    </section>
  );
}
