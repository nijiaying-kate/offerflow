import { PlatformActions } from "./PlatformActions";
import React from "react";
import { Star } from "lucide-react";
import { priorityDeadline, priorityLabel, active } from "./guopinRank";
import { ArchiveButtons } from "./GuopinDecisions.jsx";
import { stages } from "./channels";
import { safeUrl } from "./model";

export function PriorityButton({ companies, selected, onClick }) {
  if (!companies.size) return null;
  const groups = [...companies.values()];
  return (
    <button
      type="button"
      className="gp-priority-button"
      aria-pressed={selected}
      onClick={onClick}
    >
      <Star size={16} aria-hidden="true" fill="currentColor" />
      {groups.length === 1 && groups[0].name + " · "}必投{" "}
      {groups.reduce((sum, item) => sum + item.jobs.length, 0)}
    </button>
  );
}

export function PriorityList({ companies, visible, ratings, open, decided, archiveProps, openJob, mutate, notify }) {
  return Array.from(companies, ([company, group]) => {
    const jobs = group.jobs.filter((job) => visible.includes(job));
    if (!jobs.length) return null;
    return (
      <section
        className="gp-priority"
        aria-label={group.name + "必投岗位"}
        key={company}
      >
        <div className="gp-priority-top">
          <h3>
            {group.name} · 必投 {group.jobs.length}
          </h3>
          <span>{company}</span>
        </div>
        <div className="gp-priority-grid gp-priority-key" aria-hidden="true">
          <span>顺位</span>
          <span>岗位与核实结果</span>
          <span>匹配简历</span>
          <span>截止时间（北京）</span>
          <span>建议 / 进度</span>
          <span>链接</span>
          <span>归档</span>
        </div>
        {jobs.map((job) => {
          const decision = decided(job);
          const next = decision?.reason || job.next_action?.replace(/^【必投[^】]*】/, "");
          const status = decision?.label || (active(job) && ratings.get(job.id).bucket !== "推荐"
            ? ratings.get(job.id).bucket : stages[job.status]);
          const url = safeUrl(job.job_link);
          return (
            <div key={job.id} className="gp-priority-grid gp-priority-row">
              <b>{priorityLabel(job).order}</b>
              <div className="gp-priority-title">
                <button onClick={() => open("jobs", job)}>{job.role}</button>
                <PlatformActions {...{job, openJob, mutate, notify}} />
                {next && active(job) && <small>{next}</small>}
                {decision && <small>限报 · {decision.quota}</small>}
              </div>
              <span>{job.role_category || "待匹配"}</span>
              <time dateTime={job.deadline || undefined}>
                {priorityDeadline(job, true)}
              </time>
              <span className="gp-priority-stage" data-kind={decision?.label}>{status}</span>
              {url && (
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={job.role + " 原文"}
                >
                  原文 ↗
                </a>
              )}
              <ArchiveButtons job={job} {...archiveProps} />
            </div>
          );
        })}
      </section>
    );
  });
}
