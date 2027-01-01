import { useRef, useState, useEffect } from "react";
import { download } from "./model";
import { jobPacket, postingOf } from "./jobPacket";
import { hasSubmission } from "./lifecycle";
import { angle } from "./positioning";
const drills = [
  [
    "个人贡献",
    /个人|贡献|分工|貢献|ownership|contribution/i,
    "这个项目中你独立做出的关键决策是什么？",
  ],
  [
    "指标与基线",
    /基线|指标|对照|定量|数値|比較|baseline|metric/i,
    "你如何测量改善幅度，基准和样本如何选择？",
  ],
  [
    "技术深度",
    /方法|技术|模型|算法|技術|手法|model|method|technical/i,
    "为什么采用这种方法，替代方案的代价是什么？",
  ],
  [
    "岗位动机",
    /动机|志望|転職|motivation|why this/i,
    "为什么选择这个岗位，你能解决什么具体问题？",
  ],
  [
    "表达与追问",
    /表达|简洁|追问|日语|日本語|伝え|concise|clarity|follow.up/i,
    "请在一分钟内用一个例子说明你的结论。",
  ],
];
export function trainingPlan(state, job) {
  const notes = jobPacket(state, job).rounds;
  const sessions = (state.mockSessions || []).filter((x) => x.jobId === job.id);
  const reports = [
    ...notes.map((n) => n.improve || n.feedback),
    ...sessions.map((s) => s.report),
  ].filter(Boolean);
  const topics = drills
    .map(([name, re, q]) => ({
      name,
      q,
      n: reports.filter((t) => re.test(t)).length,
    }))
    .filter((x) => x.n)
    .sort((a, b) => b.n - a.n);
  const questions = new Map();
  function add(q, turn) {
    const key = q
      .trim()
      .normalize("NFKC")
      .replace(/[\s？?]+/g, "")
      .toLowerCase();
    if (!key) return;
    if (!questions.has(key))
      questions.set(key, { question: q.trim(), attempts: [] });
    if (turn) questions.get(key).attempts.push(turn);
  }
  for (const n of notes) for (const q of n.questions.split(/\n/)) add(q);
  for (const s of sessions)
    for (const t of s.turns) add(t.question, { ...t, at: s.at });
  return {
    topics,
    questions: [...questions.values()],
    focus: notes.find((n) => n.improve)?.improve || sessions[0]?.report || "",
  };
}
export function cheatSheet(state, job, observed, draft) {
  const p = jobPacket(state, job);
  const sent = hasSubmission(job, observed);
  const cv = sent
    ? p.snapshots[0]
    : p.drafts.find(
        (x) =>
          x.id === job.journey?.ai?.resumeId || x.id === job.desk?.resumeId,
      );
  const evidence = cv?.resume_draft
    ?.split(/\n/)
    .filter((x) =>
      /\d+%|改善|贡献|开发|研究|設計|built|develop|achiev/i.test(x),
    )
    .slice(0, 3)
    .join("\n");
  const { topics, focus, questions } = trainingPlan(state, job);
  const compact = (label, s, n = 130) =>
    s?.trim() ? label + " · " + s.trim().slice(0, n) : "";
  return [
    job.company + " · " + job.role,
    compact("岗位", postingOf(job), 200),
    compact("定位", angle(job)),
    compact("自我介绍", draft?.intro, 180),
    compact("项目", draft?.example, 180),
    compact(
      sent ? "投递快照" : "关联草稿",
      evidence || cv?.resume_draft || "无可读版本，核实实际内容",
      220,
    ),
    compact("复盘", focus),
    compact("练习", topics[0]?.q || questions[0]?.question),
    "反问 · 团队希望这个岗位入职前三个月解决什么问题？",
  ]
    .filter(Boolean)
    .join("\n\n");
}
export function Training({ state, job, observed, draft, repeat }) {
  const { topics, questions, focus } = trainingPlan(state, job);
  const [index, pick] = useState(0);
  const entry = questions[index] || questions[0];
  const card = cheatSheet(
    state,
    job,
    observed?.get(job.r_agent?.platform_id),
    draft,
  );
  return (
    <>
      <details>
        <summary>面试速记卡 · 岗位与个人证据</summary>
        <pre>{card}</pre>
        <button
          type="button"
          onClick={() =>
            download(card, "Interview-notes.txt", "text/plain;charset=utf-8")
          }
        >
          下载速记卡
        </button>
      </details>
      {!!(focus || entry) && (
        <details>
          <summary>针对性复练 · {topics[0]?.name || "历史问题"}</summary>
          <div className="assistContent">
            <small>
              按本岗位真实改进记录和模拟报告中的主题出现次数排序，供选题参考。原问题可直接复练。
            </small>
            {focus && <pre>{focus.slice(0, 400)}</pre>}
            {topics.slice(0, 3).map((t) => (
              <button type="button" key={t.name} onClick={() => repeat(t.q)}>
                练习{t.name} · 提及 {t.n} 次
              </button>
            ))}
            {entry && (
              <>
                <select
                  aria-label="复练历史问题"
                  value={questions.indexOf(entry)}
                  onChange={(e) => pick(Number(e.target.value))}
                >
                  {questions.map((q, i) => (
                    <option key={i} value={i}>
                      {q.question.slice(0, 85)}
                    </option>
                  ))}
                </select>
                <pre>{entry.question}</pre>
                <button
                  type="button"
                  onClick={() => repeat(entry.question.slice(0, 2000))}
                >
                  重答这道题
                </button>
                {entry.attempts.length > 0 && (
                  <strong>同题回答对比 · {entry.attempts.length} 次</strong>
                )}
                {entry.attempts.map((t, i) => (
                  <details key={i} open={i < 2}>
                    <summary>
                      {new Date(t.at).toLocaleString()} · 第{" "}
                      {entry.attempts.length - i} 次
                    </summary>
                    <pre>{t.answer}</pre>
                    <pre>{t.feedback}</pre>
                  </details>
                ))}
              </>
            )}
          </div>
        </details>
      )}
    </>
  );
}
export function VoiceAnswer({ write, language, disabled }) {
  const [recording, set] = useState(false),
    [url, play] = useState(""),
    [msg, say] = useState("");
  const active = useRef(),
    controls = useRef(null),
    pending = useRef(false),
    mounted = useRef(true),
    speech = useRef(null);
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const lang = { 中文: "zh-CN", 日本語: "ja-JP", English: "en-US" }[language];
  useEffect(() => {
    mounted.current = true;
    const panel = controls.current?.closest("details");
    function stop() {
      pending.current = false;
      if (speech.current) {
        const rec = speech.current;
        speech.current = null;
        rec.abort();
      }
      if (active.current?.state === "recording") active.current.stop();
      if (mounted.current) {
        set(false);
        say("");
      }
    }
    function check() {
      if (document.hidden || (panel && !panel.open)) stop();
    }
    panel?.addEventListener("toggle", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      mounted.current = false;
      panel?.removeEventListener("toggle", check);
      document.removeEventListener("visibilitychange", check);
      stop();
      active.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
    return null;
  async function record() {
    if (recording) {
      pending.current = false;
      if (speech.current) speech.current.stop();
      else if (active.current?.state === "recording") active.current.stop();
      else set(false);
      return;
    }
    if (active.current || speech.current || pending.current) return;
    let stream;
    const request = (pending.current = {});
    try {
      set(true);
      say("");
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current || pending.current !== request) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const r = new MediaRecorder(stream),
        chunks = [];
      active.current = r;
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        active.current = null;
        if (mounted.current) {
          set(false);
          play(URL.createObjectURL(new Blob(chunks, { type: r.mimeType })));
        }
      };
      r.start();
      pending.current = false;
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      if (pending.current !== request) return;
      pending.current = false;
      active.current = null;
      set(false);
      say("无法录音，请检查权限或使用文字。");
    }
  }
  async function dictate() {
    if (active.current || speech.current || pending.current) return;
    const request = (pending.current = {});
    set(true);
    try {
      if (
        (await Rec.available({ langs: [lang], processLocally: true })) !==
        "available"
      )
        throw Error();
      if (!mounted.current || pending.current !== request) return;
      const rec = new Rec();
      speech.current = rec;
      rec.lang = lang;
      rec.processLocally = true;
      rec.onresult = (e) =>
        mounted.current &&
        speech.current === rec &&
        write((s) => (s + e.results[0][0].transcript).slice(0, 2000));
      rec.onerror = () =>
        mounted.current &&
        speech.current === rec &&
        say("未能识别，请重试或输入文字");
      rec.onend = () => {
        if (!mounted.current || speech.current !== rec) return;
        say((m) => (m.startsWith("本机听写中") ? "" : m));
        speech.current = null;
        set(false);
      };
      rec.start();
      pending.current = false;
      set(true);
      say("本机听写中，请说话");
    } catch {
      if (pending.current !== request) return;
      pending.current = false;
      speech.current = null;
      set(false);
      say("无可用本地语音包，可录音回听后输入文字。");
    }
  }
  return (
    <div className="assistRow" ref={controls}>
      <button type="button" disabled={!recording && disabled} onClick={record}>
        {recording ? (speech.current ? "停止听写" : "停止录音") : "本机录音"}
      </button>
      {Rec?.available && "processLocally" in Rec.prototype && (
        <button
          type="button"
          disabled={disabled || recording}
          onClick={dictate}
        >
          本机听写
        </button>
      )}
      {url && <audio controls src={url} />}
      <small>{msg || "音频只供本题回听，点评仅使用文字。"}</small>
    </div>
  );
}
