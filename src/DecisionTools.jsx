import DailyTeam from "./DailyTeam";
import { ChevronRight } from "lucide-react";
import { ModeChoices,OutlookPlan,summary } from "./PlanningTools";
import {calendarPlans,adjustments,goalFor} from "./advance";
import { useMemo, useState,useEffect } from "react";
import { createPortal } from "react-dom";
import { preflight } from "./preparation";
import { langFor } from "./deskRules";
import {schedule,stageName} from "./conductor";
import {discover,fresh,sources} from "./agentWork";
import {adviceLabels,postingOf} from "./jobPacket";
import {planTasks,fitToday} from "./dayPlan";

const focusKey = "offerflow.focus.today";
function completed(day) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(focusKey));
    if (saved?.day === day && Array.isArray(saved.ids))
      return new Set(saved.ids);
  } catch {}
  return new Set();
}

function DailyFocus({ actions, day, open, viewQueue, goal,share,team }) {
  const [done, mark] = useState(() => completed(day)),
    [expanded, expand] = useState(false);
  const [mode,setMode]=useState(()=>{try{const old=JSON.parse(sessionStorage.getItem(focusKey));return (old?.day===day&&old.goal===JSON.stringify(goal)&&old.mode)||goal.mode||"auto"}catch{return goal.mode||"auto"}})
  const items = actions.map((action) => {
    const { row, source } = action;
    const key = JSON.stringify([
      source,
      row.id || row.job.id,
      row.at || row.end || "",
      row.bucket || "",
      row.kind || "",
      ...(action.prep ? [action.label] : []),
    ]);
    return { ...action, key };
  });
  const count = items.filter(({ key }) => done.has(key)).length;
  const pending = items.filter(({ key }) => !done.has(key));
  const selected=fitToday(pending,mode)
  useEffect(()=>{share(selected)},[actions,done,mode,share])
  const visible = expanded ? items : selected;
  const remaining=pending.length-selected.length
  const due=pending.filter(x=>x.risk&&!selected.includes(x)).length
  const minutes=selected.reduce((n,a)=>n+a.cost,0)
  const unknown=selected.some(a=>a.unknown)
  const kickoff=selected.reduce((n,a)=>n+(a.prep?a.plan.start:a.cost),0)
  function budget(value){
    setMode(value)
    expand(false)
    try{sessionStorage.setItem(focusKey,JSON.stringify({mode:value,goal:JSON.stringify(goal),day,ids:[...done]}))}catch{}
  }
  function toggle(key) {
    const next = new Set(done);
    if (!next.delete(key)) next.add(key);
    mark(next);
    try {
      sessionStorage.setItem(focusKey, JSON.stringify({ mode, goal:JSON.stringify(goal), day, ids: [...next] }));
    } catch {}
  }
  return (
    <><section className="eCard focusCard" aria-label="今日行动建议">
      <div className="eBetween">
        <h2>今日重点</h2>
        {!!items.length && (
          <button
            className="focusProgress"
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
          >
            <span>
              <i style={{ width: (100 * count) / items.length + "%" }} />
            </span>
            已完成 {count} / {items.length}
            <ChevronRight size={14} />
          </button>
        )}
      </div>
      {summary(goal)&&<small>{summary({...goal,...(goal.mode?{mode}:{})})}</small>}
      {!!pending.length&&<div className="focusBudget">
        <select aria-label="今日可用时间" value={mode} onChange={e=>budget(e.target.value)}>
          <ModeChoices/>
        </select>
        <small>预计{unknown?"至少":"约"} {minutes} 分钟{unknown?" · 另有时长待核实":""}
        {minutes>Number(mode)?(kickoff<=Number(mode)?" · 超出预算，先用 "+kickoff+" 分钟启动":" · 今日时间不足，请调整"):""}</small>
        {!!selected.length&&<button type="button" onClick={()=>open(selected[0])}>开始下一项</button>}
      </div>}
      {!selected.length&&!!pending.length&&!expanded&&<small>当前模式没有紧急事项，其他任务已保留。</small>}

      <div className="focusItems">
        {visible.map((action) => {
          const {row,label,title,key,source,pack,cost}=action;
          const at = row.at || row.end;
          const when = at
            ? at.startsWith(day)
              ? at.slice(11, 16) || "今天"
              : at.slice(5, 10).replace("-", "/")
            : "";
          const job = row.job;
          const subtitle = action.prep ? label+" · "+(action.unknown?"至少 ":"约 ")+cost+" 分钟" : [
            job?.company,
            pack?"申请包 "+pack.progress:source === "queue" ? row.effort : job?.source,
            action.unknown?"先核实时长 · 5 分钟":cost+" 分钟",
            row.preference?.reasons[0],
          ]
            .filter(Boolean)
            .join(" · ");
          const heading = action.prep ? title : row.mail ? label + " · " + title : job ? label + " · " + job.role : label;
          return (
            <div
              key={key}
              className={done.has(key) ? "focusRow checked" : "focusRow"}
            >
              <input
                type="checkbox"
                title="仅记录本标签页今日进度，不修改投递或日程"
                aria-label={"完成今日重点 " + title}
                checked={done.has(key)}
                onChange={() => toggle(key)}
              />
              <button onClick={() => open(action)}>
                <span>
                  <b>{heading}</b>
                  <small>{subtitle || title}{action.prep && action.plan.target && action.days<=3?" · 争取 "+action.plan.target.slice(5)+" 完成":""}
                  {action.latest && (action.short?" · 连续时间不足":" · 连续 "+action.continuous+" 分钟，最晚 "+action.latest.slice(5).replace("T"," ")+" 开始")}
                  {action.policy.hold && action.risk?" · 临期，请决定是否解除暂缓":""}</small>
                </span>
                <time>{when}</time>
              </button>
            </div>
          );
        })}
        {!expanded && remaining > 0 && (
          <button className="eReturn" onClick={() => expand(true)}>
            还有 {remaining} 项待处理{due?" · "+due+" 项临近或已到期":""} · 查看全部
          </button>
        )}
        {count === items.length && !expanded && (
          <p className="eEmpty">
            {count ? "今日重点已全部勾选。" : "今天暂时没有待办。"}{" "}
            <button onClick={viewQueue}>查看投递队列</button>
          </p>
        )}
      </div>
    </section>
    <DailyTeam items={selected} {...team}/>
    </>
  );
}

