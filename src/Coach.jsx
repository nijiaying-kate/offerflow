import { TaskCenter, useMeter } from "./TaskCenter";
import { languages } from "./writing";
import { ApplicationWriter } from "./ApplicationWriter";
import { dispatchAgent, fresh, sources } from "./agentWork";
import AgentPanel from "./AgentPanel";
import { adviceLabels, jobPacket } from "./jobPacket";
import { stages as names, stageOutputs, needsEvidence } from "./journeyStages";
import { ReportText } from "./ReportText";
import { contextFor, practiceNotes, redact } from "./knowledge";
import { schedule, stageName, goals, stamp } from "./conductor";
import { hasSubmission } from "./lifecycle";
import "./memory.css";
import React, { useState, useMemo, useEffect } from "react";
import { sameData } from "./model";
import { pipeline, updateAI, researchKey } from "./pipeline";
export { candidate, pipeline, updateAI } from "./pipeline";
export function GoalSelect({ goal, setGoal, busy }) {
  return (
    <label className="dispatchGoal">
      主控 Agent
      <select
        aria-label="主控目标"
        value={goal}
        disabled={busy}
        onChange={(e) => setGoal(e.target.value)}
      >
        {Object.entries(goals).map(([key, name]) => (
          <option value={key} key={key}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
function Controller({
  job,
  state,
  base,
  choose,
  goal,
  setGoal,
  observed,
  observations,
  msg,
  language,
  setLanguage,
  focus,
  setFocus,
  run,
  mutate,
  launch,
  busy,
  stop,
}) {
  const ai = job.journey.ai || {};
  const meter = useMeter();
  const plan = useMemo(
    () =>
      schedule(job, goal, observed, state, undefined, observations, meter.mode),
    [
      job,
      goal,
      observed,
      observations,
      meter.mode,
      state.jobs,
      state.jobPairs,
      state.mail,
      state.memory,
      state.library,
      state.guopinExclusions,
      Math.floor(Date.now() / 60000),
    ],
  );
  const sent = hasSubmission(job, observed);
  const onlyPractice =
    plan.steps.includes("practice") && !plan.steps.includes("fit");
  const data = useMemo(
    () => contextFor(state, base, job),
    [state.materials, state.resumes, state.library, state.memory, base, job],
  );
  const [verified, setVerified] = useState(null);
  useEffect(() => {
    let live = true;
    if (ai.retrieval)
      stamp(data.refs).then((key) => {
        if (live) setVerified(key === ai.retrieval ? data : null);
      });
    return () => {
      live = false;
    };
  }, [ai.retrieval, data]);
  const current = verified === data;
  const resume = state.resumes.find((r) => r.id === ai.resumeId);
  const [estimate, setEstimate] = useState(null);
  useEffect(() => {
    let active = true;
    if (!busy)
      pipeline({
        state,
        job,
        goal,
        observed,
        observations,
        base,
        language,
        focus,
        existing: resume,
        preview: true,
        mode: meter.mode,
      })
        .then((e) => {
          if (active) setEstimate(e);
        })
        .catch(() => {
          if (active) setEstimate(null);
        });
    return () => {
      active = false;
    };
  }, [
    state,
    job,
    goal,
    observed,
    observations,
    base,
    language,
    focus,
    resume,
    busy,
    meter.mode,
    plan,
  ]);
  const preview = sent ? jobPacket(state, job).snapshots[0] : resume;
  const lessons = practiceNotes(state, job);
  return (
    <div className="ofController">
      <div className="flowRow">
        <GoalSelect {...{ goal, setGoal, busy }} />
        {busy ? (
          <button type="button" onClick={stop}>
            停止调度
          </button>
        ) : (
          <button
            type="button"
            className="go"
            disabled={!plan.steps.length}
            onClick={() => launch(job)}
          >
            执行计划
          </button>
        )}
      </div>
      <div className="ofBar">
        <label>
          材料语言{" "}
          <select
            disabled={busy}
            value={language || ""}
            onChange={(e) => setLanguage(e.target.value)}
          >
            {languages.map((l, i) => (
              <option value={i ? l : ""} key={l}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <span>进取型 · 按语言独立选材</span>
        {plan.steps.includes("practice") && (
          <label>
            面试重点{" "}
            <input
              maxLength={160}
              disabled={busy}
              placeholder="如日语技术面"
              value={focus || ""}
              onChange={(e) => setFocus(e.target.value)}
            />
          </label>
        )}
      </div>
      <p>{plan.reason}</p>
      {estimate && !busy && (
        <small>
          预计新增 {estimate.calls} 次调用 · 可复用 {estimate.reused} 步 ·{" "}
          {estimate.web ? "需要联网调研" : "无需新调研"}
          {meter.mode === "deep" && plan.steps.includes("prepare")
            ? " · 含复核，修订最多再调用 2 次"
            : ""}
          。结果变化会调整计划。
        </small>
      )}
      <TaskCenter />
      {msg &&
        !busy &&
        /失败|重试|暂停|上限|调用未完成|已停止|不完整/.test(msg) && (
          <button onClick={() => launch(job, true)}>重试下一步</button>
        )}
      {ai.audit && (
        <details open={ai.audit.verdict !== "pass"}>
          <summary>
            上次简历复核 · {ai.audit.verdict === "pass" ? "通过" : "待确认"}
          </summary>
          <p>{ai.audit.feedback}</p>
        </details>
      )}
      <div className="dispatchSteps">
        {plan.steps
          .flatMap((k) =>
            k === "prepare" && meter.mode === "deep" ? [k, "audit"] : [k],
          )
          .map((kind) => (
            <span
              key={kind}
              aria-current={
                busy &&
                msg?.startsWith(kind === "audit" ? "交叉复核" : stageName(kind))
                  ? "step"
                  : undefined
              }
            >
              {kind === "audit" ? "交叉复核" : stageName(kind)}
            </span>
          ))}
      </div>
      <small>
        已完成步骤按输入复用，同公司同职位的调研可复用 7 天。使用 Codex
        额度，不提交申请、不发信。
      </small>
      <ApplicationWriter
        {...{
          job,
          data,
          language,
          state,
          mutate,
          run,
          busy,
          base,
        }}
      />
      <AgentPanel
        {...{
          job,
          state,
          plan,
          observed,
          observations,
          resume,
          busy,
          msg,
          current,
          profile: data.profile,
          language,
        }}
      />
      {goal === "research" ? (
        <p>联网调研只发送公司和岗位名称。</p>
      ) : onlyPractice ? (
        <details>
          <summary>
            面试资料 · {sent ? "仅用实际投递快照" : "使用当前岗位简历"}
          </summary>
          <p>
            会发送公司、岗位、岗位正文、可用的近期调研和以下简历内容。没有对应版本时不使用其他简历。
          </p>
          <pre>
            {redact(preview?.resume_draft || "").slice(0, 12000) ||
              "无对应简历"}
          </pre>
        </details>
      ) : (
        <Consent {...{ state, base, choose, job, busy }} data={data} />
      )}
      {lessons && plan.steps.includes("practice") && (
        <details>
          <summary>本次面试会用到的已授权经验</summary>
          <pre>{lessons}</pre>
        </details>
      )}
      {ai.retrieval && (
        <details>
          <summary>
            简历来源核对 ·{" "}
            {current ? (ai.citations?.length || 0) + " 条" : "待复核"}
          </summary>
          {!current ? (
            <p>
              当前资料与生成时不一致，请检查基础简历或重新生成。旧稿已保留。
            </p>
          ) : !ai.citations?.length ? (
            <p>模型未返回可定位的引用，请手动核对。</p>
          ) : (
            <>
              <small>模型标注的来源，请逐条核对原文。</small>
              {ai.citations.map((c, i) => (
                <details key={i}>
                  <summary>{c.quote}</summary>
                  {!resume?.resume_draft?.includes(c.quote) && (
                    <p>当前简历已改动</p>
                  )}
                  {data.refs
                    .filter((r) => c.ids.includes(r.code))
                    .map((r) => (
                      <p key={r.code}>
                        [{r.code}] {r.title} · {r.text}
                      </p>
                    ))}
                </details>
              ))}
            </>
          )}
        </details>
      )}
      <a href="#materials/memory">管理求职记忆与偏好</a>
    </div>
  );
}

export function Consent({
  state,
  base,
  choose,
  job,
  busy,
  data = contextFor(state, base, job),
}) {
  return (
    <details>
      <summary>AI 使用范围 · 选择基础简历</summary>
      <p>
        使用当前 Codex
        账号和额度。企业研究仅用公司和岗位名称联网。人岗匹配和简历定制会使用下方资料。投递管理使用当前简历，面试教练使用对应简历和已授权经验。模拟回答会在提交练习时用于点评。
      </p>
      <select
        aria-label="基础简历"
        disabled={busy}
        value={base}
        onChange={(e) => choose(e.target.value)}
      >
        <option value="">本地技能、经验年限和个人素材</option>
        {state.resumes
          .filter((r) => r.resume_draft)
          .map((r) => (
            <option key={r.id} value={r.id}>
              {r.name} · {r.updated_at.slice(0, 10)}
            </option>
          ))}
      </select>
      <p>
        {job
          ? "本地检索 · " + data.refs.length + " 个来源"
          : "读取岗位后按相关性筛选片段。这里仅预览基础资料。"}{" "}
        已核实职业事实和面试经验按「求职记忆」授权使用。
      </p>
      {job &&
        data.refs.map((r) => (
          <p key={r.code}>
            [{r.code}] {r.kind} · {r.title}　{r.hits.join(" / ") || "基础资料"}
          </p>
        ))}
      <textarea
        readOnly
        aria-label="候选人资料预览"
        value={data.profile}
        placeholder="暂无个人素材或简历正文"
      />
    </details>
  );
}
export function Coach({
  job: j,
  mutate,
  state,
  base,
  choose,
  run,
  busy,
  msg,
  language,
  setLanguage,
  focus,
  setFocus,
  launch,
  goal,
  setGoal,
  observed,
  observations,
  stop,
  edit,
  application,
  done,
  download,
}) {
  const ai = j.journey.ai || {},
    turns = ai.turns || [];
  const [answer, set] = useState(""),
    [round, pick] = useState("初面");
  const resume = state.resumes.find((r) => r.id === ai.resumeId);
  async function respond(change, signal) {
    const entry = {
      round,
      answer: change ? "" : answer,
      question: change ? "" : ai.question,
      at: new Date().toISOString(),
    };
    const actual = hasSubmission(j, observed)
      ? jobPacket(state, j).snapshots[0]
      : resume;
    const research =
      fresh(ai) && ai.inputs?.research === (await researchKey(j));
    const result = await dispatchAgent(
      "interview",
      {
        role: j.role,
        focus,
        company: j.company,
        jd: j.journey.jd.slice(0, 12000),
        sources: research ? ai.sources.slice(0, 3000) : undefined,
        prep: ai.prep?.slice(0, 5000),
        report: research ? ai.report.slice(0, 5000) : undefined,
        resume: redact(actual?.resume_draft || "").slice(0, 12000),
        lessons: practiceNotes(state, j),
        history: turns.slice(-4).map(({ question, answer }) => ({
          question,
          answer: answer.slice(0, 2000),
        })),
        ...entry,
      },
      signal,
    );
    signal?.throwIfAborted();
    if (!result.question.trim()) throw Error("没有收到问题，请重试。");
    await updateAI(
      mutate,
      j,
      {
        question: result.question,
        turns: change
          ? turns
          : [...turns, { ...entry, feedback: result.feedback }],
      },
      "面试教练 Agent · " + round + (change ? " · 切换问题" : " · 回答与点评"),
      undefined,
      (s, record) => {
        signal?.throwIfAborted();
        if (
          !sameData(record.journey.ai || {}, ai) ||
          practiceNotes(s, record) !== practiceNotes(state, j)
        )
          throw Error("面试资料已更新，请核对后重试。");
      },
    );
    set("");
  }
  const outputs = stageOutputs(ai, resume);
  const count = outputs.filter(Boolean).length;
  const verdict = {
    proceed: "优先展示相关成果",
    review: "突出相关项目与可迁移能力",
    skip: "从相近经验切入",
  }[ai.decision];
  const report = [
    ai.brief,
    [
      adviceLabels[ai.recommendation],
      verdict,
      ai.strength,
      ai.risk,
      ai.nextStep,
      ai.evidence,
      ai.gaps,
    ]
      .filter(Boolean)
      .join("\n"),
    [ai.report, ai.sources].filter(Boolean).join("\n"),
    ai.strategy,
    resume?.resume_draft,
    [ai.checks, ai.letter].filter(Boolean).join("\n"),
    [
      ai.prep,
      ...turns.map((t) => [t.question, t.answer, t.feedback].join("\n")),
      ai.question,
    ]
      .filter(Boolean)
      .join("\n"),
  ];
  const content = [
    <>
      <ReportText>{ai.brief}</ReportText>
      <details>
        <summary>查看岗位原文</summary>
        <p>{j.journey.jd}</p>
      </details>
    </>,
    <>
      <b>{verdict}</b>
      <ReportText>{ai.evidence}</ReportText>
      {ai.gaps && (
        <details>
          <summary>其他岗位要求与面试准备参考</summary>
          <ReportText>{ai.gaps}</ReportText>
        </details>
      )}
    </>,
    <>
      <ReportText>{ai.report}</ReportText>
      {sources(ai.sources).map((url, i) => (
        <div key={url}>
          <a target="_blank" rel="noreferrer" href={url}>
            [{i + 1}] {url}
          </a>
        </div>
      ))}
    </>,
    <ReportText>{ai.strategy}</ReportText>,
    resume && (
      <>
        <button onClick={() => edit(resume.id)}>编辑简历</button>
        <button onClick={() => download("resume.txt", resume.resume_draft)}>
          下载文本
        </button>
        <ReportText className="paper">{resume.resume_draft}</ReportText>
      </>
    ),
    <>
      {application}
      {ai.checks && !outputs[5] && (
        <p>这是之前版本的申请材料，请根据新简历重新核对。</p>
      )}
      {ai.checks && (
        <details>
          <summary>申请步骤与附件参考 · 不影响投递</summary>
          <ReportText>{ai.checks}</ReportText>
        </details>
      )}
      {ai.letter && (
        <>
          <b>求职动机 · 可修改</b>
          <ReportText>{ai.letter}</ReportText>
          <button onClick={() => download("motivation.txt", ai.letter)}>
            下载求职动机
          </button>
        </>
      )}
    </>,
    <>
      {ai.prep && !outputs[6] && <p>这里保留了之前版本的练习记录。</p>}
      <ReportText>{ai.prep}</ReportText>
      {ai.question && (
        <>
          {turns.map((t, i) => (
            <details key={t.at} open={i === turns.length - 1}>
              <summary>
                {t.round} · 第 {i + 1} 题
              </summary>
              <ReportText>{t.question}</ReportText>
              <p>{t.answer}</p>
              <b>点评</b>
              <ReportText>{t.feedback}</ReportText>
            </details>
          ))}
          <select
            aria-label="面试轮次"
            value={round}
            onChange={(e) => pick(e.target.value)}
          >
            {["初面", "技术面", "业务面", "终面"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <button
            disabled={busy || !!answer}
            onClick={() => run((signal) => respond(true, signal), "正在出题…")}
          >
            按轮次换题
          </button>
          <ReportText>{ai.question}</ReportText>
          <textarea
            maxLength={4000}
            placeholder="输入模拟回答"
            value={answer}
            onChange={(e) => set(e.target.value)}
          />
          <button
            className="go"
            disabled={busy || !answer.trim()}
            onClick={() =>
              run((signal) => respond(false, signal), "正在分析回答…")
            }
          >
            提交回答并追问
          </button>
        </>
      )}
    </>,
  ];
  return (
    <>
      {!done && (
        <Controller
          job={j}
          {...{
            state,
            base,
            choose,
            goal,
            setGoal,
            observed,
            observations,
            msg,
            language,
            setLanguage,
            focus,
            setFocus,
            run,
            mutate,
            launch,
            busy,
            stop,
          }}
        />
      )}
      <div className="stageStatus" role="status">
        <b>{count} / 7</b>{" "}
        {msg ||
          (done
            ? "已结束"
            : outputs.slice(0, 6).every(Boolean)
              ? "已生成材料，请核对后投递"
              : "可选择目标继续")}
        {count > 0 && (
          <button
            onClick={() =>
              download(
                "application-report.md",
                [
                  j.company + " · " + j.role,
                  j.job_link,
                  j.deadline,
                  ...names.map(
                    (name, i) =>
                      "## " + name + "\n\n" + (report[i] || "待生成"),
                  ),
                ].join("\n\n"),
              )
            }
          >
            导出阶段报告
          </button>
        )}
      </div>
      <div className="stages">
        {names.map((name, i) => {
          const working = busy && msg.startsWith(name);
          const ready = outputs[i];
          return (
            <button
              key={name}
              className={ready ? "ready" : working ? "working" : ""}
              onClick={() => {
                const el = document.getElementById("step" + i);
                if (el) el.open = true;
                el?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
            >
              <small>
                0{i + 1} {ready ? "✓" : working ? "…" : ""}
              </small>
              {name}
            </button>
          );
        })}
      </div>
      {names.map((name, i) => (
        <details className="stageBody" id={"step" + i} key={name} open={i >= 5}>
          <summary>
            <h3>
              <span>0{i + 1}</span>
              {name}
              <small>
                {i === 4 && needsEvidence(ai, resume)
                  ? "待核对"
                  : outputs[i]
                    ? "已完成"
                    : busy && msg.startsWith(name)
                      ? "进行中"
                      : done
                        ? "未完成"
                        : "待生成"}
              </small>
            </h3>
          </summary>
          {content[i]}
        </details>
      ))}
    </>
  );
}
