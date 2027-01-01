import { useState } from "react";
import { Panel, useCall } from "./Assist";
import { completionLimit,agenda, mailboxOf, localTime, newAction } from "./mail";
import { collisions } from "./schedule";
import { languages } from "./writing";
import { languageOf } from "./positioning";
import { redact } from "./knowledge";
const scenes = [
  ["面试改期", /改期|日程変更|再調整|reschedul/i],
  ["面试感谢信", /thank you for (?:interview|meeting)|面试感谢|面接のお礼/i],
  ["薪资沟通", /薪资|待遇|希望年収|給与|salary|compensation/i],
  [
    "补交材料",
    /补交|补充材料|追加書類|書類の提出|additional documents|send your resume/i,
  ],
  ["婉拒 Offer", /辞退|decline.*offer|婉拒/i],
  ["Offer 沟通", /录用|内定|job offer|offer letter/i],
  ["面试时间确认", /时间确认|日程確定|日時の確認|interview confirmation/i],
  ["面试邀请", /面试|面接|面談|interview/i],
  ["猎头推荐", /推荐|求人|紹介|recruit|opportunity/i],
  ["投递跟进", /跟进|進捗|follow.up|application status/i],
  ["接受 Offer", null],
  ["一般回复", null],
];
export function sceneFor(mail) {
  const match = (s) => scenes.find(([, re]) => re?.test(s))?.[0];
  return (
    match(mail.subject) ||
    match(mail.body.slice(0, 1800)) ||
    (mail.actions.some((x) => x.kind === "interview") ? "面试邀请" : "一般回复")
  );
}
export function contacts(state, row) {
  const key = (s) =>
    s
      .trim()
      .toLowerCase()
      .match(/[\w.+-]+@[\w.-]+\.\w+/)?.[0] || s.trim().toLowerCase();
  if (!key(row.from)) return [];
  return (state.mail || [])
    .filter(
      (m) =>
        mailboxOf(m) === mailboxOf(row) &&
        key(m.from) === key(row.from) &&
        m.id !== row.id,
    )
    .sort((a, b) => b.updated.localeCompare(a.updated));
}
export function openings(state, row, now = Date.now()) {
  const rows = agenda({
    jobs: [],
    mail: [...(state.mail || []).filter((m) => m.id !== row.id), row],
  });
  const clock = localTime(now);
  const conflicts = collisions(rows, clock).filter((pair) =>
    pair.some((x) => x.mail.id === row.id),
  );
  const slots = [];
  for (let i = 0; i < 8 && slots.length < 4; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() + i);
    if ([0, 6].includes(d.getDay())) continue;
    for (const h of [10, 14, 16]) {
      d.setHours(h, 0, 0, 0);
      if (d.getTime() <= now + 3600000 || slots.length >= 4) continue;
      const slot = { kind: "interview", at: localTime(d.getTime()) };
      if (!collisions([...rows, slot], clock).some((p) => p.includes(slot)))
        slots.push(slot.at);
    }
  }
  return { conflicts, slots };
}
function Reply({ state, row, setRow, job, notify }) {
  const detected = languageOf(row.subject + " " + row.body.slice(0, 300));
  const draft = row.replyDraft || {
    text: "",
    scene: sceneFor(row),
    language: detected === "跟随岗位" ? "中文" : detected,
    next: "",
    follow: "",
  };
  const [excerpt, quote] = useState(""),
    [instructions, write] = useState("");
  const { call, busy, status } = useCall();
  const history = contacts(state, row);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { conflicts, slots } = openings(state, row);
  const patch = (changes) =>
    setRow((current) => ({
      ...current,
      replyDraft: { ...draft, ...current.replyDraft, ...changes },
    }));
  const input = {
    scene: draft.scene,
    language: draft.language,
    company: job?.company || "",
    role: job?.role || "",
    excerpt: redact(excerpt),
    instructions: redact(instructions),
  };
  const times = row.actions.filter(
    (a) => a.kind === "interview" && !completionLimit(a,row) && a.at && !a.done,
  );
  return (
    <>
      <div className="assistRow">
        <select
          aria-label="沟通场景"
          disabled={busy}
          value={draft.scene}
          onChange={(e) => patch({ scene: e.target.value })}
        >
          {scenes.map(([s]) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select
          aria-label="回复语言"
          disabled={busy}
          value={draft.language}
          onChange={(e) => patch({ language: e.target.value })}
        >
          {languages.slice(1).map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      {!!history.length && (
        <details>
          <summary>同一邮箱的往来 · {history.length} 封</summary>
          {history.map((m) => {
            const j = state.jobs.find((x) => x.id === m.jobId);
            return (
              <p key={m.id}>
                {m.receivedAt?.slice(0, 10)} {m.subject} ·{" "}
                {j ? j.company + " / " + j.role : "未关联"} {m.replyDraft?.next}
              </p>
            );
          })}
        </details>
      )}
      {times.map((a, i) => (
        <div key={i}>
          邀请时间 · {a.at} {a.uncertain ? "待核对" : zone}
        </div>
      ))}
      {conflicts.map(([a, b], i) => (
        <strong key={i}>
          日程冲突 · {a.at} {a.title} / {b.at} {b.title}
        </strong>
      ))}
      <details>
        <summary>选择可参加时段 · {zone}</summary>
        <small>
          仅排除本地已确认的面试和测评，每段 60
          分钟。选择前核对个人日历与来信时区。
        </small>
        <div className="assistRow">
          {slots.map((s) => (
            <button
              type="button"
              key={s}
              disabled={busy}
              onClick={() =>
                write((instructions + "\n可参加 " + s + " " + zone).trim())
              }
            >
              {s.replace("T", " ")}
            </button>
          ))}
        </div>
      </details>
      <textarea
        aria-label="来信相关摘录"
        maxLength={3000}
        disabled={busy}
        placeholder="仅粘贴回复所需的来信片段（可选）"
        value={excerpt}
        onChange={(e) => quote(e.target.value)}
      />
      <textarea
        aria-label="我的回复意向"
        maxLength={2000}
        disabled={busy}
        placeholder="我的意向、确认过的时间、待遇或需询问的条件"
        value={instructions}
        onChange={(e) => write(e.target.value)}
      />
      <small>
        仅发送所选场景、语言、公司岗位、上方摘录和你的意向。核对后复制，使用下方保存按钮保留草稿，不自动发送。
      </small>
      <button
        type="button"
        disabled={busy || !instructions.trim()}
        onClick={() => {
          if (!draft.text || window.confirm("用新回复替换当前草稿？"))
            call("correspondence", input, (r) => patch({ text: r.document }));
        }}
      >
        起草回复 · 1 次调用
      </button>
      {status}
      <textarea
        aria-label="邮件回复草稿"
        maxLength={30000}
        disabled={busy}
        value={draft.text}
        onChange={(e) => patch({ text: e.target.value })}
      />
      <button
        type="button"
        disabled={!draft.text.trim()}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(draft.text);
            notify("已复制草稿");
          } catch {
            notify("请手动复制");
          }
        }}
      >
        复制回复
      </button>
      <div className="assistRow">
        <input
          aria-label="下次沟通内容"
          maxLength={1000}
          value={draft.next}
          onChange={(e) => patch({ next: e.target.value })}
          placeholder="下次跟进内容"
        />
        <input
          type="datetime-local"
          aria-label="下次跟进时间"
          value={draft.follow}
          onChange={(e) => patch({ follow: e.target.value })}
        />
        <button
          type="button"
          disabled={
            !draft.follow ||
            row.actions.length >= 30 ||
            row.actions.some(
              (a) => a.at === draft.follow && a.kind === "followup",
            )
          }
          onClick={() =>
            setRow({
              ...row,
              actions: [
                ...row.actions,
                {
                  ...newAction(),
                  at: draft.follow,
                  uncertain: false,
                  evidence: draft.next || draft.scene,
                },
              ],
            })
          }
        >
          添加到本地安排
        </button>
      </div>
    </>
  );
}
export default function Correspondence(props) {
  return (
    <Panel
      label={
        "沟通助手 · " + (props.row.replyDraft?.scene || sceneFor(props.row))
      }
    >
      <Reply {...props} />
    </Panel>
  );
}
