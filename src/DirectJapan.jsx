import { PlatformActions } from "./PlatformActions";
import {QueueFocus,useQueueTarget} from "./QueueFocus";
import { useMemo, useState } from "react";
import { Archive, ArchiveRestore, ChevronDown, Plus, Star } from "lucide-react";
import { Button, ExternalLink, IconButton, SearchBox } from "./components";
import { stages, urgency } from "./channels";
import {
  japanRows,
  officialLink,
  deadlineText,
  hiringText,
  hiringTypes,
} from "./directChannels";
import { norm } from "./linkedinJobs";
import { newJob, upsert } from "./model";
import { SubmissionView } from "./Submission";
import DirectBatch from "./DirectBatch.jsx";
import "./directJapan.css";

const isFavorite = ({ job, queue }) => queue !== "archive" && job.direct_favorite;

// Optional local note headings keep the planning view separate from application status.
const waveLabels = { practice: "第一批", target: "第二批" };

function planFor({ job, queue }) {
  if (job.direct_hiring !== "graduate" || ["archive", "sent", "receipt"].includes(queue))
    return null;
  const match = /^【(第一批|第二批)】([^\n]*)/.exec(job.notes || "");
  if (!match) return null;
  const [, label, summary] = match;
  return { label, summary: summary.trim() };
}

