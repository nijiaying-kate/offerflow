import { dayDistance } from "./model";
import { offset } from "./daily";
import { sourceOf } from "./queueRules";
import { jobFacts } from "./lifecycle";
import { mailboxOf } from "./mail";
import { companyKey, policyFor, eventKey, isDeadline } from "./planRules";
import { kitProgress } from "./kitRules";
export { companyKey };
export function watched(p, name) {
  return !!name && p?.targets?.some((x) => companyKey(x) === companyKey(name));
}
export function goalFor(p, day) {
  const g = p?.goal || {};
  return g.until && g.until < day ? { hold: g.hold } : g;
}
export function readGoal(q, day) {
  const out = {};
  if (/状态不好|轻松|简单一点|累了/.test(q)) out.mode = "light";
  else if (/休息|放假/.test(q)) out.mode = "rest";
  else if (/科研优先|论文优先/.test(q)) out.mode = "research";
  else if (/冲刺|集中处理/.test(q)) out.mode = "sprint";
  else if (/正常模式/.test(q)) out.mode = "auto";
  if (/(只|优先|专注|集中).{0,8}日本/.test(q)) out.market = "JP";
  if (/(只|优先|专注|集中).{0,8}(国内|中国)/.test(q)) out.market = "CN";
  if (/(等|先别|暂不|改完).{0,22}(简历|老师|投递)/.test(q)) out.hold = true;
  const focus = q.match(
    /(?:优先准备|重点准备|重点关注|主攻|优先处理)\s*([^，。、,！!？?]{1,100})/,
  );
  if (focus && !out.market) out.focus = focus[1].trim();
  if (!Object.keys(out).length) return null;
  out.until = /这周|本周/.test(q)
    ? offset(day, (7 - new Date(day + "T12:00").getDay()) % 7)
    : /今天|今日|今晚/.test(q) || out.mode
      ? day
      : "";
  return out;
}
export function preference(row, p, day) {
  const g = goalFor(p, day),
    j = row.job;
  const title = j ? j.company + " " + j.role : row.mail?.subject || "";
  const match = g.focus && companyKey(title).includes(companyKey(g.focus));
  const region = row.region || (j && sourceOf(j)[1]);
  return (
    (match ? 400 : 0) +
    (policyFor(p, j).weight || (watched(p, j?.company) ? 180 : 0)) +
    (g.market && region === g.market ? 100 : 0)
  );
}
const isOptional = (r) => /^可选/.test(r.mail?.subject || "");
const readyKinds = ["deadline", "interview", "assessment", "apply"];
export function milestones(rows, day, planning) {
  const first = rows[0],
    due = first.at.slice(0, 10),
    left = dayDistance(due, day);
  const names = new Set(rows.map((x) => x.kind));
  const application = names.has("apply") || names.has("deadline");
  const exam = names.has("assessment"),
    interview = names.has("interview");
  const prep = [
    application && "核对报名状态与材料",
    exam && "预留测评时间",
    interview && "准备面试",
  ]
    .filter(Boolean)
    .join("、");
  const policy = policyFor(planning, first.job);
  const complex =
    policy.weight >= 180 ||
    names.size > 1 ||
    watched(planning, first.job?.company) ||
    first.job?.priority === "high";
  const appointment = !application && rows.every((r) => !r.limit);
  const hold = policy.hold && application;
  const steps = [
    [
      complex ? 21 : 14,
      application ? "核实资格、研究企业和所需材料" : "确认选考要求与可用时间",
    ],
    [7, application ? "完成定制简历和 ES 初稿" : "整理面试案例或进行测评练习"],
    [5, exam || interview ? prep : "核实笔试、测评与面试要求"],
    [3, application ? prep + (hold ? "，等待简历修订" : "，整理交审") : prep],
    [
      1,
      appointment
        ? "核对预约时间、设备和所需材料"
        : hold
          ? "核实简历进度与截止风险"
          : "争取完成并核对回执",
    ],
    [0, appointment ? "按时参加，记录复盘" : "检查遗漏、确认结果和处理异常"],
  ];
  const batch = JSON.stringify([
    first.mail ? "mail" : "job",
    first.mail?.id || first.job?.id,
    first.job?.id,
    first.at,
    [
      ...new Set([
        ...names,
        ...(first.mail?.actions || [])
          .filter(
            (a) => a.done && a.at === first.at && readyKinds.includes(a.kind),
          )
          .map((a) => a.kind),
      ]),
    ].sort(),
  ]);
  return steps.map(([n, label]) => {
    const key = batch + "@" + n;
    return {
      key,
      label,
      day: offset(due, -n),
      active: left <= n,
      done: !!planning?.completed?.includes(key),
    };
  });
}
export function calendarPlans(
  agenda,
  day,
  planning,
  ranked = [],
  state = {},
  observed = new Map(),
) {
  const packs = new Map(state.applicationForms?.map((f) => [f.jobId, f]));
  const receipts = new Set(
    state.mail
      ?.filter((m) => m.jobId && m.actions.some((a) => a.kind === "receipt"))
      .map((m) => m.jobId),
  );
  const groups = new Map(),
    byJob = new Map(ranked.map((r) => [r.job.id, r]));
  const noticeKey = (r) => JSON.stringify([r.mail?.id, r.at]);
  const limitsByNotice = new Set(
    agenda
      .filter((r) => r.mail && !r.uncertain && isDeadline(r))
      .map(noticeKey),
  );
  for (const r of agenda) {
    if (
      !r.at ||
      r.uncertain ||
      !readyKinds.includes(r.kind) ||
      isOptional(r) ||
      r.at.slice(0, 10) < day
    )
      continue;
    if (
      !r.mail &&
      byJob.get(r.job?.id)?.bucket === "不考虑" &&
      !policyFor(planning, r.job).hold
    )
      continue;
    const key =
      isDeadline(r) || limitsByNotice.has(noticeKey(r))
        ? eventKey(r)
        : JSON.stringify(["meeting", r.mail?.id || r.job?.id, r.at]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const plans = [];
  for (const rows of groups.values()) {
    // Prefer the original notice so the source checklist stays accessible.
    rows.sort((a, b) => Number(!!b.mail) - Number(!!a.mail));
    const r = rows[0],
      steps = milestones(rows, day, planning);
    const active = steps.filter((s) => !s.done && s.active);
    // Older suggested dates are references, not a debt to work through in reverse.
    const current = steps.filter((s) => s.active).at(-1);
    const upcoming = steps.find((s) => !s.active && !s.done);
    const next = {
      ...((!current?.done && current) || upcoming || steps.at(-1)),
    };
    const j = r.job,
      f = packs.get(j?.id),
      kit = f && kitProgress(j, f);
    const policy = policyFor(planning, j);
    const finishedApplication = rows.some((x) =>
      x.mail?.actions.some(
        (a) => a.done && a.kind === "deadline" && a.at === x.at,
      ),
    );
    const apply = rows.some(
      (x) =>
        x.kind === "deadline" || (x.kind === "apply" && !finishedApplication),
    );
    const exam = rows.some((x) => x.kind === "assessment");
    const interview = rows.some((x) => x.kind === "interview");
    const info = j && jobFacts(j, observed.get(j.r_agent?.platform_id));
    const verify =
      apply && (info?.receipt || info?.submitted || receipts.has(j?.id));
    const ready =
      (kit && kit.done === kit.total) ||
      j?.direct_ready ||
      j?.materials_status === "resume_ready";
    const draft = j?.journey?.ai;
    const progress = [];
    if (apply) {
      if (verify) progress.push("核对报名回执与补件要求");
      else if (policy.hold) progress.push("仅准备材料，核对暂缓风险");
      else if (ready) progress.push("核对报名状态与最终附件");
      else if (kit) {
        const pending = kit.steps.find((x) => !f.checks.includes(x));
        progress.push(
          "继续申请包 " +
            kit.done +
            "/" +
            kit.total +
            " · " +
            (pending || "复核网申问答"),
        );
      } else if (draft?.letter || draft?.documents?.length)
        progress.push("核对已有申请稿");
      else if (!j || exam || interview) progress.push("核对报名状态与材料");
    }
    if (exam)
      progress.push(
        rows.some((x) => x.kind === "assessment" && x.limit && !x.duration)
          ? "预留测评时间，核实官方时长"
          : "预留测评时间",
      );
    if (interview) progress.push(draft?.prep ? "练习已有面试题" : "准备面试");
    if (progress.length && next.active) next.label = progress.join("、");
    if (!apply && finishedApplication && !exam && !interview)
      next.label = "核对实际投递记录";
    const complete =
      steps.every((s) => s.done) || (!!current?.done && !upcoming);
    const limits = rows.filter((x) => x.limit);
    const draftExists = !!(draft?.letter || draft?.documents?.length);
    const tasks = [
      apply &&
        (verify || ready
          ? 5
          : draftExists
            ? 10
            : policy.type === "dream"
              ? 50
              : policy.type === "backup"
                ? 15
                : 30),
      exam && 10,
      interview && (draft?.prep ? 20 : 45),
    ].filter(Boolean);
    const effort =
      (tasks.reduce((a, b) => a + b, 0) || 5) +
      limits.reduce((n, x) => n + (x.duration || 0), 0);
    const unknown = limits.some((x) => !x.duration);
    const target = rows.some(isDeadline) ? offset(r.at.slice(0, 10), -1) : "";

    const left = dayDistance(r.at.slice(0, 10), day);
    plans.push({
      complete,
      policy,
      effort,
      unknown,
      target,
      verify,
      ready,
      start: Math.min(15, effort),
      row: r,
      rows,
      steps,
      next,
      left,
      title: r.mail?.subject || r.title,
      carry: active.filter((s) => s.day < day).length,
    });
  }
  return plans.sort(
    (a, b) => a.left - b.left || a.row.at.localeCompare(b.row.at),
  );
}
export function adjustments(state, rows, observed = new Map()) {
  const list = [],
    seen = new Map();
  for (const r of rows) {
    if (
      !r.mail ||
      !r.job ||
      !r.at ||
      r.uncertain ||
      !(r.kind === "deadline" || r.limit)
    )
      continue;
    const key = JSON.stringify([mailboxOf(r.mail), r.job.id, r.kind]);
    const old = seen.get(key);
    if (old && old.at !== r.at && old.mail.id !== r.mail.id)
      list.push({
        msg: "同一岗位有不同期限，请核对批次和最新通知",
        mail: r.mail,
        prior: old.mail,
      });
    else if (!old) seen.set(key, r);
  }
  const jobs = new Map(state.jobs.map((j) => [j.id, j]));
  for (const mail of state.mail || []) {
    const j = jobs.get(mail.jobId);
    if (
      mail.actions.some((x) => x.kind === "receipt") &&
      (!j || !jobFacts(j, observed.get(j.r_agent?.platform_id)).submitted)
    )
      list.push({ msg: j ? "收到回执，核实投递记录" : "回执待关联岗位", mail });
    else if (
      mail.actions.some((x) => !x.done) &&
      /延期|延长|延長|改期|取消|中止|延后|変更|キャンセル|reschedul|extended|cancelled/i.test(
        mail.subject,
      ) &&
      !mail.scheduleReview
    )
      list.push({ msg: "核实变更和原安排", mail });
    else if (
      mail.actions.some((x) => !x.done) &&
      /补交|补充材料|追加書類|再提出|additional documents/i.test(
        mail.subject + " " + mail.body.slice(0, 500),
      )
    )
      list.push({ msg: "补件请求，核对所需材料", mail });
  }
  return list;
}
