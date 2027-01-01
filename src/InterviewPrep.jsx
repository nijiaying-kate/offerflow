import {completionLimit} from "./mail";
import MockPractice,{UnlinkedSessions} from "./MockPractice";
import {QuestionBank,Countdown,Rehearsal} from "./InterviewTools";
import { JobPacket } from "./JobHub";
import { useEffect, useState } from "react";
import { ArrowUpRight, Plus } from "lucide-react";
import { dateKey } from "./model";
import { sortTime } from "./mail";
import "./interviewPrep.css";

const title = (job) => job.company + " · " + job.role;
const fresh = (jobId = "") => ({
  jobId,
  role: "",
  round: "",
  intro: "",
  example: "",
  questions: "",
  feedback: "",
  improve: "",
});
const newest = (notes) =>
  [...notes].sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated));
function fromRoute(state) {
  let jobId = "",
    id = "";
  try {
    const path = window.location.hash.split("/");
    jobId = decodeURIComponent(path[1] || "");
    id = decodeURIComponent(path[2] || "");
  } catch {
    return fresh();
  }
  if (jobId && !state.jobs.some((job) => job.id === jobId)) return fresh();
  const notes = newest(state.interviewNotes || []);
  if (id)
    return (
      notes.find((note) => note.id === id && note.jobId === jobId) ||
      fresh(jobId)
    );
  return notes.find((note) => !jobId || note.jobId === jobId) || fresh(jobId);
}

