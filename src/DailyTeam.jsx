import { useRef, useEffect, useState } from "react";
import { pipeline } from "./pipeline";
import { schedule, stageName } from "./conductor";
import { Consent } from "./Coach";
import { owner } from "./agents";
import { postingOf, jobPacket } from "./jobPacket";
import { jobFacts } from "./lifecycle";
import { practiceNotes, redact, contextFor } from "./knowledge";
import { parseQuestion } from "./formRules";
import { languages, metricReview } from "./writing";

import { readMeter, modes } from "./taskMeter";
import { saveEdit, sameData } from "./model";
import { policyFor } from "./planRules";

function Prepare({ job, state, observed, mutate, openJob }) {
  const [base, choose] = useState(
    () => localStorage.getItem("journeyBase") || "",
  );
  const [language, select] = useState("跟随岗位");
  const [jd, write] = useState(() => job.journey?.jd || postingOf(job));
  const [message, say] = useState(""),
    [busy, wait] = useState(false);
  const controller = useRef(null);
  useEffect(() => () => controller.current?.abort(), []);
  const policy = policyFor(state.planning, job);
  const obs = observed.get(job.r_agent?.platform_id);
  const facts = jobFacts(job, obs);
  const frozen = jobPacket(state, job).snapshots[0];
  const form = state.applicationForms?.find((f) => f.jobId === job.id);
  const [question, ask] = useState(
    () => form?.rows.find((r) => !r.body.trim())?.prompt || "",
  );
  const ai = job.journey?.ai || {};
  const existing = state.resumes.find((r) => r.id === ai.resumeId);
  const current = job.journey?.jd
    ? job
    : {
        ...job,
        journey: {
          research: "",
          due: "",
          log: [],
          ...job.journey,
          jd: jd.trim(),
        },
      };
  const mode = policy.type === "dream" ? "deep" : readMeter().mode;
  const simple = ["practice", "backup"].includes(policy.type);
  const [goal, setGoal] = useState(simple ? "resume" : "full");
  const receipt =
    facts.receipt ||
    state.mail?.some(
      (m) => m.jobId === job.id && m.actions.some((a) => a.kind === "receipt"),
    );
  const task = facts.submitted ? "practice" : receipt ? "fit" : goal;
  const plan = schedule(current, task, obs, state, undefined, observed, mode);
  const writing = plan.steps.includes("apply");
  const rule =
    writing && question.trim()
      ? form?.rows.find((r) => r.prompt === question.trim()) ||
        parseQuestion(question.trim())
      : null;
  const data = contextFor(state, base, current);
  const coach = plan.steps.includes("practice");
  const notes = coach && practiceNotes(state, current);
  const agents = new Set(plan.steps.map(owner));
  const figures = metricReview(
    [existing?.resume_draft, ai.letter, ai.documents?.[0]?.body].join(" "),
    data.profile,
  );
  const audit = mode === "deep" && plan.steps.includes("prepare");
  async function start() {
    if (controller.current || !plan.steps.length) return;
    const c = new AbortController();
    controller.current = c;
    wait(true);
    say("正在核对岗位…");
    try {
      const workspace =
        current === job
          ? state
          : await mutate((s) => saveEdit(s, "jobs", job, current));
      c.signal.throwIfAborted();
      const j = workspace.jobs.find((r) => r.id === job.id);
      if (
        !sameData(j.journey, current.journey) ||
        j.company !== job.company ||
        j.role !== job.role ||
        j.status !== job.status ||
        !sameData(contextFor(workspace, base, j), data)
      )
        throw Error("岗位或资料已变更，请复核后重试。");
      await pipeline({
        job: j,
        state: workspace,
        base,
        goal: task,
        mode,
        language: language === "跟随岗位" ? "" : language,
        question: rule,
        focus: coach ? language + " · AI 面试，准备限时回答与追问" : "",
        observed: obs,
        observations: observed,
        existing,
        mutate,
        say,
        signal: c.signal,
      });
    } catch (e) {
      say(c.signal.aborted ? "已停止，已完成的草稿保留。" : e.message);
    } finally {
      wait(false);
      controller.current = null;
    }
  }
  return (
    <div className="assistContent">
      {!job.journey?.jd && (
        <label>
          岗位原文（启动时保存到本岗位）
          <textarea
            aria-label="代做岗位原文"
            value={jd}
            disabled={busy}
            onChange={(e) => write(e.target.value)}
          />
        </label>
      )}
      {receipt && !facts.submitted && <small>回执待核实，仅做匹配分析。</small>}
      {!facts.submitted && !receipt && (
        <label>
          准备范围
          <select
            disabled={busy}
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
          >
            <option value="full">完整准备 · 申请与面试</option>
            <option value="resume">快速定制 · 不联网调研</option>
            <option value="practice">只练面试</option>
            <option value="fit">只做匹配</option>
          </select>
        </label>
      )}
      <label>
        材料语言
        <select
          value={language}
          disabled={busy}
          onChange={(e) => select(e.target.value)}
        >
          {languages.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
      </label>
      {writing && (
        <label>
          ES / 网申题目（可选）
          <textarea
            disabled={busy}
            value={question}
            onChange={(e) => ask(e.target.value)}
            placeholder="留空只起草申请动机，可粘贴一道题和字数上限"
          />
        </label>
      )}
      <b>
        {agents.size} 个专业 Agent · {modes[mode]} · 进取型包装
      </b>
      <small>
        {plan.steps.map(stageName).join(" → ") || plan.reason}
        {audit ? " · 交叉复核" : ""}
        {rule ? " · 另存问答草稿" : ""}
      </small>
      {policy.hold && <strong>暂缓期间仅准备草稿，交审需手动解除。</strong>}
      {plan.steps.includes("fit") && (
        <Consent {...{ state, base, choose, job: current, busy, data }} />
      )}
      {coach && (
        <details>
          <summary>面试资料范围</summary>
          <pre>
            {plan.steps.includes("prepare")
              ? "使用本次定制稿"
              : redact(
                  (facts.submitted ? frozen : existing)?.resume_draft ||
                    "无对应简历，仅按岗位练习",
                )}
          </pre>
          {notes && <pre>{notes}</pre>}
        </details>
      )}
      <small>
        使用当前 Codex 额度，按步骤计次，可复用已有结果。
        {plan.steps.includes("research") ? "联网调研只查询企业与岗位。" : ""}
        不发送邮件正文，不代考或投递。
      </small>
      <div className="assistRow">
        {busy ? (
          <button type="button" onClick={() => controller.current?.abort()}>
            停止协作
          </button>
        ) : (
          <button type="button" disabled={!plan.steps.length} onClick={start}>
            帮我准备
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => openJob(job)}>
          查看岗位与审核材料
        </button>
      </div>
      {message && <div role="status">{message}</div>}
      {figures.length > 0 && (
        <small>请核对数字来源 · {figures.join("、")}</small>
      )}
      {[
        ["岗位要求", ai.brief],
        ["匹配证据", ai.evidence],
        ["企业调研", ai.report],
        ["简历草稿", existing?.resume_draft],
        ["申请动机", ai.letter],
        ["最新申请稿", ai.documents?.[0]?.body],
        ["面试练习", ai.prep],
        ["核对清单", ai.checks],
      ].map(
        ([k, v]) =>
          v && (
            <details key={k}>
              <summary>{k} · 已保存</summary>
              <pre>{v}</pre>
            </details>
          ),
      )}
    </div>
  );
}

export default function DailyTeam({ items, focus, ...props }) {
  const [selected, pick] = useState("");
  const seen = new Set();
  const tasks = items.filter((a) => {
    const id = a.row.job?.id || a.row.mail?.id;
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  const job = props.state.jobs.find((j) => j.id === selected);
  if (!tasks.length && !job) return null;
  return (
    <details className="ofAssist dailyTeam">
      <summary>今日建议代做事项 · {tasks.length}</summary>
      <div className="assistContent">
        {job ? (
          <>
            <strong>
              {job.company} · {job.role}
            </strong>
            <Prepare key={job.id} {...props} job={job} />
            <button type="button" onClick={() => pick(null)}>
              返回建议（停止当前协作）
            </button>
          </>
        ) : (
          tasks.map((a) => (
            <button
              type="button"
              key={a.key}
              onClick={() => (a.row.job ? pick(a.row.job.id) : focus.show(a.row.mail))}
            >
              {a.title} · {a.row.job ? "准备材料与面试" : "先关联岗位"}
            </button>
          ))
        )}
      </div>
    </details>
  );
}
