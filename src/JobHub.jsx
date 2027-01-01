import ApplicationKit from "./ApplicationKit.jsx";
import CompanyDossier from "./CompanyDossier";
import {FlightCheck} from "./DecisionTools";
import RelatedJobs from "./RelatedJobs";
import { useMemo, useState } from "react";
import { dispatchAgent } from "./agentWork";
import { candidate as profileFor, Consent, updateAI } from "./Coach";
import { ResumeFile } from "./ApplyDesk";
import { SubmissionView } from "./Submission";
import { assess, channel, dayCN, indexJobs, recommend } from "./deskRules";
import { jobFacts, hasSubmission, localTime } from "./lifecycle";
import { actionTitle } from "./mail";
import { stages } from "./channels";
import { newResume, upsert, safeUrl, applicationDay, sameData } from "./model";
import { queueRow } from "./queueRules";
import {
  adviceLabels,
  jobPacket,
  postingOf,
  confirmVersion,
} from "./jobPacket";
import "./jobHub.css";

const brief = (value) =>
  typeof value === "string" ? value.trim().slice(0, 180) : "";
const signals = (values) =>
  Array.isArray(values)
    ? values
        .filter((x) => typeof x === "string")
        .slice(0, 3)
        .join("、")
    : "";
const date = (value) => new Date(value).toLocaleString();
function Section({ label, children }) {
  const [show, set] = useState(false);
  return (
    <details onToggle={(e) => set(e.currentTarget.open)}>
      <summary>{label}</summary>
      {show && children}
    </details>
  );
}
export function JobPacket({ job: j, state, current, openRound, packet = jobPacket(state, j) }) {
  const { snapshots, copies, mail, rounds } = packet;
  const previous = rounds.filter((n) => n.id !== current);
  const ai = j.journey?.ai;
  return (
    <div className="jobPacket">
      <Section label="岗位原文与企业研究">
        <h4>岗位描述</h4>
        <p>{postingOf(j) || "暂未保存原文"}</p>
        {j.notes && j.notes !== postingOf(j) && <p>岗位备注 · {j.notes}</p>}
        {j.journey?.research && <p>调研笔记 · {j.journey.research}</p>}
        {ai?.report && (
          <>
            <h4>AI 企业研究</h4>
            <p>{ai.report}</p>
            <p>{ai.sources}</p>
          </>
        )}
      </Section>
      <Section label="投递留档与申请答案">
        {snapshots.map((r) => (
          <div key={r.id}>
            <b>投递快照 · {r.name}</b>
            <ResumeFile r={r} />
          </div>
        ))}
        {j.desk?.receipt && <p>回执 · {j.desk.receipt}</p>}
        <SubmissionView job={j} />
        {!snapshots.length && !j.submission?.files.length && (
          <p>没有关联的投递文件。</p>
        )}
        {copies.map((r) => (
          <div key={r.id}>
            <b>
              手动快照 · {r.name} · {date(r.captured_at)}
            </b>
            <ResumeFile r={r} />
          </div>
        ))}
        <SubmissionView job={j} draft />
        {ai?.letter && (
          <p>
            AI 动机草稿 · 未确认提交
            <br />
            {ai.letter}
          </p>
        )}
      </Section>
      <Section label={"关联邮件 · " + mail.length}>
        {!mail.length && <p>还没有关联邮件。</p>}
        {mail.map((m) => (
          <details key={m.id}>
            <summary>{m.subject}</summary>
            <small>
              {m.from} · {m.receivedAt && date(m.receivedAt)}
            </small>
            {m.actions.map((a, i) => (
              <p key={i}>
                {actionTitle(a,m)} · {a.at || "时间待定"} {a.uncertain && "待核对"}{" "}
                {a.done && "已处理"}
                <br />
                {a.evidence}
              </p>
            ))}
            <p>{m.body}</p>
          </details>
        ))}
      </Section>
      <Section label={"历轮面试 · " + previous.length}>
        {previous.map((n) => (
          <details key={n.id}>
            <summary>
              {n.round || "面试记录"} · {date(n.updated)}
            </summary>
            {Object.entries({
              intro: "自我介绍",
              example: "项目",
              questions: "问题",
              feedback: "反馈",
              improve: "下轮改进",
            }).map(
              ([k, label]) =>
                n[k] && (
                  <p key={k}>
                    {label} · {n[k]}
                  </p>
                ),
            )}
            {openRound && (
              <button onClick={() => openRound(n.id)}>复盘本轮</button>
            )}
          </details>
        ))}
        {j.journey?.log
          .filter((entry) => entry.note.includes("面试"))
          .map((entry, i) => (
            <p key={i}>
              {date(entry.at)} · {entry.note}
            </p>
          ))}
        {ai?.turns?.map((t, i) => (
          <p key={i}>
            模拟练习 · {t.round}
            <br />
            {t.question}
            <br />
            {t.answer}
            <br />
            {t.feedback}
          </p>
        ))}
        {!previous.length && <p>暂无其他轮次的复盘记录。</p>}
      </Section>
    </div>
  );
}
function VersionLink({ state, job, mutate, notify }) {
  const [id, pick] = useState("");
  if (job.desk?.snapshotId || !hasSubmission(job) || job.is_archived)
    return null;
  const choices = state.resumes.filter(
    (r) => r.captured_at && (!r.job_id || r.job_id === job.id),
  );
  async function save(version) {
    try {
      await mutate((s) => confirmVersion(s, job, version));
      notify(version ? "已记录实际投递版本" : "已取消版本归属，留档仍可查看");
    } catch (e) {
      notify(e.message, true);
    }
  }
  return (
    <details className="p2">
      <summary>核对实际投递的简历版本</summary>
      <p>
        仅在确认这就是当时提交的版本时关联。关联后用于简历效果分析，不修改投递状态。
      </p>
      {job.confirmedSnapshotId && (
        <button onClick={() => save("")}>取消版本归属</button>
      )}
      {choices.length ? (
        <div className="p2row">
          <select
            aria-label="实际投递简历快照"
            value={id}
            onChange={(e) => pick(e.target.value)}
          >
            <option value="">选择本岗位或通用快照</option>
            {choices.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} · {date(r.captured_at)}
              </option>
            ))}
          </select>
          <button disabled={!id} onClick={() => save(id)}>
            确认实际投递版本
          </button>
        </div>
      ) : (
        <p>暂无可关联的只读快照。无法确认时保留版本未知。</p>
      )}
    </details>
  );
}
export default function JobHub({
  job: j,
  state,
  observed,
  editJob,
  setResumeId,
  mutate,
  notify,
  navigate,
  base,
  choose,
  busy,
}) {
  const jd = postingOf(j);
  const [text, setText] = useState(jd);
  const [saving, lock] = useState(false);
  const ai = j.journey?.ai || {};
  const latest = j.journey?.log.at(-1);
  const submitted = applicationDay(j);
  const obs = observed.get(j.r_agent?.platform_id);
  const clock = localTime(Date.now());
  const info = useMemo(() => jobFacts(j, obs), [j, obs]);
  const desk = useMemo(
    () => (channel(j) ? assess(j, indexJobs(state)) : null),
    [state.jobs, state.library, j, dayCN(), j.direct_cutoff_time ? clock : clock.slice(0, 10)],
  );
  const row = useMemo(
    () => queueRow(j, desk, obs, clock, state.guopinExclusions, info),
    [j, desk, obs, clock, state.guopinExclusions, info],
  );
  const active = info.candidate;
  const packet = useMemo(
    () => jobPacket(state, j),
    [j, state.resumes, state.deskResumes, state.mail, state.interviewNotes],
  );
  const { drafts, rounds } = packet;
  const best = useMemo(
    () =>
      recommend(
        { ...j, linkedin_jd: jd },
        state.resumes.filter((r) => !r.captured_at),
      ).find((x) => x.eligible)?.r,
    [j, jd, state.resumes],
  );
  const agent = j.r_agent?.analysis;
  const grade = desk?.fit?.grade || agent?.grade;
  const technical = {
    proceed: "直接经验",
    review: "相邻领域",
    skip: "跨领域迁移",
  }[ai.decision];
  const pending = [
    !jd && "岗位原文",
    !best && "适用简历",
    !j.job_link && "申请入口",
    row.bucket === "材料待准备" && "申请材料",
    row.bucket === "需要核实" && "条件核对",
  ].filter(Boolean);
  const resume = (id) => {
    setResumeId(id);
    navigate("resumes");
  };
  const round = (id) =>
    navigate(
      "interview/" + encodeURIComponent(j.id) + "/" + encodeURIComponent(id),
    );
  async function save(fn) {
    lock(true);
    try {
      await fn();
    } catch (e) {
      notify(e.message, true);
    } finally {
      lock(false);
    }
  }
  function enable() {
    return save(() =>
      mutate((s) => {
        const current = s.jobs.find((x) => x.id === j.id);
        if (
          !current ||
          current.journey ||
          current.is_archived ||
          current.updated_at !== j.updated_at
        )
          throw Error("岗位已变更，请重新核对");
        return upsert(s, "jobs", {
          ...current,
          journey: { jd: text.trim(), research: "", due: "", log: [] },
        });
      }),
    );
  }
  function refresh() {
    return save(async () => {
      const profile = profileFor(state, base, j);
      if (!profile) throw Error("请先选择有正文的基础简历或补充个人素材。");
      const result = await dispatchAgent("fit", {
        company: j.company,
        role: j.role,
        jd: j.journey.jd.slice(0, 18000),
        profile,
      });
      if (
        !Object.hasOwn(adviceLabels, result.recommendation) ||
        !["proceed", "review", "skip"].includes(result.decision) ||
        ![result.evidence, result.strength, result.risk, result.nextStep].every(
          (x) => typeof x === "string" && x.trim(),
        )
      )
        throw Error("建议不完整，已保留原结果。");
      const {
        decision,
        recommendation,
        evidence,
        gaps,
        strength,
        risk,
        nextStep,
      } = result;
      await updateAI(
        mutate,
        j,
        { decision, recommendation, evidence, gaps, strength, risk, nextStep,
          inputs: Object.fromEntries(Object.entries(j.journey.ai?.inputs || {}).filter(([k])=>k!=="fit")) },
        "人岗匹配 Agent · 更新投递建议",
        undefined,
        (s,record)=>{
          if(!sameData(record.journey.ai,j.journey.ai) || profileFor(s,base,record)!==profile)
            throw Error("资料或岗位建议已更新，请重新核对。");
        },
      );
      notify("建议已更新，其他阶段报告保持原样。");
    });
  }
  return (
    <section className="jobHub">
      <div className="flowRow">
        <h2>
          {j.company} · {j.role}
        </h2>
        <button onClick={() => editJob(j)}>编辑岗位</button>
        {row.page && (
          <button
            onClick={() =>
              navigate(row.page + "/queue/" + encodeURIComponent(j.id))
            }
          >
            打开{row.source}
          </button>
        )}
        {(!j.journey || j.is_archived) && safeUrl(j.job_link) && (
          <a target="_blank" rel="noreferrer" href={safeUrl(j.job_link)}>
            岗位链接 ↗
          </a>
        )}
      </div>
      <small>
        {[
          row.source,
          j.location,
          stages[j.status] || j.status,
          submitted && "投递 " + submitted,
          j.deadline && "截止 " + j.deadline,
          typeof grade === "string" && "平台评级 " + grade,
        ]
          .filter(Boolean)
          .join(" · ")}
      </small>
      {latest && <p className="jobLatest">最近进展 · {latest.note}　<small>{date(latest.at)}</small></p>}
      <div className="decisionCard">
        <strong>
          {j.is_archived
            ? "已归档"
            : active
              ? row.bucket
              : info.submitted
                ? "已有投递记录"
                : "流程已结束"}
        </strong>
        {active && ["可以投递", "优先投递"].includes(row.bucket) && (
          <span>　{row.reason}</span>
        )}
        {active && ai.recommendation && (
          <p>
            AI 建议 · {adviceLabels[ai.recommendation]}
            {["暂缓", "不考虑", "需要核实", "材料待准备"].includes(
              row.bucket,
            ) && "（请先处理当前限制）"}
          </p>
        )}
        <dl>
          <div>
            <dt>技术匹配与证据{technical && " · " + technical}</dt>
            <dd>
              {brief(ai.strength) ||
                brief(ai.evidence) ||
                brief(desk?.rating?.fit) ||
                brief(desk?.rating?.match) ||
                brief(signals(agent?.reasons)) ||
                "暂无匹配证据"}
            </dd>
          </div>
          <div>
            <dt>主要风险</dt>
            <dd>
              {brief(ai.risk) ||
                brief(ai.gaps) ||
                brief(desk?.rating?.gap) ||
                brief(signals(agent?.risks)) ||
                brief(desk?.rating?.reason) ||
                j.direct_question ||
                "暂未评估硬性要求"}
            </dd>
          </div>
          {active && (
            <>
              <div>
                <dt>推荐简历</dt>
                <dd>
                  {best ? (
                    <button onClick={() => resume(best.id)}>{best.name}</button>
                  ) : (
                    "暂无符合岗位和语言的版本"
                  )}
                </dd>
              </div>
              <div>
                <dt>准备工作</dt>
                <dd>
                  {pending.length
                    ? pending.length + " 项待查 · " + pending.join("、")
                    : "核对最终版本与回执"}
                </dd>
              </div>
            </>
          )}
        </dl>
        <p>
          下一步 ·{" "}
          {active
            ? !["可以投递", "优先投递"].includes(row.bucket)
              ? row.reason
              : ["pass", "verify"].includes(ai.recommendation)
                ? ai.risk || "核对 AI 提示的限制"
                : ai.nextStep || j.next_action || "核对材料后投递"
            : j.next_action || rounds[0]?.improve || "查看留档与面试记录"}
        </p>
        {j.journey && !j.is_archived && active && (
          <details>
            <summary>更新 AI 投递建议</summary>
            <Consent job={j} {...{ state, base, choose, busy }} />
            <p>仅重新分析岗位匹配。保留简历和其他报告。</p>
            <button
              disabled={busy || saving || !j.journey.jd.trim()}
              onClick={refresh}
            >
              {saving ? "正在分析…" : "确认调用 AI"}
            </button>
          </details>
        )}
      </div>
      <ApplicationKit job={j} observations={observed} observed={obs} {...{state,mutate,notify}}/>
      <div className="flowRow">
        <button className={active?undefined:"go"} onClick={() => round("new")}>
          准备下一轮面试
        </button>
        {rounds.length > 0 && (
          <button onClick={() => round(rounds[0].id)}>最近一次复盘</button>
        )}
        {drafts.map((r) => (
          <button key={r.id} onClick={() => resume(r.id)}>
            岗位简历 · {r.name}
          </button>
        ))}
        {!drafts.length && !j.is_archived && (
          <button
            disabled={saving}
            onClick={() =>
              save(async () => {
                const r = { ...newResume(j), job_description: jd };
                await mutate((s) => upsert(s, "resumes", r));
                resume(r.id);
              })
            }
          >
            创建岗位简历
          </button>
        )}
      </div>
      {active&&<FlightCheck key={j.id} job={j} state={state}/>}
      <CompanyDossier job={j} {...{state,observed,navigate,mutate,notify}}/>
      <JobPacket state={state} packet={packet} job={j} openRound={round} />
      <VersionLink state={state} job={j} mutate={mutate} notify={notify} />
      <RelatedJobs job={j} {...{ state, observed, mutate, notify, navigate, desk }} />
      <Section label="岗位历史与状态变化">
        {submitted && <p>投递日期 · {submitted}</p>}
        {j.requested_at && <p>首次核实应募 · {date(j.requested_at)}</p>}
        {[...j.events.map(e => ({ at: e.at, note: stages[e.status] || e.status })),
          ...(j.journey?.log || [])].sort((a,b) => Date.parse(b.at) - Date.parse(a.at)).map((entry, i) => (
          <p key={i}><small>{date(entry.at)}</small>　{entry.note}</p>
        ))}
        <small>创建于 {date(j.created_at)}</small>
      </Section>
      {!j.journey && !j.is_archived && (
        <details>
          <summary>启用求职全流程</summary>
          <p>
            为当前岗位补充
            JD，已有记录和平台状态保持不变。启用后可自行启动分析。
          </p>
          <textarea
            aria-label="流程岗位描述"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button disabled={!text.trim() || saving || busy} onClick={enable}>
            保存并启用流程
          </button>
        </details>
      )}
    </section>
  );
}
