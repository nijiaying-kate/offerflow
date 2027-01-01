import { useMemo, useState } from "react";
import {
  relationships,
  linkJobs,
  markSameJob,
  restrictions,
} from "./relations";
import { label } from "./model";
export default function RelatedJobs({
  state,
  job,
  observed,
  navigate,
  mutate,
  notify,
  desk,
}) {
  const related = useMemo(
    () => relationships(state, observed).forJob(job),
    [state.jobs, state.jobPairs, state.sameJobPairs, job, observed],
  );
  const [limit, more] = useState(6);
  const notes = restrictions(job);
  const dup = related.filter((r) => r.similar && r.submitted);
  const sent = related.filter((r) => r.submitted);
  async function confirmSame(row) {
    try {
      await mutate((s) => markSameJob(s, job.id, row.job.id, !row.same));
      notify(row.same ? "已取消同岗标记" : "已标为同一岗位，仅用于统计去重");
    } catch (e) {
      notify(e.message, true);
    }
  }
  async function toggle(row) {
    try {
      await mutate((s) => linkJobs(s, job.id, row.job.id, !row.linked));
      notify(row.linked ? "已解除关联" : "已关联，保留各平台独立记录");
    } catch (e) {
      notify(e.message, true);
    }
  }
  if (!related.length && !notes.length && !desk?.limit) return null;
  return (
    <div className="p2">
      {dup.length > 0 && (
        <strong className="p2warn">
          请先核对重复投递 · {dup[0].source} 已有相似岗位的投递记录
        </strong>
      )}
      {desk?.limit && (
        <p>
          本批次名额 · 已使用 {desk.used} / {desk.limit}
        </p>
      )}
      {notes.map((note) => (
        <p key={note}>申请限制 · {note}</p>
      ))}
      {related.length > 0 && (
        <details>
          <summary>
            同公司与关联岗位 · {related.length} 个，其中已投 {sent.length} 个
          </summary>
          <small>
            关联后可将跨平台的同一职位标为同岗。仅标为同岗的记录参与统计去重，各平台状态和投递记录独立保留。
          </small>
          {related.slice(0, limit).map((row) => (
            <div className="p2row" key={row.job.id}>
              <div>
                <strong>
                  {row.linked
                    ? "已关联"
                    : row.similar
                      ? "可能是同一岗位"
                      : "同公司"}{" "}
                  · {row.job.role}
                </strong>
                <small>
                  {row.source} · {row.job.company} · {label(row.job.status)}{" "}
                  {row.job.is_archived && " · 已归档"}{" "}
                  {row.submitted && " · 有投递记录"}
                </small>
                {restrictions(row.job).map((n) => (
                  <small key={n}>{n}</small>
                ))}
              </div>
              <button
                onClick={() =>
                  navigate("journey/" + encodeURIComponent(row.job.id))
                }
              >
                查看详情
              </button>
              {row.linked && (
                <button onClick={() => confirmSame(row)}>
                  {row.same ? "取消同岗标记" : "标为同一岗位"}
                </button>
              )}
              <button onClick={() => toggle(row)}>
                {row.linked ? "解除关联" : "关联岗位"}
              </button>
            </div>
          ))}
          {related.length > limit && (
            <button onClick={() => more(limit + 10)}>查看更多岗位</button>
          )}
        </details>
      )}
    </div>
  );
}