export default function DirectJapan({ openJob, state, open, mutate, notify, goResume }) {
  const target=useQueueTarget(state.jobs);
  const [filter, select] = useState("all");
  const [hiring, chooseHiring] = useState("");
  const [query, search] = useState("");
  const rows = useMemo(() => japanRows(state.jobs), [state.jobs]);
  const term = norm(query);
  const matches = rows.filter(
    ({ job, text }) =>
      (!target || target.id===job.id) && text.includes(term) &&
      (!hiring ||
        job.direct_hiring === hiring ||
        (job.direct_hiring === "both" &&
          ["graduate", "experienced"].includes(hiring))),
  );
  const byGroup = (key) =>
    matches.filter((row) => {
      if (key === "all") return row.queue !== "archive";
      if (key === "favorites") return isFavorite(row);
      if (waveLabels[key]) return planFor(row)?.label === waveLabels[key];
      return row.queue === key;
    });
  const visible = byGroup(filter);
  const groups = { all: "全部", review: "待审", favorites: "收藏", sent: "已投递" };
  if (waveLabels[filter] || rows.some(planFor)) Object.assign(groups, waveLabels);
  if (filter === "archive" || rows.some((r) => r.queue === "archive")) {
    groups.archive = "已归档";
  }

  async function toggleFlag(job, field) {
    try {
      await mutate((s) => {
        const current = s.jobs.find((j) => j.id === job.id);
        if (!current || current.updated_at !== job.updated_at || current[field] !== job[field])
          throw Error("岗位已变化，请重新核对");
        return upsert(s, "jobs", { ...current, [field]: !current[field] });
      });
      if (field === "is_archived") {
        notify(job.is_archived ? "已恢复到当前岗位" : "已归档，可在已归档中恢复");
      } else notify(job.direct_favorite ? "已取消本地收藏" : "已在本地收藏");
    } catch (e) {
      notify(e.message, true);
    }
  }

  return (
    <div className="jpDirect">
      <header>
        <div>
          <h1>日本官网投递</h1>
          <p>待审只列需要你决定的新问题。所有申请填好后，都等你确认再提交。</p>
        </div>
        <DirectBatch state={state} mutate={mutate} notify={notify} />
        <Button
          icon={Plus}
          variant="primary"
          onClick={() =>
            open(
              "jobs",
              newJob({
                source: "公司官网",
                direct_country: "JP",
                status: "to_review",
              }),
            )
          }
        >
          添加企业
        </Button>
      </header>
      <QueueFocus target={target}/>
      <div className="jpControls">
        <div role="group" aria-label="官网岗位筛选">
          {Object.entries(groups).map(([key, label]) => (
            <button
              key={key}
              aria-pressed={filter === key}
              onClick={() => select(key)}
            >
              {key === "favorites" && <Star size={14} aria-hidden="true" />}
              {label} <b>{byGroup(key).length}</b>
            </button>
          ))}
        </div>
        <select
          aria-label="按招聘类型筛选"
          value={hiring}
          onChange={(e) => chooseHiring(e.target.value)}
        >
          <option value="">全部招聘类型</option>
          {Object.entries(hiringTypes).map(([id, title]) => (
            <option value={id} key={id}>
              {title}
            </option>
          ))}
        </select>
        <SearchBox
          value={query}
          onChange={search}
          placeholder="搜索企业、岗位或备注"
        />
      </div>
      <section aria-label="日本官网岗位">
        <div className="jpRow jpHead" aria-hidden="true">
          <span>企业 / 岗位</span>
          <span>招聘类型</span>
          <span>申请截止日期</span>
          <span>进度</span>
          <span>下一步</span>
          <span>申请入口</span>
          <span>操作</span>
        </div>
        {visible.map((row) => {
          const { job: j, queue } = row;
          const plan = planFor(row);
          const resumes = state.resumes.filter((r) => r.job_id === j.id);
          const link = officialLink(j);
          const status = ({
            review: "待审",
            ready: "等你确认",
            receipt: "核对中",
            pending: j.registering ? stages.registering : "跟进中",
          })[queue] || stages[j.status];
          return (
            <article key={j.id}>
              <div className="jpRow">
                <div className="jpIdentity">
                  {!j.is_archived && (
                    <IconButton
                      className="icon-button jpStar"
                      icon={Star}
                      title={j.direct_favorite ? "取消收藏" : "收藏岗位"}
                      aria-label={`收藏 ${j.company} · ${j.role}`}
                      aria-pressed={!!j.direct_favorite}
                      onClick={() => toggleFlag(j, "direct_favorite")}
                    />
                  )}
                  <div className="jpRole">
                    <strong>{j.company}</strong>
                    <span>{j.role}</span>
                    <PlatformActions job={j} {...{openJob, mutate, notify}} />
                    {plan && (
                      <small className="jpWave" data-wave={plan.label}>
                        <b>{plan.label}</b>{plan.summary}
                      </small>
                    )}
                  </div>
                </div>
                <div className="jpHiring">
                  <strong>{hiringText(j)}</strong>
                  {j.direct_cohort && <small>{j.direct_cohort}</small>}
                </div>
                <div className="jpDeadline">
                  <strong className={urgency(j.deadline)}>
                    {deadlineText(j)}
                  </strong>
                  {j.direct_checked && <small>{j.direct_checked} 核查</small>}
                </div>
                <div className="jpStage">
                  <span data-group={queue} className={["archive","receipt"].includes(queue) ? "" : "status-" + j.status}>
                    {status}
                  </span>
                </div>
                <div className="jpNext">
                  {queue === "receipt" && <strong>提交结果未确认，请勿重投。 </strong>}
                  {queue === "review" ? j.direct_question : j.next_action || "—"}
                </div>
                <div className="jpLink">
                  {link ? (
                    <ExternalLink url={link}>官网</ExternalLink>
                  ) : (
                    <small>待补链接</small>
                  )}
                  <small>
                    {j.direct_linkedin === "applied"
                      ? "LinkedIn 已投"
                      : j.direct_linkedin === "not_applied"
                        ? "LinkedIn 未投"
                        : "LinkedIn 未核实"}
                  </small>
                </div>
                <div className="jpOps">
                  <button
                    onClick={() => open("jobs", { ...j, direct_country: "JP" })}
                    aria-label={"编辑 " + j.company}
                  >
                    编辑
                  </button>
                  <IconButton
                    icon={j.is_archived ? ArchiveRestore : Archive}
                    title={(j.is_archived ? "恢复 " : "归档 ") + j.company}
                    onClick={() => toggleFlag(j, "is_archived")}
                  />
                </div>
              </div>
              <SubmissionView job={j} />
              {!j.submission && <SubmissionView job={j} draft />}
              <details>
                <summary>
                  <ChevronDown size={14} />
                  筛选依据与申请材料
                  {resumes.length > 0 ? " · " + resumes.length + " 份简历" : ""}
                </summary>
                <div>
                  <strong>
                    {j.location || "日本"} · {status} · {j.source}
                  </strong>
                  <p>{j.notes || "暂无备注，可在编辑中补充申请材料。"}</p>
                  {resumes.map((r) => (
                    <Button key={r.id} onClick={() => goResume(r.id)}>
                      {r.name}
                    </Button>
                  ))}
                </div>
              </details>
            </article>
          );
        })}
        {!visible.length && (
          <div className="jpEmpty">
            {filter === "favorites" && !rows.some(isFavorite)
              ? "还没有收藏的岗位。点击企业名称旁的星星即可收藏。"
              : query || hiring
                ? "没有匹配的记录"
                : filter === "all"
                  ? "暂无日本官网岗位，点击「添加企业」开始记录。"
                  : "此分组暂无岗位"}
          </div>
        )}
      </section>
    </div>
  );
}