function DailyPlan({queue,clock,openJob,state,observed}){
 const [open,show]=useState(false);
 const plans=useMemo(()=>open?queue.map(row=>{
   const job=row.job;
   const plan=schedule(job,"auto",observed.get(job.r_agent?.platform_id),state,clock,observed);
   const ai=job.journey?.ai;
   const evidence=[
     row.source, row.end && "截止 "+row.end.slice(0,10),
     fresh(ai) ? "企业研究 · "+sources(ai.sources).length+" 个来源" : "企业信息待核实",
     adviceLabels[ai?.recommendation] || row.bucket,
   ];
   const next = !job.journey && postingOf(job).trim() ? "已有平台原文，打开岗位后启用求职全流程" : plan.reason;
   return {job,plan,row,next,evidence};
 }):[],[open,queue,state,observed,clock]);
 return <details className="dailyDispatch" onToggle={e=>show(e.currentTarget.open)}>
   <summary>主控建议 · 查看安排依据</summary>
   {plans.map(({job,plan,row,next,evidence})=><div key={job.id}>
     <button type="button" onClick={()=>openJob(job)}>{job.company} · {job.role} ›</button>
     <p>{evidence.filter(Boolean).join(" · ")}</p>
     <p>{row.preference?.reasons.length?row.preference.reasons.join(" / ")+" · ":""}{next}</p>
     <small>{plan.steps.length?plan.steps.map(stageName).join(" → "):row.reason}</small>
   </div>)}
   <a href="#materials/memory">调整求职偏好</a> · 仅本地规划，进入岗位后按需执行
 </details>
}
export function FocusList({ focus, ranked, clock, openJob,state,observed,mutate,notify,share }) {
  const day = clock.slice(0, 10);
  const goal=goalFor(state.planning,day)
  const plans=useMemo(()=>calendarPlans(focus.rows,day,state.planning,ranked,state,observed),[focus.rows,day,state,ranked,observed])
  const alerts=useMemo(()=>adjustments(state,focus.rows,observed),[state,focus.rows,observed])
  const actions = useMemo(
    () => planTasks({agenda:focus.rows,ranked,overdue:focus.overdue,clock,plans,planning:state.planning,forms:state.applicationForms}),
    [focus.rows, ranked, focus.overdue, clock,state.applicationForms,plans,state.planning],
  );
  const queue = useMemo(
    () => discover(ranked,state.sameJobPairs),
    [ranked,state.sameJobPairs],
  );
  if (!focus.slot) return null;
  return createPortal(
    <>
      <DailyFocus
        key={day+JSON.stringify(goal)}
        {...{ actions, day,goal,share }} team={{state,observed,mutate,openJob,focus}}
        open={({row,pack})=>row.mail?focus.show(row.mail):pack?focus.navigate("journey/"+encodeURIComponent(row.job.id)+"/pack"):openJob(row.job)}
        viewQueue={focus.viewQueue}
      />
      <OutlookPlan {...{state,plans,alerts,focus,openJob,mutate,notify}}/>
      <section className="eCard queuePreview">
        <div className="eBetween">
          <h2>投递队列</h2>
          <button aria-label="查看全部投递队列" onClick={focus.viewQueue}>
            查看全部
          </button>
        </div>
        {!queue.length && (
          <p className="eEmpty">
            暂无待处理岗位。
            <button onClick={() => focus.navigate("applications")}>
              浏览招聘平台
            </button>
          </p>
        )}
        {!!queue.length && <details className="p6Queue"><summary>推荐岗位 · {queue.length}</summary>
        {queue.map(({ job, source, bucket, preference }) => (
          <button
            key={job.id}
            className="queuePreviewRow"
            onClick={() => openJob(job)}
          >
            <span className="eMonogram" aria-hidden="true">
              {Array.from(job.company)[0] || "·"}
            </span>
            <span>
              <b>{job.role}</b>
              <small>
                {[job.company, job.location, source, preference?.reasons[0]]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </span>
            <em className={bucket === "优先投递" ? "priority" : ""}>
              {bucket}
            </em>
          </button>
        ))}
        </details>}
        {!!queue.length&&<DailyPlan {...{queue,clock,openJob,state,observed}}/>}
      </section>
    </>,
    focus.slot,
  );
}
export function FlightCheck({ job, state, resume, lang, submission }) {
  const [expanded, toggle] = useState(false);
  const [id, pick] = useState(null),
    [override, choose] = useState("");
  const attached = state.resumes.filter(
    (r) => !r.captured_at && !r.is_template && r.job_id === job.id,
  );
  const selected =
    resume !== undefined
      ? resume
      : id !== null
        ? state.resumes.find((r) => r.id === id)
        : attached.length === 1
          ? attached[0]
          : null;
  const expected = override || lang || langFor(job);
  const issues = useMemo(
    () =>
      preflight(job, selected, expected, state.jobs, state.library, submission),
    [job, selected, expected, state.jobs, state.library, submission],
  );
  return (
    <details
      className="p3 checkBox"
      onToggle={(e) => toggle(e.currentTarget.open)}
    >
      <summary>
        投递前检查 ·{" "}
        {issues.length ? issues.length + " 项待核对" : "未发现明显问题"}
      </summary>
      <p>
        目标 · {job.company} / {job.role}
      </p>
      <div className="p2row">
        {resume === undefined ? (
          <label>
            检查简历
            <select
              value={selected?.id || ""}
              onChange={(e) => pick(e.target.value)}
            >
              <option value="">选择简历</option>
              {expanded &&
                state.resumes
                  .filter((r) => !r.is_template)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                      {r.captured_at ? "（历史快照）" : ""}
                    </option>
                  ))}
            </select>
          </label>
        ) : (
          <strong>{resume?.name || "平台在线简历"}</strong>
        )}
        <label>
          申请语言
          <select value={expected} onChange={(e) => choose(e.target.value)}>
            <option value="zh">中文</option>
            <option value="ja">日文</option>
            <option value="en">英文</option>
          </select>
        </label>
      </div>
      <ul>
        {issues.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      <small>
        仅核对本机保存的公司、职位、正文、文件名和附件记录。语言为初步判断，原文件内容和平台最终上传版本请自行核对。选择仅用于检查。
      </small>
    </details>
  );
}
