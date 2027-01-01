import { brandName } from "./brand";
import { pendingApplication, cutoff, localTime } from "./lifecycle";
import { z } from "zod";
import { extractMailActions } from "./mailDates.js";

export const kinds = {
  interview: "面试",
  assessment: "笔试 / 测评",
  reply: "回复邮件",
  deadline: "材料 / 申请截止",
  followup: "跟进",
  result: "查看结果",
  receipt: "投递回执",
};
const id = z.string().min(1).max(512);
const unique = (rows) => new Set(rows.map((x) => x.id)).size === rows.length;
const timestamp = z.string().datetime();
const at = z
  .string()
  .refine(
    (s) =>
      !s ||
      (/^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d)?$/.test(s) &&
        Number.isFinite(Date.parse(s)) &&
        new Date(s.slice(0, 10) + "T12:00:00Z").toISOString().slice(0, 10) ===
          s.slice(0, 10)),
  );
// Older manual imports predate the dedicated Guopin inbox.
export function mailboxOf(row) {
  if (row.source === "guopin") return "guopin";
  if (row.source === "paste" || row.source === "eml")
    return row.mailbox ?? "outlook";
  return "outlook";
}
export const mailSchema = z.object({
  id,
  replyDraft:z.object({text:z.string().max(30000),language:z.string(),scene:z.string(),follow:z.string(),next:z.string().max(1000)}).optional(),
  scheduleReview: z.enum(["cancel","move","ignore"]).optional(),
  mailbox: z.enum(["outlook", "guopin"]).optional(),
  source: z.enum(["outlook", "gmail", "eml", "paste", "digest", "guopin"]),
  subject: z.string().trim().min(1).max(1024),
  from: z.string().max(512),
  body: z.string().max(30000),
  receivedAt: timestamp.or(z.literal("")),
  jobId: z.string(),
  updated: timestamp,
  actions: z
    .array(
      z.object({
        kind: z.enum(Object.keys(kinds)),
        timeType:z.enum(["deadline","meeting"]).optional(),
        duration:z.number().int().min(1).max(1440).optional(),
        minutes:z.number().int().min(1).max(1440).optional(),
        at,
        evidence: z.string().max(1000),
        uncertain: z.boolean(),
        done: z.boolean(),
      }),
    )
    .min(1)
    .max(30),
});
export const mailList = z.array(mailSchema).refine(unique);
export const interviewList = z
  .array(
    z.object({
      id,
      jobId: z.string(),
      role: z.string().max(1024),
      round: z.string().max(128),
      intro: z.string().max(12000),
      example: z.string().max(12000),
      preparedFor: at.optional(),
      prepDone: z.array(z.enum(["jd","cv","story","review","device"])).max(5).optional(),
      questions: z.string().max(12000),
      feedback: z.string().max(12000),
      improve: z.string().max(12000),
      updated: timestamp,
    }),
  )
  .refine(unique);

export const newAction = () => ({
  kind: "followup",
  at: "",
  evidence: "",
  uncertain: true,
  done: false,
});
export function readMessage(
  { id, subject = "", from = "", body = "", receivedAt = "" },
  source,
  mailbox,
) {
  const base = {
    body: body.trim().slice(0, 30000),
    subject: subject.trim().slice(0, 1024),
    from: from.trim().slice(0, 512),
    receivedAt,
  };
  const actions = extractMailActions({
    ...base,
    source: mailboxOf({ source, mailbox }),
  })
    .slice(0, 30)
    .map((a) => ({
      ...a,
      evidence: a.evidence.slice(0, 1000),
      done: false,
      uncertain: a.uncertain || !a.at || !receivedAt,
    }));
  if (
    actions.length === 1 &&
    actions[0].kind === "result" &&
    !actions[0].at &&
    /(?:エントリー|応募)(?:を)?(?:受け付けました|受付完了)|application (?:has been |was )?received|投递成功|收到.{0,8}简历/i.test(
      base.subject,
    )
  ) {
    Object.assign(actions[0], { kind: "receipt", done: true });
  }
  if (!actions.length && ["outlook", "gmail"].includes(source)) return null;
  return mailSchema.parse({
    ...base,
    source,
    ...(mailbox && { mailbox }),
    id: id
      ? (mailbox === "guopin" ? "guopin-manual-" : "") + source + "-" + id
      : crypto.randomUUID(),
    subject:
      base.subject || base.body.split("\n")[0].slice(0, 90) || "未命名邮件",
    actions: actions.length ? actions : [newAction()],
    jobId: "",
    updated: new Date().toISOString(),
  });
}
export function saveMails(state, incoming) {
  const mail = [...(state.mail || [])];
  for (const row of incoming) {
    if (
      !row ||
      mail.some(
        (m) =>
          m.id === row.id ||
          (mailboxOf(m) === mailboxOf(row) &&
            m.subject === row.subject &&
            m.body === row.body &&
            m.from === row.from &&
            (m.receivedAt === row.receivedAt ||
              (m.source === "paste" &&
                row.source === "paste" &&
                m.receivedAt.slice(0, 10) === row.receivedAt.slice(0, 10)))),
      )
    )
      continue;
    mail.unshift(row);
  }
  return { ...state, mail };
}
export function reviseMail(state, original, revised) {
  const r = state.mail?.find((m) => m.id === original.id);
  if (!r || r.updated !== original.updated)
    throw Error("邮件已变更，请重新打开核对。");
  if (!revised) return { ...state, mail: state.mail.filter((m) => m !== r) };
  if (revised.jobId && !state.jobs.some((j) => j.id === revised.jobId))
    throw Error("关联岗位已移除。");
  return {
    ...state,
    mail: state.mail.map((m) =>
      m !== r ? m : { ...revised, updated: new Date().toISOString() },
    ),
  };
}
export { localTime };
export const sortTime = (at) => (at.length === 10 ? at + "T23:59" : at);

