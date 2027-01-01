import { PolicyEditor } from "./PlanPanels";
import { companyKey as key } from "./advance";
import { kitProgress, formFor } from "./kitRules";
import { TeamProgress } from "./PlanningTools";
import { Panel } from "./Assist";
import { jobPacket } from "./jobPacket";
import { hasSubmission } from "./lifecycle";
import { label, applicationDay, safeUrl } from "./model";
import { restrictions } from "./relations";
import { channelName } from "./outcomes";
import { fresh, sources } from "./agentWork";
export function companyHistory(state, job) {
  const rows = state.jobs
    .filter((j) => key(j.company) === key(job.company))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const research = rows
    .filter((j) => !j.is_archived)
    .map((j) => j.journey?.ai)
    .filter(
      (a) =>
        a?.researchedCompany === job.company &&
        a.companyBrief?.trim() &&
        fresh(a),
    )
    .sort((a, b) => Date.parse(b.researchedAt) - Date.parse(a.researchedAt))[0];
  return {
    rows,
    research: research && {
      companyBrief: research.companyBrief,
      sources: research.sources,
      researchedAt: research.researchedAt,
    },
  };
}
function History({ state, job, observed, navigate, mutate, notify }) {
  const { rows, research } = companyHistory(state, job);
  const sent = (j) => hasSubmission(j, observed.get(j.r_agent?.platform_id));
  const count = rows.filter(sent).length;
  const rules = [...new Set(rows.flatMap(restrictions))];
  return (
    <>
      <strong>
        {rows.length} 个岗位记录 · 已投 {count} ·{" "}
        {new Set(rows.map(channelName)).size} 个渠道
      </strong>
      <small>
        按完整名称归组，请核对同名企业。各岗位独立保存，限投规则以原公告为准。
      </small>
      <PolicyEditor key={job.id} {...{job,state,mutate,notify}}/>
      <TeamProgress
        jobs={rows}
        {...{ state, observed, mutate, notify, navigate }}
      />
      {!!count && !sent(job) && <b>已有投递，请先检查重复申请与志愿限制。</b>}
      {rules.map((x) => (
        <div key={x}>{x}</div>
      ))}
      {research ? (
        <details open>
          <summary>
            可复用企业概况 · {research.researchedAt.slice(0, 10)}
          </summary>
          <pre>{research.companyBrief}</pre>
          {sources(research.sources).map((s, i) => (
            <a key={s} href={s} target="_blank" rel="noreferrer">
              {" "}
              [{i + 1}] {new URL(s).hostname}{" "}
            </a>
          ))}
        </details>
      ) : (
        <small>暂无 7 天内可复用的通用概况。岗位研究保留在各自的档案里。</small>
      )}
      {rows.map((j) => {
        const p = jobPacket(state, j);
        const a = j.journey?.ai;
        const files = j.submission?.files || [];
        const route = encodeURIComponent(j.id);
        const f =
          state.applicationForms?.find((x) => x.jobId === j.id) || formFor(j);
        const { done, total } = kitProgress(j, f);
        const cv =
          p.snapshots[0] ||
          state.resumes.find(
            (x) => x.id === (f.resumeId || j.desk?.resumeId || a?.resumeId),
          );

        return (
          <details key={j.id}>
            <summary>
              {channelName(j)} · {j.role} · {label(j.status)}{" "}
              {j.is_archived ? " · 已归档" : " · 申请包 " + done + "/" + total}
            </summary>
            <div className="assistContent">
              <b>
                {applicationDay(j) || "未记录投递日期"} ·{" "}
                {j.next_action ||
                  (j.is_archived
                    ? "已归档"
                    : sent(j)
                      ? "核对进度与邮件"
                      : "核对材料与申请限制")}
              </b>
              <div>
                快照 · {p.snapshots.map((r) => r.name).join("、") || "未关联"}
                　附件 · {files.map((f) => f.name).join("、") || "无"}
              </div>
              <div>
                简历草稿 {p.drafts.length} · 申请稿 {a?.documents?.length || 0}{" "}
                · 邮件 {p.mail.length} · 面试 {p.rounds.length}
              </div>
              <div>关联简历 · {cv?.name || "待核对"}</div>
              {j.journey?.research && (
                <details>
                  <summary>我的研究笔记</summary>
                  <pre>{j.journey.research}</pre>
                </details>
              )}
              {f.rows.map((r, i) => (
                <details key={i}>
                  <summary>{r.prompt}</summary>
                  <pre>{r.body || "待填写"}</pre>
                </details>
              ))}
              <button
                type="button"
                onClick={() => navigate("journey/" + route + "/pack")}
              >
                查看申请包
              </button>
              {p.mail.slice(0, 3).map((m) => (
                <div key={m.id}>{m.subject}</div>
              ))}
              {p.rounds.map((n) => (
                <button
                  type="button"
                  key={n.id}
                  onClick={() =>
                    navigate(
                      "interview/" + route + "/" + encodeURIComponent(n.id),
                    )
                  }
                >
                  {n.round || "查看面试记录"}
                </button>
              ))}
              {a?.report && (
                <details>
                  <summary>
                    岗位研究 · {a.researchedAt?.slice(0, 10)}{" "}
                    {fresh(a) ? "" : " · 需更新"}
                  </summary>
                  <pre>{a.report}</pre>
                  {a.sources}
                </details>
              )}
              <div className="assistRow">
                {j.id !== job.id && (
                  <button
                    type="button"
                    onClick={() => navigate("journey/" + route)}
                  >
                    查看岗位与投递留档
                  </button>
                )}
                {safeUrl(j.job_link) && (
                  <a href={j.job_link} target="_blank" rel="noreferrer">
                    招聘原文
                  </a>
                )}
              </div>
            </div>
          </details>
        );
      })}
    </>
  );
}
export default function CompanyDossier(props) {
  return (
    <Panel label="企业档案 · 跨平台投递与调研">
      <History {...props} />
    </Panel>
  );
}
