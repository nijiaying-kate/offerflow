import { completionLimit, sortTime, reviseMail, mailSchema, mailboxOf } from "./mail";
const typeOf = (m) => {
  const text = (
    m.subject +
    "\n" +
    m.body.split(/(?:-----Original Message-----|From:|发件人：|^>)/im)[0]
  ).slice(0, 2000);
  if (!/面[试試谈談接]|interview/i.test(text)) return "";
  if (
    /改期|调整至|调整为|延期|改为|重新安排|变更|変更|再調整|振替|延期|reschedul|postpon|moved to/i.test(
      text,
    )
  )
    return "move";
  return /取消|中止|キャンセル|cancell?(?:ed|ation)/i.test(text)
    ? "cancel"
    : "";
};
export function changes(state) {
  const notices = [],
    slots = new Map();
  for (const m of state.mail || []) {
    const type = m.scheduleReview ? "" : typeOf(m);
    if (type && m.actions.some((a) => !a.done)) {
      notices.push({ mail: m, type });
      continue;
    }
    if (!m.jobId) continue;
    m.actions.forEach((a, index) => {
      if (completionLimit(a,m) || a.kind !== "interview" || a.done || !a.at) return;
      if (!slots.has(m.jobId)) slots.set(m.jobId, []);
      slots.get(m.jobId).push({ mail: m, index, at: a.at });
    });
  }
  return notices.map((n) => ({
    ...n,
    options: (slots.get(n.mail.jobId) || []).filter(
      (x) =>
        mailboxOf(n.mail) === mailboxOf(x.mail) &&
        (!n.mail.receivedAt ||
          !x.mail.receivedAt ||
          Date.parse(x.mail.receivedAt) <= Date.parse(n.mail.receivedAt)),
    ),
  }));
}
export const noticeSlots = (m) =>
  m.actions
    .map((a, i) => ({ ...a, index: i }))
    .filter((a) => a.kind === "interview" && !completionLimit(a,m) && !a.done);
export function confirmChange(s, change, option, at, actionIndex) {
  const current = changes(s).find((c) => c.mail.id === change.mail.id);
  if (!current || current.mail.updated !== change.mail.updated)
    throw Error("通知已更新，请重新核对");
  const m = current.mail;
  if (!option) return reviseMail(s, m, { ...m, scheduleReview: "ignore" });
  const old = current.options.find(
    (x) =>
      x.mail.id === option.mail.id &&
      x.index === option.index &&
      x.mail.updated === option.mail.updated &&
      x.at === option.at,
  );
  if (!old) throw Error("原日程已变化，请重新选择");
  const move = current.type === "move";
  if (move && !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(at))
    throw Error("请确认新的日期和时间");
  const prior = old.mail;
  const revised = reviseMail(s, prior, {
    ...prior,
    actions: prior.actions.map((a, i) =>
      i === old.index ? { ...a, done: true } : a,
    ),
  });
  const slots = noticeSlots(m);
  if (slots.length > 1 && !slots.some((a) => a.index === actionIndex))
    throw Error("请选择通知中的具体场次");
  const index = slots.length > 1 ? actionIndex : (slots[0]?.index ?? -1);
  const actions = m.actions.map((a, i) =>
    i === index ||
    (index < 0 &&
      m.actions.length === 1 &&
      !a.at &&
      ["result", "followup"].includes(a.kind))
      ? { ...a, done: true }
      : a,
  );
  if (move) {
    const replacement = {
      minutes: actions[index]?.minutes ?? prior.actions[old.index].minutes,
      kind: "interview",
      at,
      done: false,
      uncertain: false,
      evidence: "已确认改期 · " + old.at + " → " + at,
    };

    if (index >= 0)
      actions[index] = {
        ...replacement,
        evidence: (replacement.evidence + " " + actions[index].evidence).slice(
          0,
          1000,
        ),
      };
    else actions.push(replacement);
  }
  return reviseMail(
    revised,
    m,
    mailSchema.parse({ ...m, actions, scheduleReview: current.type }),
  );
}
export function appointmentEnds(row) {
  if (
    row.limit || row.uncertain ||
    row.at?.length !== 16 ||
    !["interview", "assessment"].includes(row.kind)
  )
    return null;
  return Date.parse(row.at) + (row.minutes || 60) * 60000;
}
export function timing(row, clock) {
  if (row.uncertain || !row.at) return "unconfirmed";
  const end = appointmentEnds(row);
  if (end !== null && row.at <= clock && Date.parse(clock) < end)
    return "ongoing";
  return sortTime(row.at) < clock ? "late" : "upcoming";
}
export function collisions(rows, clock) {
  const list = rows
    .map((r) => ({
      r,
      start: Date.parse(r.at),
      end: appointmentEnds(r),
    }))
    .filter((x) => x.end !== null && x.end > Date.parse(clock))
    .sort((a, b) => a.start - b.start);
  const conflicts = [];
  for (let i = 0; i < list.length; i++) {
    for (let k = i + 1; k < list.length && list[k].start < list[i].end; k++) {
      conflicts.push([list[i].r, list[k].r]);
    }
  }
  return conflicts;
}
