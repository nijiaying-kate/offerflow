import {Training,VoiceAnswer} from "./Training";
import { useState, useEffect } from "react";
import { Panel, useCall } from "./Assist";
import { hasSubmission } from "./lifecycle";
import { jobPacket, postingOf } from "./jobPacket";
import { practiceNotes, redact } from "./knowledge";
import { languages } from "./writing";
import { angle } from "./positioning";
const roles = {
  "HR 面": "动机、转职与协作",
  技术面: "技术细节、取舍和故障排查",
  研究面: "方法创新、基线、消融与局限",
  业务面: "客户需求、指标与实际收益",
  终面: "判断力、战略与长期贡献",
};
export function mockContext(state, job, observation) {
  const packet = jobPacket(state, job);
  const sent = hasSubmission(job, observation);
  const file = sent
    ? packet.snapshots[0]
    : packet.drafts.find(
        (r) =>
          r.id === job.journey?.ai?.resumeId || r.id === job.desk?.resumeId,
      );
  return {
    role: job.role,
    company: job.company,
    jd: redact(postingOf(job)).slice(0, 12000),
    resume: redact(file?.resume_draft || "").slice(0, 12000),
    lessons: practiceNotes(state, job),
  };
}
function Spoken({ language, question }) {
  const synth = window.speechSynthesis;
  const [list, set] = useState(() => synth?.getVoices() || []);
  useEffect(() => {
    if (!synth) return;
    const refresh = () => set(synth.getVoices());
    synth.addEventListener("voiceschanged", refresh);
    return () => {
      synth.removeEventListener("voiceschanged", refresh);
      synth.cancel();
    };
  }, [synth, question]);
  const voice = list.find(
    (v) =>
      v.localService &&
      v.lang.startsWith({ 中文: "zh", 日本語: "ja", English: "en" }[language]),
  );
  if (!voice) return null;
  return (
    <button
      type="button"
      onClick={() => {
        synth.cancel();
        const u = new SpeechSynthesisUtterance(question);
        u.voice = voice;
        u.lang = voice.lang;
        synth.speak(u);
      }}
    >
      本机朗读
    </button>
  );
}
function Session({ job, state, observed, mutate, draft }) {
  const { busy, status, say, call } = useCall();
  const [language, lang] = useState("中文"),
    [round, set] = useState("HR 面"),
    [pressure, press] = useState(false);
  const [saving, lock] = useState(false);
  const [session, start] = useState(null),
    [question, ask] = useState(""),
    [answer, write] = useState(""),
    [turns, record] = useState([]),
    [report, show] = useState("");
  const context =
    session || mockContext(state, job, observed?.get(job.r_agent?.platform_id));
  const focus = [
    language,
    roles[round],
    angle(job),
    pressure
      ? "压力追问。质疑个人贡献、基线、数字来源和反例。"
      : "每轮追问一个细节，核实具体贡献。",
  ].join(" · ");
  const history = turns.map((t) => ({
    question: redact(t.question),
    answer: redact(t.answer),
  }));
  function advance() {
    call(
      "interview",
      {
        ...context,
        focus,
        round,
        question: redact(question),
        answer: redact(answer),
        history,
      },
      (result) => {
        if (question)
          record([...turns, { question, answer, feedback: result.feedback }]);
        start(context);
        ask(result.question.slice(0, 2000));
        write("");
      },
    );
  }
  function reset() {
    start(null);
    ask("");
    record([]);
    write("");
    show("");
    say("");
  }
  async function save() {
    lock(true);
    const item = {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      jobId: job.id,
      language,
      round,
      turns,
      report,
    };
    try {
      await mutate((s) => {
        const j = s.jobs.find((x) => x.id === job.id);
        if (j?.company !== context.company || j.role !== context.role)
          throw Error("岗位已更改，请先复制复盘。");
        return { ...s, mockSessions: [item, ...(s.mockSessions || [])] };
      });
      reset();
      say("模拟记录已保存");
    } catch (e) {
      say(e.message);
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <div className="assistRow">
        <select
          aria-label="模拟轮次"
          value={round}
          disabled={busy || !!session}
          onChange={(e) => set(e.target.value)}
        >
          {Object.keys(roles).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <select
          aria-label="模拟语言"
          value={language}
          disabled={busy || !!session}
          onChange={(e) => lang(e.target.value)}
        >
          {languages.slice(1).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <label>
          <input
            type="checkbox"
            checked={pressure}
            disabled={busy}
            onChange={(e) => press(e.target.checked)}
          />{" "}
          压力追问
        </label>
      </div>
      {!session && (
        <>
          <Training {...{job,state,observed,draft}} repeat={q=>{if(!busy){start(context);ask(q);say("")}}}/>
          <small>
            {context.resume
              ? hasSubmission(job, observed?.get(job.r_agent?.platform_id))
                ? "以投递快照为准"
                : "使用当前岗位关联草稿"
              : "暂无适用简历，仅按岗位练习"}
            。每次出题、点评和复盘各调用一次。最多四轮，复盘只发送岗位名称与本次问答。
          </small>
          <details>
            <summary>查看面试资料 · 另含本次问答</summary>
            <pre>{Object.values(context).filter(Boolean).join("\n\n")}</pre>
          </details>
          <button type="button" disabled={busy} onClick={advance}>
            开始模拟面试
          </button>
        </>
      )}
      {turns.map((t, i) => (
        <details key={i} open={i === turns.length - 1}>
          <summary>
            第 {i + 1} 题 · {t.question}
          </summary>
          <pre>{t.answer}</pre>
          <pre>{t.feedback}</pre>
        </details>
      ))}
      {session && !report && turns.length < 4 && (
        <>
          <strong>{question}</strong>
          <Spoken {...{ language, question }} />
          <VoiceAnswer key={question} {...{write,language}} disabled={busy}/>
          <textarea
            aria-label="本轮模拟回答"
            value={answer}
            disabled={busy}
            maxLength={2000}
            onChange={(e) => write(e.target.value)}
          />
          <button
            type="button"
            disabled={busy || !answer.trim()}
            onClick={advance}
          >
            {turns.length === 3 ? "完成最后一题" : "点评并追问"}
          </button>
        </>
      )}
      {turns.length > 0 && !report && (
        <button
          type="button"
          disabled={busy || !!answer.trim()}
          onClick={() =>
            call(
              "debrief",
              { role: context.role, round, language, history },
              (r) => show(r.report),
            )
          }
        >
          结束并生成复盘 · {turns.length} 题
        </button>
      )}
      {report && (
        <>
          <pre>{report}</pre>
          <button type="button" disabled={saving} onClick={save}>
            保存模拟记录
          </button>
        </>
      )}
      {session && (
        <button
          type="button"
          disabled={busy || saving}
          onClick={() => {
            if (window.confirm("放弃本次未保存的模拟记录？")) reset();
          }}
        >
          重新开始
        </button>
      )}
      {status}
      <SessionList
        items={(state.mockSessions || []).filter((x) => x.jobId === job.id)}
      />
    </>
  );
}
function SessionList({ items }) {
  return items.map((s) => (
    <details key={s.id}>
      <summary>
        {s.at.slice(0, 10)} · {s.language} · {s.round} · 模拟复盘
      </summary>
      <pre>{s.report}</pre>
      {s.turns.map((t, i) => (
        <pre key={i}>{[t.question, t.answer, t.feedback].join("\n")}</pre>
      ))}
    </details>
  ));
}
export function UnlinkedSessions({ state }) {
  const items = state.mockSessions?.filter((x) => !x.jobId);
  return items?.length ? (
    <Panel label={"已解除关联的模拟记录 · " + items.length}>
      <SessionList items={items} />
    </Panel>
  ) : null;
}
export default function MockPractice(props) {
  return (
    <Panel label="模拟面试 · 追问与复盘">
      <Session {...props} />
    </Panel>
  );
}
