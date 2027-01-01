import { hasSubmission, pendingApplication, cutoff } from "./lifecycle";
import React from "react";
import {
  ArrowUpRight,
  Search,
  CalendarDays,
  BriefcaseBusiness,
} from "lucide-react";
import { today } from "./model";
import { stages, stageOutputs } from "./journeyStages";

const filters = ["全部", "准备中", "待投递", "已投递", "面试中", "已结束"];
const labels = {
  applied: "已投递",
  assessment: "笔试中",
  interviewing: "面试中",
  waiting_for_response: "等待反馈",
  offer: "收到 Offer",
  rejected: "未通过",
  abandoned: "已停止",
};
function rowFor(job, drafts, observed) {
  const outputs = stageOutputs(
    job.journey.ai,
    drafts.get(job.journey.ai?.resumeId),
  );
  const count = outputs.filter(Boolean).length;
  const group =
    {
      applied: 3,
      waiting_for_response: 3,
      assessment: 4,
      interviewing: 4,
      offer: 5,
      rejected: 5,
      abandoned: 5,
    }[job.status] ?? (hasSubmission(job,observed) ? 3 : outputs.slice(0,6).every(Boolean) ? 2 : 1);
  const dates = [];
  if (group < 3 && job.deadline && pendingApplication(job,observed))
    dates.push([job.direct_cutoff_time ? cutoff(job) : job.deadline + "T23:59", "申请截止"]);
  if (group !== 5 && job.journey.due)
    dates.push([job.journey.due, job.next_action || "下一步"]);
  const [date = "", task] =
    dates.sort(([a], [b]) => a.localeCompare(b))[0] || [];
  return {
    job,
    group,
    outputs,
    count,
    date,
    task,
    label: labels[job.status] || filters[group],
  };
}
export default function JobList({
  observed,
  jobs,
  resumes,
  view,
  setView,
  open,
  active,
  msg,
}) {
  const { query, filter, order } = view;
  const change = (patch) => setView({ ...view, ...patch });
  const [limit, setLimit] = React.useState(60);
  React.useEffect(() => setLimit(60), [query, filter, order]);
  const rows = React.useMemo(() => {
    const drafts = new Map(resumes.map((r) => [r.id, r]));
    return jobs.map((j) => rowFor(j, drafts, observed?.get(j.r_agent?.platform_id)));
  }, [jobs, resumes, observed]);
  const shown = rows
    .filter(
      ({ job, group }) =>
        (!filter || group === filter) &&
        [job.company, job.role, job.location]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        (order === "due" ? (a.date || "z").localeCompare(b.date || "z") : 0) ||
        b.job.updated_at.localeCompare(a.job.updated_at),
    );
  return (
    <div className="jobIndex">
      <div className="jobTools">
        <div className="jobFilters">
          {filters.map((name, i) => (
            <button
              key={name}
              aria-pressed={filter === i}
              onClick={() => change({ filter: i })}
            >
              {name}{" "}
              <span>
                {i ? rows.filter((r) => r.group === i).length : rows.length}
              </span>
            </button>
          ))}
        </div>
        <div className="jobSearch">
          <label>
            <Search size={16} />
            <input
              type="search"
              aria-label="搜索岗位"
              placeholder="搜索公司或职位"
              value={query}
              onChange={(e) => change({ query: e.target.value })}
            />
          </label>
          <select
            aria-label="岗位排序"
            value={order}
            onChange={(e) => change({ order: e.target.value })}
          >
            <option value="recent">最近更新</option>
            <option value="due">最近截止或日程</option>
          </select>
        </div>
      </div>
      {shown.length ? (
        <div className="jobRows">
          <div className="jobLine jobLabels" aria-hidden="true">
            <span>公司与职位</span>
            <span>材料进度</span>
            <span>投递状态</span>
            <span>最近日程</span>
            <span />
          </div>
          {shown.slice(0, limit).map(({ job: j, outputs, count, group, date, task, label }) => {
            const running = active === j.id;
            const step = stages[outputs.findIndex((x) => !x)];
            const overdue = date && new Date(date) < new Date();
            return (
              <button key={j.id} className="jobLine" onClick={() => open(j.id)}>
                <span className="jobIdentity">
                  <span className="jobLogo" aria-hidden="true">
                    {Array.from(j.company)[0]?.toUpperCase()}
                  </span>
                  <span>
                    <strong>{j.role}</strong>
                    <small>
                      {j.company}
                      {j.location && " · " + j.location}
                    </small>
                  </span>
                </span>
                <span className="jobProgress">
                  <span>
                    {count}/7　
                    {running
                      ? msg || "分析中"
                      : step
                        ? group === 5
                          ? "未完成"
                          : "下一步 · " + step
                        : "材料已齐"}
                  </span>
                  <span className="jobMeter" aria-hidden="true">
                    {outputs.map((x, i) => (
                      <i
                        key={i}
                        className={
                          x
                            ? "filled"
                            : running && step === stages[i]
                              ? "doing"
                              : ""
                        }
                      />
                    ))}
                  </span>
                </span>
                <span className={"jobBadge group" + group}>{label}</span>
                <span className={"jobTime " + (overdue ? "late" : "")}>
                  <CalendarDays size={15} />
                  <span>
                    {date ? (
                      <>
                        {date.slice(0, 10) === today()
                          ? "今天"
                          : date.slice(0, 10)}
                        {task !== "申请截止" && " " + date.slice(11, 16)}
                        <small>
                          {overdue ? "已到期 · " : ""}
                          {task}
                        </small>
                      </>
                    ) : group === 5 ? (
                      "已结束"
                    ) : (
                      "暂未设置"
                    )}
                  </span>
                </span>
                <ArrowUpRight size={17} aria-hidden="true" />
              </button>
            );
          })}
          {shown.length>limit && <button onClick={()=>setLimit(n=>n+60)}>继续显示岗位 · 已显示 {limit} / {shown.length}</button>}
        </div>
      ) : (
        <div className="jobEmpty">
          <BriefcaseBusiness size={28} />
          <h3>{jobs.length ? "没有符合条件的岗位" : "粘贴第一条岗位链接"}</h3>
          {jobs.length ? (
            <button onClick={() => change({ query: "", filter: 0 })}>
              清除筛选
            </button>
          ) : (
            <p>
              分析开始后，每个岗位的材料、投递状态和面试记录都会保存在这里。
            </p>
          )}
        </div>
      )}
    </div>
  );
}
