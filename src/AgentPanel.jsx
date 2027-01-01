import { metricReview } from "./writing";
import { useMemo } from "react";
import { agents, owner } from "./agents";
import { needsEvidence } from "./journeyStages";
import { stageName } from "./conductor";
import {
  fresh,
  sources,
  reviewApplication,
  interviewReview,
} from "./agentWork";
import { adviceLabels } from "./jobPacket";
import { localTime } from "./lifecycle";

export default function AgentPanel({
  job,
  state,
  plan,
  observed,
  observations,
  resume,
  busy,
  msg,
  current,
  profile,
  language,
}) {
  const ai = job.journey.ai || {};
  const clock = localTime(Date.now());
  const { warnings, mail, submitted, snapshot } = useMemo(
    () =>
      reviewApplication(state, job, resume, observations, observed, language),
    [state, job, resume, observations, observed, language],
  );
  const { invites, conflicts } = useMemo(
    () => interviewReview(state, job, clock),
    [state.mail, job, clock],
  );
  const active = new Set(plan.steps.map(owner));
  const preparing = plan.steps.includes("apply") || !!ai.checks;
  const notes = [...conflicts];
  const figures = metricReview(
    [resume?.resume_draft, ai.letter].join(" "),
    profile,
  );
  if (figures.length)
    notes.push(
      "在当前证据中未找到相同数字，请核对口径 · " + figures.join("、"),
    );
  if (ai.report && !fresh(ai))
    notes.push("调研已过期或来源未确认，可重新执行企业研究。");
  if ((ai.retrieval && !current) || needsEvidence(ai, resume))
    notes.push("请核对简历原文与引用来源");
  if (preparing || submitted || invites.length) notes.push(...warnings);
  const summary = {
    discovery: [
      job.source || "手动添加",
      job.deadline && "截止 " + job.deadline,
      ai.brief ? "已有岗位摘要" : "提取原文要求",
    ],
    research: [
      fresh(ai)
        ? sources(ai.sources).length + " 个调研来源 · 7 天内"
        : ai.report
          ? "历史调研待更新"
          : "查阅公开资料",
    ],
    match: [
      adviceLabels[ai.recommendation] ||
        (ai.evidence ? "已有匹配证据" : "核对岗位与经历"),
      ai.strategy && "已有定位建议",
    ],
    resume: [
      resume ? resume.name : "按匹配证据起草",
      resume &&
        (current ? (ai.citations?.length || 0) + " 条引用" : "请复核来源"),
    ],
    application: [
      submitted
        ? "已有投递记录"
        : ai.checks
          ? "清单待确认"
          : "核对附件与投递记录",
      mail && mail + " 封关联邮件",
      ...invites,
    ],
    coach: [
      submitted && (snapshot?.resume_draft ? "使用投递快照" : "缺少投递快照"),
      ai.prep ? "已有练习题" : "准备模拟问答",
      ai.turns?.length && ai.turns.length + " 次点评",
    ],
  };
  return (
    <details className="agentPanel">
      <summary>
        专业 Agent 协作 · 本次计划 {active.size} / 6
        {notes.length ? " · " + notes.length + " 项待核对" : ""}
      </summary>
      {Object.entries(agents).map(([id, agent]) => {
        const tasks = plan.steps.filter((k) => owner(k) === agent);
        const working =
          busy && tasks.some((k) => msg?.startsWith(stageName(k)));
        return (
          <div className="agentRow" key={id}>
            <strong>{agent.name}</strong>
            <span>{summary[id].filter(Boolean).join(" · ")}</span>
            <small data-active={!!tasks.length}>
              {working
                ? "处理中"
                : tasks.length
                  ? tasks.map(stageName).join(" / ")
                  : "本次不调用"}
            </small>
          </div>
        );
      })}
      {notes.length > 0 && (
        <ul>
          {notes.map((note, i) => (
            <li key={i}>{note}</li>
          ))}
        </ul>
      )}
      {(invites.length > 0 || mail > 0) && <a href="#mail">核对邮件与日程</a>}
      <p>
        仅执行列出的任务。已有结果可能来自之前的计划，输入变化时会重新核对。提交申请和回信由你确认。
      </p>
    </details>
  );
}
