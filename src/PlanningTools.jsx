import { useState } from "react";
import { today, sameData } from "./model";
import { goalFor, companyKey, watched, calendarPlans } from "./advance";
import { agenda, reviseMail } from "./mail";

import { Panel } from "./Assist";

const modes = {
  auto: "今日三件事",
  light: "轻松模式",
  sprint: "冲刺模式",
  research: "科研优先",
  rest: "休息模式",
  30: "30 分钟",
  60: "1 小时",
  240: "半天",
};
export function ModeChoices() {
  return Object.entries(modes)
    .sort(([a], [b]) => Number(!!Number(a)) - Number(!!Number(b)))
    .map(([v, l]) => (
      <option key={v} value={v}>
        {l}
      </option>
    ));
}
export function summary(g) {
  return [
    g.market === "JP" ? "日本优先" : g.market === "CN" ? "国内优先" : "",
    g.focus && "重点 " + g.focus,
    modes[g.mode],
    g.until && "至 " + g.until,
    g.hold && "等简历改完再交审",
  ]
    .filter(Boolean)
    .join(" · ");
}
export async function changePlanning({ mutate, notify }, update) {
  try {
    await mutate((s) => ({ ...s, planning: update(s.planning || {}) }));
    return true;
  } catch (e) {
    notify(e.message, true);
    return false;
  }
}
export function GoalEditor(props) {
  const { state, proposal, close } = props;
  const [initial] = useState(state.planning?.goal);
  const [goal, set] = useState(() => ({
    ...goalFor(state.planning, today()),
    ...proposal,
  }));
  const patch = (p) => set((g) => ({ ...g, ...p }));
  async function save(g) {
    const ok = await changePlanning(props, (p) => {
      if (!sameData(p.goal, initial)) throw Error("偏好已更新，请重新打开");
      return { ...p, goal: g };
    });
    if (ok) {
      props.notify(g ? "已更新主控安排" : "已清除安排偏好");
      close?.();
    }
  }
  return (
    <div className="assistContent">
      <small>只调整本机建议。紧急日程仍会保留。等待简历修订需手动解除。</small>
      <div className="assistRow">
        <select
          aria-label="计划地区"
          value={goal.market || ""}
          onChange={(e) => patch({ market: e.target.value })}
        >
          <option value="">所有地区</option>
          <option value="JP">日本优先</option>
          <option value="CN">国内优先</option>
        </select>
        <select
          aria-label="计划模式"
          value={goal.mode || ""}
          onChange={(e) => patch({ mode: e.target.value || undefined })}
        >
          <option value="">沿用今日选择</option>
          <ModeChoices />
        </select>
        <input
          aria-label="优先关键词"
          maxLength={120}
          placeholder="企业或岗位关键词"
          value={goal.focus || ""}
          onChange={(e) => patch({ focus: e.target.value })}
        />
        <label>
          有效至（空白为长期）
          <input
            aria-label="偏好有效至"
            type="date"
            value={goal.until || ""}
            onChange={(e) => patch({ until: e.target.value })}
          />
        </label>
      </div>
      <label>
        <input
          type="checkbox"
          checked={!!goal.hold}
          onChange={(e) => patch({ hold: e.target.checked })}
        />{" "}
        等简历改完再交审，先准备材料
      </label>
      <div className="assistRow">
        <button
          type="button"
          disabled={!!goal.until && goal.until < today()}
          onClick={() => save(goal)}
        >
          采用安排
        </button>
        {initial && (
          <button type="button" onClick={() => save(undefined)}>
            清除安排偏好
          </button>
        )}
        {close && (
          <button type="button" onClick={close}>
            取消
          </button>
        )}
      </div>
    </div>
  );
}
export function TargetToggle({ company, ...props }) {
  const on = watched(props.state.planning, company);
  if (!company?.trim()) return null;
  return (
    <button
      type="button"
      aria-pressed={!!on}
      onClick={() =>
        changePlanning(props, (p) => {
          const rest = (p.targets || []).filter(
            (t) => companyKey(t) !== companyKey(company),
          );
          return { ...p, targets: on ? rest : [company, ...rest] };
        })
      }
    >
      {on ? "★ 已设为重点企业" : "☆ 设为重点企业"}
    </button>
  );
}
export function LongGoals(props) {
  const p = props.state.planning;
  return (
    <Panel label={"求职计划与重点企业 · " + (p?.targets?.length || 0)}>
      <GoalEditor key={JSON.stringify(p?.goal)} {...props} />
      {p?.targets?.map((t) => (
        <div key={t}>
          {t} <TargetToggle company={t} {...props} />
        </div>
      ))}
      <small>
        在岗位详情的企业档案中标记重点企业。按完整名称区分，关键词只调整排序。
      </small>
    </Panel>
  );
}
export function Steps({ plan, ...props }) {
  const { steps } = plan;
  return (
    <div className="assistContent">
      <b>{plan.complete ? "准备步骤已勾选" : plan.next.label}</b>
      {plan.rows
        .filter((r) => r.mail)
        .map((r) => (
          <button
            type="button"
            key={r.id}
            onClick={async () => {
              if (
                !confirm(
                  "确认已实际完成「" +
                    r.label +
                    "」？仅更新本地邮件日程，可在邮件中取消勾选。",
                )
              )
                return;
              try {
                await props.mutate((s) =>
                  reviseMail(s, r.mail, {
                    ...r.mail,
                    actions: r.mail.actions.map((a, i) =>
                      i === r.index ? { ...a, done: true } : a,
                    ),
                  }),
                );
                props.notify("已更新邮件日程");
              } catch (e) {
                props.notify(e.message, true);
              }
            }}
          >
            确认已完成 · {r.label}
          </button>
        ))}
      {plan.target && (
        <small>
          建议完成日 · {plan.target}　预计{plan.unknown ? "至少" : "约"}{" "}
          {plan.effort} 分钟
        </small>
      )}
      {steps.map((s) => (
        <label key={s.key}>
          <input
            type="checkbox"
            checked={s.done}
            onChange={() =>
              changePlanning(props, (p) => {
                const ids = new Set(p.completed);
                if (s.done) ids.delete(s.key);
                else ids.add(s.key);
                return { ...p, completed: [...ids] };
              })
            }
          />{" "}
          {s.day.slice(5)} · {s.label}
          {!plan.complete && s.key === plan.next.key ? " · 下一步" : ""}
        </label>
      ))}
      <small>
        勾选仅记录准备进度。建议日期可灵活调整，实际截止日不变，投递结果请在平台单独核对。
      </small>
    </div>
  );
}
export function OutlookPlan({ plans, focus, openJob, alerts, ...props }) {
  const { state } = props;
  const targets = state.planning?.targets || [];
  const [query, set] = useState("");
  const filtered = plans.filter((p) =>
    companyKey(p.title).includes(companyKey(query)),
  );
  const [size, more] = useState(8);
  return (
    <details className="ofAssist p5Plan">
      <summary>
        倒排计划 · {plans.length} 组
        {alerts.length ? " · " + alerts.length + " 条邮件待核对" : ""}
        {targets.length ? " · 重点企业 " + targets.length : ""}
      </summary>
      <div className="assistContent">
        {!!alerts.length && (
          <details>
            <summary>变更、补件与回执 · {alerts.length}</summary>
            {alerts.map(({ msg, mail, prior }, i) => (
              <div key={i}>
                <button type="button" onClick={() => focus.show(mail)}>
                  {msg} · {mail.subject}
                </button>
                {prior && (
                  <button type="button" onClick={() => focus.show(prior)}>
                    对照另一封通知
                  </button>
                )}
              </div>
            ))}
          </details>
        )}
        {targets.map((t) => (
          <details key={t}>
            <summary>★ {t}</summary>
            {state.jobs
              .filter((j) => companyKey(j.company) === companyKey(t))
              .map((j) => (
                <button type="button" key={j.id} onClick={() => openJob(j)}>
                  {j.role} · {j.source}
                  {j.is_archived ? " · 已归档" : ""}
                </button>
              ))}
          </details>
        ))}
        <details>
          <summary>调整求职计划</summary>
          <GoalEditor key={JSON.stringify(state.planning?.goal)} {...props} />
        </details>
        {plans.length > 8 && (
          <input
            aria-label="查找倒排计划"
            placeholder="查找企业或邮件"
            value={query}
            onChange={(e) => set(e.target.value)}
          />
        )}
        {filtered.slice(0, size).map((p) => (
          <details key={p.row.id}>
            <summary>
              {p.row.at.slice(5, 10)} · {p.title} ·{" "}
              {p.steps.filter((s) => s.done).length}/{p.steps.length}
            </summary>
            <Steps plan={p} {...props} />
            <button
              type="button"
              onClick={() =>
                p.row.mail ? focus.show(p.row.mail) : openJob(p.row.job)
              }
            >
              核对原安排
            </button>
          </details>
        ))}
        {filtered.length > size && (
          <button onClick={() => more(size + 12)}>再看 12 组</button>
        )}
        {!plans.length && (
          <small>有确认日期的报名、测评和面试会在这里倒排。</small>
        )}
      </div>
    </details>
  );
}
export function TeamProgress({ jobs, observed, navigate, ...props }) {
  const { state } = props;
  const ids = new Set(jobs.map((j) => j.id));
  const events = agenda(state, observed).filter((r) => ids.has(r.job?.id));
  const plans = calendarPlans(
    events,
    today(),
    state.planning,
    [],
    state,
    observed,
  ).filter((p) => !p.complete);
  return (
    <>
      <TargetToggle company={jobs[0]?.company} {...props} />
      {plans[0] && (
        <small>
          下一步 · {plans[0].next.label} · {plans[0].row.at.replace("T", " ")}
        </small>
      )}
      {events
        .filter((r) => r.mail)
        .map((r) => (
          <div key={r.id}>
            {r.uncertain ? "待核对" : r.at.replace("T", " ")} · {r.label} ·{" "}
            {r.mail.subject}
          </div>
        ))}
    </>
  );
}