export default function InterviewPrep({
  state,
  mutate,
  notify,
  navigate,
  openJob,
  observed,
}) {
  const [draft, set] = useState(() => fromRoute(state));
  const [dirty, mark] = useState(false);
  const [busy, lock] = useState(false);
  const notes = newest(state.interviewNotes || []);
  const job = state.jobs.find((job) => job.id === draft.jobId);
  const coach = job?.journey?.ai;
  const invite =
    job &&
    (state.mail || [])
      .filter((mail) => mail.jobId === job.id)
      .flatMap((mail) => mail.actions.filter(a=>!completionLimit(a,mail)))
      .filter(
        (item) =>
          !item.done && !item.uncertain &&
          item.kind === "interview" &&
          item.at &&
          Date.parse(sortTime(item.at)) >= Date.now(),
      )
      .sort((a, b) => sortTime(a.at).localeCompare(sortTime(b.at)))[0];

  useEffect(() => {
    const sync = () => {
      if (window.location.hash.split("/")[0] !== "#interview" || dirty) return;
      set(fromRoute(state));
    };
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [state, dirty]);

  const canLeave = () =>
    !dirty || window.confirm("本轮内容尚未保存，放弃修改？");
  function select(note) {
    set(note);
    mark(false);
    const route =
      note.id || note.jobId ? "/" + encodeURIComponent(note.jobId) : "";
    const suffix = note.id ? "/" + encodeURIComponent(note.id) : "";
    history.replaceState(null, "", "#interview" + route + suffix);
  }
  function change(patch) {
    set({ ...draft, ...patch });
    mark(true);
  }
  const field = (key) => ({
    value: draft[key],
    onChange: (event) => change({ [key]: event.target.value }),
    maxLength: key === "round" ? 128 : key === "role" ? 1024 : 12000,
  });

  async function save(remove = false) {
    if (
      remove &&
      !window.confirm("删除这一轮的准备和复盘记录？岗位和邮件将保留。")
    )
      return;
    const next = {
      ...draft,
      id: draft.id || crypto.randomUUID(),
      round: draft.round.trim() || (job ? "面试" : "通用"),
      role: job ? title(job).slice(0, 1024) : draft.role.trim(),
      updated: new Date().toISOString(),
    };
    lock(true);
    try {
      const result = await mutate((s) => {
        const rows = s.interviewNotes || [];
        const previous = rows.find((row) => row.id === next.id);
        if (previous?.updated !== draft.updated)
          throw Error("该记录已变更，请重新打开后核对。");
        if (!remove && draft.jobId && !s.jobs.some((j) => j.id === draft.jobId))
          throw Error("关联岗位已移除，请重新选择。");
        const rest = rows.filter((row) => row.id !== next.id);
        return { ...s, interviewNotes: remove ? rest : [next, ...rest] };
      });
      if (window.location.hash.split("/")[0] === "#interview")
        select(remove ? newest(result.interviewNotes)[0] || fresh() : next);
      notify(remove ? "已删除本轮记录" : "本轮准备与复盘已保存");
    } catch (error) {
      notify(error.message, true);
    } finally {
      lock(false);
    }
  }

  function sources(key) {
    const options = [
      ...(state.library || [])
        .filter(
          (r) =>
            r.verified &&
            (key === "intro"
              ? r.key === "summary"
              : ["projects", "research", "work"].includes(r.key)),
        )
        .map((r) => [
          {
            summary: "自我评价",
            projects: "项目经历",
            research: "研究经历",
            work: "工作经历",
          }[r.key] +
            " · " +
            r.lang,
          r.value,
        ]),
      ...notes
        .filter((n) => n.id !== draft.id && !n.jobId && n[key])
        .map((n) => [(n.role || "通用准备") + " · " + n.round, n[key]]),
      ...state.materials.map((m) => [m.title, m.interview_phrasing || m.body]),
    ];
    if (!options.length) return null;
    return (
      <select
        value=""
        aria-label={key === "intro" ? "插入自我介绍素材" : "插入经历素材"}
        onChange={(event) => {
          const choice = options[event.target.value];
          if (!choice) return;
          const text = [draft[key], choice[1]].filter(Boolean).join("\n");
          if (text.length > 12000)
            return notify("插入后超过 12000 字，请选取部分内容。", true);
          change({ [key]: text });
        }}
      >
        <option value="">＋ 插入已有素材</option>
        {options.map(([name], i) => (
          <option key={i} value={i}>
            {name}
          </option>
        ))}
      </select>
    );
  }

  const hasText = !!draft.preparedFor || ["intro", "example", "questions", "feedback", "improve"].some(
    (k) => draft[k].trim(),
  );
  return (
    <section className="interview-prep">
      <header>
        <h1>面试准备</h1>
        <button onClick={() => canLeave() && navigate("materials/style")}>
          性格分析 <ArrowUpRight size={15} />
        </button>
        <button
          className="prep-add"
          disabled={busy}
          onClick={() => canLeave() && select(fresh(job?.id))}
        >
          <Plus size={15} />
          新增一轮
        </button>
      </header>
      <QuestionBank {...{notes,select,canLeave}}/>
      <UnlinkedSessions state={state}/>
      <div className="prep-layout">
        <section className="prep-history">
          <h2>面试记录</h2>
          {!notes.length && <p>保存后，可按岗位和轮次回看准备稿与反馈。</p>}
          {notes.map((note) => (
            <button
              key={note.id}
              disabled={busy}
              aria-pressed={note.id === draft.id}
              onClick={() => canLeave() && select(note)}
            >
              <b>{note.role || "通用准备"}</b>
              <span>
                {note.round} · {dateKey(new Date(note.updated))}
              </span>
            </button>
          ))}
        </section>
        <fieldset disabled={busy}>
          <section className="prep-card">
            <div className="prep-fields">
              <label>
                关联岗位
                <select
                  value={draft.jobId}
                  onChange={(e) => change({ jobId: e.target.value, preparedFor: undefined, prepDone: undefined })}
                >
                  <option value="">通用准备或自定义主题</option>
                  {state.jobs
                    .filter((j) => !j.is_archived || j.id === draft.jobId)
                    .map((j) => (
                      <option key={j.id} value={j.id}>
                        {title(j)}
                      </option>
                    ))}
                </select>
              </label>
              {!job && (
                <label>
                  准备主题
                  <input
                    {...field("role")}
                    placeholder="选填，如英文自我介绍"
                  />
                </label>
              )}
              <label>
                面试轮次
                <input {...field("round")} placeholder="如初面、技术面、终面" />
              </label>
            </div>
            {invite && (
              <p>
                邮件中的下次面试 · {invite.at.replace("T", " ")}
                {invite.uncertain ? " · 待核对" : ""}
              </p>
            )}
            {job && (
              <div className="prep-link">
                <Countdown {...{invite,draft,change}}/>
                <MockPractice key={job.id} {...{state,job,observed,mutate,draft}}/>
                <Rehearsal key={job.id+(draft.id||"")} {...{state,job,draft,change}}/>
                <JobPacket job={job} state={state} current={draft.id}/>
                {coach?.question && <p>上次练习题 · {coach.question}</p>}
                {coach?.prep && (
                  <details>
                    <summary>查看已有面试准备稿</summary>
                    <p>{coach.prep}</p>
                  </details>
                )}
                <button onClick={() => canLeave() && openJob(job)}>
                  {job.journey && !job.is_archived
                    ? "打开求职全流程"
                    : "查看岗位"}{" "}
                  <ArrowUpRight size={14} />
                </button>
              </div>
            )}
          </section>
          <section className="prep-card">
            <h2>面试前</h2>
            <div className="prep-source">
              <label htmlFor="prep-intro">自我介绍</label>
              {sources("intro")}
            </div>
            <textarea
              id="prep-intro"
              {...field("intro")}
              rows={3}
              placeholder="用一分钟讲清你的方向、代表成果和应聘动机。"
            />
            <div className="prep-source">
              <label htmlFor="prep-case">经历案例</label>
              {sources("example")}
            </div>
            <textarea
              id="prep-case"
              {...field("example")}
              rows={4}
              placeholder="当时要解决什么问题？你做了哪些关键决策？结果如何验证？"
            />
            <label>
              问题与反问
              <textarea
                {...field("questions")}
                rows={3}
                placeholder="列出可能被追问的细节，以及你想向团队了解的问题。"
              />
            </label>
          </section>
          <section className="prep-card">
            <h2>面试后复盘</h2>
            <p>反馈和改进会按最后更新日期显示在每周复盘中。</p>
            <div className="prep-fields">
              <label>
                面试反馈
                <textarea
                  {...field("feedback")}
                  rows={4}
                  placeholder="实际问题、对方反馈与自己的判断，分开记录。"
                />
              </label>
              <label>
                下一步改进
                <textarea
                  {...field("improve")}
                  rows={4}
                  placeholder="下一轮要补充哪些证据？哪道题需要重练？"
                />
              </label>
            </div>
          </section>
          <div className="prep-actions">
            <span>
              {dirty
                ? "未保存，离开前请保存"
                : draft.id
                  ? "已保存到本机"
                  : "仅保存在本机"}
            </span>
            {draft.id && <button onClick={() => save(true)}>删除本轮</button>}
            <button
              className="prep-save"
              disabled={!dirty || !hasText}
              onClick={() => save()}
            >
              保存本轮
            </button>
          </div>
        </fieldset>
      </div>
    </section>
  );
}
