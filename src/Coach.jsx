import { stages as names, stageOutputs } from "./journeyStages";
import { ReportText } from "./ReportText";
import React, { useState } from "react";
import { upsert, newResume } from "./model";
export async function ask(kind, input) {
  const r = await fetch("/_journeyAI", {
    method: "POST",
    headers: { "X-OfferFlow": "1" },
    body: JSON.stringify({ kind, input }),
  });
  if (r.status === 409) throw Error("另一个 AI 任务正在运行，请稍后重试。");
  if (!r.ok || !r.headers.get("content-type")?.includes("application/json"))
    throw Error(
      "AI 调用未完成。请检查本地开发服务、Codex 登录状态和网络，然后重试。",
    );
  return r.json();
}
const now = () => new Date().toISOString();
const redact = (s) =>
  s
    .replace(/[\w.+-]+@[\w.-]+\.\w+/g, "[email]")
    .replace(/\+?\d[\d ()-]{8,}\d/g, "[phone]");
const tools = import.meta.env.DEV
  ? Object.values(
      import.meta.glob("../private/linkedin-defaults.json", {
        eager: true,
        import: "default",
      }),
    )[0]?.verifiedTools || []
  : [];
const defaults = import.meta.env.EXPERIENCE_DEFAULTS || {};
export function candidate(state, base) {
  const facts = Object.entries(defaults)
    .filter(([key, val]) => key.endsWith("_years") && typeof val === "number")
    .map(([key, val]) => key + " " + val);
  if (tools.length) facts.push("Verified tools: " + tools.join(", "));
  const items = state.materials.map((m) =>
    [m.title, m.tags, m.resume_phrasing || m.body, m.quantified_results]
      .filter(Boolean)
      .join("\n")
      .slice(0, 2000),
  );
  return redact(
    [
      state.resumes.find((r) => r.id === base)?.resume_draft?.slice(0, 12000),
      ...facts,
      ...items,
    ]
      .filter(Boolean)
      .join("\n\n")
      .slice(0, 24000),
  );
}
export async function updateAI(mutate, j, patch, note, resume) {
  await mutate((s) => {
    const current = s.jobs.find((x) => x.id === j.id);
    if (
      !current?.journey ||
      current.journey.jd !== j.journey.jd ||
      current.is_archived
    )
      throw Error("岗位已更改，请重新启动。");
    const f = current.journey;
    const next = upsert(s, "jobs", {
      ...current,
      journey: {
        ...f,
        ai: { ...f.ai, ...patch },
        log: [...f.log, { at: now(), note }],
      },
    });
    return resume ? upsert(next, "resumes", resume) : next;
  });
}
function sources(text = "") {
  return [
    ...new Set(
      text.split(/\s+/).filter((x) => {
        try {
          const u = new URL(x);
          return u.protocol === "https:" && !u.username && !u.password;
        } catch {
          return false;
        }
      }),
    ),
  ];
}
export async function pipeline({ job: j, profile, mutate, say, existing }) {
  const post = {
    company: j.company,
    role: j.role,
    jd: j.journey.jd.slice(0, 18000),
  };
  let ai = j.journey.ai || {};
  async function step(kind, label, input, keys) {
    say(label + " · 进行中");
    const result = await ask(kind, input);
    if (keys.some((key) => !result[key]?.trim()))
      throw Error(label + "没有返回完整结果，请从这里继续。");
    if (kind === "research" && !sources(result.sources).length)
      throw Error("没有可靠来源，企业研究已暂停。");
    if (
      kind === "fit" &&
      !["review", "skip", "proceed"].includes(result.decision)
    )
      throw Error("无法判断匹配度，请重试。");
    await updateAI(mutate, j, result, label + " · 已完成");
    ai = { ...ai, ...result };
  }
  if (!ai.brief) await step("brief", "岗位分析", post, ["brief"]);
  if (!profile)
    throw Error("岗位已分析。当前没有候选人资料，请在资料设置中选择已有简历。");
  const personal = { ...post, profile };
  if (!ai.decision)
    await step("fit", "申请优势", personal, ["decision", "evidence"]);
  if (!ai.report || !sources(ai.sources).length)
    await step("research", "企业研究", { company: j.company, role: j.role }, [
      "report",
    ]);
  const context = {
    ...personal,
    report: ai.report.slice(0, 12000),
    evidence: ai.evidence,
    gaps: ai.gaps,
    evidenceRule:
      "仅 profile 中明确提供的经历可写进简历与求职动机。以争取面试为目标，优先写与岗位要求最接近的具体任务、方法和成果。经验不足时突出可迁移能力，未提供的经历省略，不要要求逐项确认。",
  };
  if (!ai.strategy) await step("strategy", "个人定位", context, ["strategy"]);
  context.strategy = ai.strategy.slice(0, 6000);
  let draft =
    j.journey.ai?.strategy && existing?.resume_draft ? existing : null;
  if (!draft) {
    say("定制简历 · 进行中");
    const { resume } = await ask("prepare", context);
    if (!resume?.trim()) throw Error("简历为空，请重试。");
    draft = {
      ...newResume(j),
      job_description: j.journey.jd,
      resume_draft: resume,
      revision_notes: ai.strategy,
    };
    await updateAI(
      mutate,
      j,
      { resumeId: draft.id },
      "定制简历 · 已完成",
      draft,
    );
  }
  context.resume = redact(draft.resume_draft).slice(0, 12000);
  if (!ai.letter || !ai.checks)
    await step("apply", "申请辅助", context, ["checks", "letter"]);
  if (!ai.prep || !ai.question)
    await step("practice", "面试辅助", context, ["prep", "question"]);
  say("申请材料已就绪 · 第 06 步可打开投递页面。");
}
export function Consent({ state, base, choose }) {
  return (
    <details>
      <summary>AI 使用范围 · 选择基础简历</summary>
      <p>
        使用当前 Codex 账号和额度。仅企业名称和岗位名称用于联网调研。其他 AI
        步骤会将岗位正文、已核实技能、经验年限、个人素材、所选简历和模拟回答发送给模型，不联网搜索。请先检查以下候选人资料。
      </p>
      <select
        aria-label="基础简历"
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
      <textarea
        readOnly
        aria-label="候选人资料预览"
        value={candidate(state, base)}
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
  launch,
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
  async function respond(change) {
    const entry = {
      round,
      answer: change ? "" : answer,
      question: change ? "" : ai.question,
      at: now(),
    };
    const result = await ask("interview", {
      role: j.role,
      company: j.company,
      jd: j.journey.jd.slice(0, 12000),
      strategy: ai.strategy?.slice(0, 5000),
      prep: ai.prep?.slice(0, 5000),
      report: ai.report?.slice(0, 5000),
      resume: redact(resume?.resume_draft || "").slice(0, 12000),
      history: turns.slice(-4).map(({ question, answer }) => ({
        question,
        answer: answer.slice(0, 2000),
      })),
      ...entry,
    });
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
      round + (change ? " · 切换问题" : " · 回答与点评"),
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
    [verdict, ai.evidence, ai.gaps].filter(Boolean).join("\n"),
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
      {ai.decision && !done && count < 7 && (
        <article>
          <strong>
            {busy ? msg : "下一步 · " + names[outputs.findIndex((x) => !x)]}
          </strong>
          {!busy && (
            <div>
              <button className="go" onClick={() => launch(j)}>
                {ai.report ? "继续准备申请材料" : "继续企业研究 →"}
              </button>
            </div>
          )}
          {!busy && msg && <small>{msg}</small>}
        </article>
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
            onClick={() => run(() => respond(true), "正在出题…")}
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
            onClick={() => run(() => respond(false), "正在分析回答…")}
          >
            提交回答并追问
          </button>
        </>
      )}
    </>,
  ];
  return (
    <>
      <div className="stageStatus" role="status">
        <b>{count} / 7</b>{" "}
        {msg ||
          (done ? "已结束" : count === 7 ? "材料已就绪" : "可从上次进度继续")}
        {!busy && !done && count < 7 && (
          <button onClick={() => launch(j)}>继续未完成阶段</button>
        )}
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
              onClick={() =>
                document
                  .getElementById("step" + i)
                  ?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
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
        <div className="stageBody" id={"step" + i} key={name}>
          <h3>
            <span>0{i + 1}</span>
            {name}
            <small>
              {outputs[i]
                ? "已完成"
                : busy && msg.startsWith(name)
                  ? "进行中"
                  : done
                    ? "未完成"
                    : "待生成"}
            </small>
          </h3>
          {content[i]}
        </div>
      ))}
    </>
  );
}
