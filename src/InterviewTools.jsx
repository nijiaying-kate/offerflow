import { useState, useEffect } from "react";
import { questionBank, practice } from "./preparation";
import { dayDistance, today } from "./model";
import { jobPacket, postingOf } from "./jobPacket";
import { practiceNotes, redact } from "./knowledge";
import { dispatchAgent } from "./agentWork";

function countdown(at, now) {
  if (!at) return "";
  if (at.length === 10) {
    const days = dayDistance(at, today());
    return days === 0 ? "今天" : days + " 天后";
  }
  const minutes = Math.ceil((Date.parse(at) - now) / 60000);
  if (minutes <= 0) return "已到面试时间";
  return [
    Math.floor(minutes / 1440) + " 天",
    Math.floor((minutes % 1440) / 60) + " 小时",
    (minutes % 60) + " 分钟",
  ].join(" ");
}
const checks = [
  ["jd", "核对岗位重点和企业资料"],
  ["cv", "复查实际投递简历与申请答案"],
  ["story", "准备自我介绍和项目证据"],
  ["review", "重练上轮薄弱问题"],
  ["device", "确认地点、时区和设备"],
];
export function Countdown({ invite, draft, change }) {
  const [now, tick] = useState(Date.now);
  const at = invite?.at;
  useEffect(() => {
    if (!at) return;
    const t = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(t);
  }, [at]);
  if (!at || invite.uncertain) return null;
  const done = draft.preparedFor === at ? draft.prepDone || [] : [];
  const remaining = Date.parse(at.length === 10 ? at + "T23:59" : at) - now;
  const todo = remaining < 86400000 ? checks.slice().reverse() : checks;
  return (
    <details className="p3">
      <summary>
        面试倒计时 · {countdown(at, now)} · 已准备 {done.length}/5
      </summary>
      <p>
        {remaining < 86400000
          ? "优先确认入场方式，做一次限时模拟。"
          : "先梳理岗位要求与经历对应关系，再练习追问。"}
        勾选进度随本轮记录保存。
      </p>
      {todo.map(([id, label]) => (
        <label key={id}>
          <input
            type="checkbox"
            checked={done.includes(id)}
            onChange={(e) =>
              change({
                preparedFor: at,
                prepDone: e.target.checked
                  ? [...done, id]
                  : done.filter((x) => x !== id),
              })
            }
          />
          {label}
        </label>
      ))}
    </details>
  );
}
export function QuestionBank({ notes, select, canLeave }) {
  const [field, set] = useState("questions"),
    [q, type] = useState("");
  const groups = questionBank(notes, field).filter((g) =>
    g.text.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <details className="p3 questionBank">
      <summary>历史题库与薄弱环节 · {notes.length} 轮</summary>
      <div className="p2row">
        <select
          aria-label="题库内容"
          value={field}
          onChange={(e) => set(e.target.value)}
        >
          <option value="questions">实际问题</option>
          <option value="improve">下次改进</option>
          <option value="feedback">面试反馈</option>
        </select>
        <input
          type="search"
          aria-label="检索历史面试"
          value={q}
          onChange={(e) => type(e.target.value)}
          placeholder="搜索历史记录"
        />
      </div>
      <small>
        按原文归并，忽略序号、大小写和问号。同一轮重复提及只计一次。
      </small>
      <div className="p2list">
        {!groups.length && <p>暂无匹配记录，保存面试复盘后将自动整理。</p>}
        {groups.map((g) => (
          <details key={g.id}>
            <summary>
              {g.count} 轮 · {g.text}
            </summary>
            {g.rounds.map((n) => (
              <button key={n.id} onClick={() => canLeave() && select(n)}>
                {n.role} · {n.round} · {n.updated.slice(0, 10)}
              </button>
            ))}
          </details>
        ))}
      </div>
    </details>
  );
}
export function Rehearsal({ job, state, draft, change }) {
  const prompts = practice(state, job);
  const [i, pick] = useState(0),
    [answer, write] = useState(""),
    [busy, lock] = useState(false),
    [result, show] = useState(null),
    [error, fail] = useState("");
  const question = prompts[i] || prompts[0];
  const packet = jobPacket(state, job);
  const prior = packet.rounds.find((x) => x.feedback || x.improve);
  const submitted = packet.snapshots[0]?.resume_draft;
  const input = {
    company: job.company,
    role: job.role,
    jd: redact(postingOf(job)).slice(0, 9000),
    resume: redact(submitted || "").slice(0, 9000),
    lessons: practiceNotes(state,job),
    prep: redact(
      [prior?.feedback, prior?.improve].filter(Boolean).join("\n"),
    ).slice(0, 3000),
    round: draft.round || "模拟面试",
    question: redact(question),
    answer: redact(answer).slice(0, 4000),
  };
  function next(index) {
    pick(index);
    write("");
    show(null);
    fail("");
  }
  async function respond() {
    lock(true);
    fail("");
    try {
      const response = await dispatchAgent("interview", input);
      if (!response.feedback?.trim() || !response.question?.trim())
        throw Error("未收到完整反馈，请重试。");
      show(response);
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  return (
    <details className="p3">
      <summary>岗位专项模拟 · {prompts.length} 道练习题</summary>
      <small>
        本机生成练习题。
        {submitted
          ? "已使用实际投递快照。"
          : "没有可读取的投递快照，未使用简历草稿。"}
        {!postingOf(job) && "建议补充岗位描述。"}
      </small>
      <p>
        <b>
          {i + 1} / {prompts.length}　{question}
        </b>
      </p>
      <textarea
        aria-label="专项模拟回答"
        rows={4}
        disabled={busy}
        value={answer}
        onChange={(e) => {
          write(e.target.value);
          show(null);
        }}
      />
      <div className="p2row">
        <button disabled={busy} onClick={() => next((i + 1) % prompts.length)}>
          换一道题
        </button>
        <button
          disabled={
            !answer.trim() ||
            busy ||
            draft.example.length + question.length + answer.length + 12 > 12000
          }
          onClick={() => {
            change({
              example: [draft.example, question, answer]
                .filter(Boolean)
                .join("\n"),
            });
            next((i + 1) % prompts.length);
          }}
        >
          追加到本轮经历案例
        </button>
      </div>
      <details>
        <summary>可选 AI 点评与追问</summary>
        <p>
          以下内容会在确认后发送给
          Codex。请先核对个人信息。点评仅在当前练习显示。
        </p>
        <pre>{JSON.stringify(input, null, 2)}</pre>
        <button disabled={!answer.trim() || busy} onClick={respond}>
          {busy ? "点评中…" : "确认发送并点评"}
        </button>
        {error && <p role="alert">{error}</p>}
        {result && (
          <>
            <p>{result.feedback}</p>
            <strong>追问 · {result.question}</strong>
          </>
        )}
      </details>
    </details>
  );
}
