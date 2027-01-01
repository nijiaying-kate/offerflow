import { mailboxOf } from "./mail";
import { useState } from "react";
import { confirmChange, noticeSlots } from "./schedule";
import { offset } from "./daily";
import { dayDistance } from "./model";

function Notice({ entry, edit, mutate, notify }) {
  const { mail: m, type, options } = entry;
  const [picked, pick] = useState(""),
    [at, set] = useState(""),
    [busy, lock] = useState(false);
  const [target, choose] = useState("");
  const slots = noticeSlots(m);
  const option = picked === "" ? null : options[Number(picked)];
  const move = type === "move";
  async function apply(ignore) {
    lock(true);
    try {
      await mutate((s) =>
        confirmChange(
          s,
          entry,
          ignore ? null : option,
          at,
          target === "" ? undefined : Number(target),
        ),
      );
      notify(
        ignore
          ? "已忽略提醒，原安排保留"
          : "已更新本地安排，请同步核对外部日历",
      );
    } catch (e) {
      notify(e.message, true);
    } finally {
      lock(false);
    }
  }
  return (
    <article>
      <strong>
        {move ? "疑似改期" : "疑似取消"} · {m.subject}
      </strong>
      <p>{m.body.slice(0, 200)}</p>
      <button onClick={() => edit(m)}>核对原邮件与关联岗位</button>
      {!options.length ? (
        <p>请确认这封通知和原邀请已关联同一岗位，并检查原安排是否已处理。</p>
      ) : (
        <>
          <label>
            选择原面试
            <select value={picked} onChange={(e) => pick(e.target.value)}>
              <option value="">请核对具体场次</option>
              {options.map((o, i) => (
                <option key={i} value={i}>
                  {o.at.replace("T", " ")} · {o.mail.subject}
                </option>
              ))}
            </select>
          </label>
          {slots.length > 1 && (
            <label>
              选择通知中对应的时间
              <select value={target} onChange={(e) => choose(e.target.value)}>
                <option value="">保留其他场次，选择要处理的一项</option>
                {slots.map((a) => (
                  <option key={a.index} value={a.index}>
                    {a.at || "待确认"} · {a.evidence.slice(0, 80)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {move && (
            <>
              <small>
                邮件识别时间 ·{" "}
                {m.actions
                  .filter((a) => a.kind === "interview" && a.at)
                  .map((a) => a.at.replace("T", " "))
                  .join("、") || "待核对"}
              </small>
              <label>
                确认新时间（本地时区）
                <input
                  type="datetime-local"
                  value={at}
                  onChange={(e) => set(e.target.value)}
                />
              </label>
            </>
          )}
          <button
            disabled={
              busy || !option || (move && !at) || (slots.length > 1 && !target)
            }
            onClick={() => apply(false)}
          >
            {move ? "确认改期" : "确认取消本场"}
          </button>
        </>
      )}
      <button disabled={busy} onClick={() => apply(true)}>
        忽略此提醒
      </button>
    </article>
  );
}
export function ScheduleReview({ reminders, mutate, notify, edit, account = "all" }) {
  const belongs = row => mailboxOf(row.mail) === account;
  const notices = account === "all" ? reminders.notices : reminders.notices.filter(belongs);
  const overlaps = account === "all" ? reminders.overlaps : reminders.overlaps.filter(pair => pair.every(belongs));
  if (!notices.length && !overlaps.length) return null;
  return (
    <details className="p2 notice">
      <summary>
        日程核对 · {notices.length} 封变更通知 · {overlaps.length} 组时间冲突
      </summary>
      <small>
        确认后仅更新本地安排，原邮件保留。已导出的日历需另行更新。按实际时长检查面试和测评重叠，未填写时按 60 分钟估算。
      </small>
      {notices.map((c) => (
        <Notice
          key={JSON.stringify([
            c.mail.id,
            c.mail.updated,
            ...c.options.map((x) => [x.mail.id, x.index, x.mail.updated]),
          ])}
          entry={c}
          {...{ edit, mutate, notify }}
        />
      ))}
      {overlaps.map(([a, b], i) => (
        <article key={i}>
          <b>日程重叠</b>
          {[a, b].map((r) => (
            <button key={r.id} onClick={() => edit(r.mail)}>
              {r.at.replace("T", " ")} · {r.title} · {r.minutes || 60} 分钟
            </button>
          ))}
        </article>
      ))}
    </details>
  );
}
export function Followups({ due, day, openJob, notify, mutate }) {
  const [limit, more] = useState(5);
  async function later(job) {
    try {
      await mutate((s) => {
        const current = s.jobs.find((j) => j.id === job.id);
        if (!current || current.updated_at !== job.updated_at)
          throw Error("岗位已更新，请重新核对");
        return {
          ...s,
          jobs: s.jobs.map((j) =>
            j === current
              ? {
                  ...j,
                  updated_at: new Date().toISOString(),
                  followupAfter: offset(day, 7),
                }
              : j,
          ),
        };
      });
      notify("7 天后如仍未收到回复会再次提醒");
    } catch (e) {
      notify(e.message, true);
    }
  }
  if (!due.length) return null;
  return (
    <details className="p2 notice">
      <summary>投递满 14 天，尚无回复记录 · {due.length}</summary>
      <small>先核对未关联邮件和平台状态。提醒不会自动发送消息。</small>
      {due.slice(0, limit).map(({ job, day: date, source }) => (
        <div key={job.id} className="p2row">
          <div>
            <strong>
              {job.company} · {job.role}
            </strong>
            <small>
              {source} · 等待 {dayDistance(day, date)} 天
            </small>
          </div>
          <button onClick={() => openJob(job)}>查看投递记录</button>
          <button onClick={() => later(job)}>7 天后提醒</button>
        </div>
      ))}
      {due.length > limit && (
        <button onClick={() => more(limit + 10)}>查看更多待跟进岗位</button>
      )}
    </details>
  );
}