// Legacy mail keeps its original fields. An explicit correction wins over inference.
export function completionLimit(a,m) {
 if(!["interview","assessment"].includes(a.kind)) return false;
 if(a.timeType) return a.timeType==="deadline";
 const evidence=a.evidence||"";
 if(/开始时间|预约时间|面接日時|開始時刻|starts? at|scheduled (?:for|at)/i.test(evidence))return false;
 const limit=/完成期限|截止|最晚|截至|前完成|上限|系统关闭|期限|締切|までに|deadline|complete(?:d)? (?:it )?by|due by/i;
 if(limit.test(evidence)&& !/回复|返信|reply by|rsvp/i.test(evidence))return true;
 return (!evidence||/^(?:日期|时间|日時|date|time|\d)/i.test(evidence)||/AI\s*面试|适性考试|適性検査/i.test(evidence)) && limit.test(m?.subject||"") && !/回复|返信|reply by|rsvp/i.test(m.subject);
}
export function actionTitle(a,m){
 return completionLimit(a,m)?(a.kind==="interview"?"面试完成期限":"测评完成期限"):kinds[a.kind]
}
export function agenda(state, observed = new Map(), facts) {
  const jobs = new Map(state.jobs.map((j) => [j.id, j]));
  const rows = [];
  for (const mail of state.mail || []) {
    const job = jobs.get(mail.jobId);
    mail.actions.forEach((action, i) => {
      if (!action.done)
        rows.push({
          id: mail.id + "-" + i,
          at: action.at,
          minutes: action.minutes,
          duration: action.duration,
          kind: action.kind,
          uncertain: action.uncertain || !action.at,
          limit:completionLimit(action,mail),
          label: actionTitle(action,mail),
          title: job ? [job.company, job.role].join(" · ") : mail.subject,
          job,
          mail,
          index: i,
        });
    });
  }
  for (const job of jobs.values()) {
    if (
      job.is_archived ||
      ["offer", "rejected", "abandoned"].includes(job.status)
    )
      continue;
    const add = (kind, at, label) => {
      if (!at || !Number.isFinite(Date.parse(at))) return;
      rows.push({
        id: job.id + "-" + kind,
        title: job.company + " · " + job.role,
        job,
        kind,
        at,
        label,
      });
    };
    const info = facts?.get(job);
    if (job.deadline && (info?.pending ?? pendingApplication(job, observed.get(job.r_agent?.platform_id))))
      add("apply", info?.end ?? cutoff(job), "申请截止");
    if (job.journey?.due) {
      const t = job.journey.due;
      add(
        "task",
        t.length > 16 && Number.isFinite(Date.parse(t)) ? localTime(t) : t,
        job.next_action || "跟进岗位",
      );
    }
  }
  return rows.sort((a, b) =>
    (sortTime(a.at) || "9999").localeCompare(sortTime(b.at) || "9999"),
  );
}

export function relatedJobs(jobs, mail) {
  const source = (
    mail.subject +
    " " +
    mail.from +
    " " +
    mail.body
  ).toLowerCase();
  return jobs.filter(
    (j) =>
      !j.is_archived &&
      j.company.trim().length >= 2 &&
      source.includes(j.company.trim().toLowerCase()),
  );
}

export function calendarFile(item, index) {
  const a = item.actions[index];
  if (!a.at || a.uncertain) return "";
  const date = (d) =>
    new Date(d).toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const text = (s) =>
    s.replace(/[\\;,]/g, (c) => "\\" + c).replace(/[\r\n]+/g, " ");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//OfferFlow//Mail//EN",
    "BEGIN:VEVENT",
    "UID:" + text(item.id) + "-" + index + "@offerflow",
    "DTSTAMP:" + date(Date.now()),
    a.at.length > 10
      ? "DTSTART:" + date(a.at)
      : "DTSTART;VALUE=DATE:" + a.at.replaceAll("-", ""),
    ...(!completionLimit(a,item)&&a.at.length>10&&a.minutes&&["interview","assessment"].includes(a.kind)?["DTEND:"+date(Date.parse(a.at)+a.minutes*60000)]:[]),
    "SUMMARY:" + text(actionTitle(a,item) + " · " + item.subject),
    ...(a.at.length > 10 ? ["-P1D", "-PT1H"] : ["-PT15H"]).flatMap((t) => [
      "BEGIN:VALARM",
      "TRIGGER:" + t,
      "ACTION:DISPLAY",
      "DESCRIPTION:" + brandName,
      "END:VALARM",
    ]),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
