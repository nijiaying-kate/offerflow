import { applicationDay, dayDistance, dateKey } from "./model";
import { hasSubmission, awaitingReply } from "./lifecycle";
import { isMynavi } from "./mynavi";
import { isLinked } from "./linkedinJobs";
import { directCountry } from "./directChannels";

export const channelName = (j) =>
  directCountry(j) === "JP"
    ? "日本官网"
    : isMynavi(j)
      ? "Mynavi"
      : isLinked(j)
        ? "LinkedIn"
        : j.source || "手动添加";
export function outcomes(state, observed = new Map(), facts) {
  const snapshots = new Map(
    state.deskResumes?.map(({ id, file }) => [id, file]),
  );
  const messages = new Map();
  for (const m of state.mail || []) {
    if (!m.jobId) continue;
    const entries = messages.get(m.jobId) || [];
    entries.push(m);
    messages.set(m.jobId, entries);
  }
  const rows = [];
  for (const job of state.jobs) {
    const obs = observed.get(job.r_agent?.platform_id);
    const info = facts?.get(job);
    if (!(info?.submitted ?? hasSubmission(job, obs))) continue;
    const history = new Set([job.status, ...job.events.map((e) => e.status)]);
    const day = applicationDay(job);
    const versionId = job.desk?.snapshotId || job.confirmedSnapshotId;
    const archive = snapshots.get(versionId);
    const invites = (messages.get(job.id) || []).filter(
      (m) =>
        !day ||
        !m.receivedAt ||
        new Date(m.receivedAt) >= new Date(day + "T00:00:00"),
    );
    const replies = invites.filter((m) =>
      m.actions.some(
        (a) =>
          ["interview", "assessment", "reply"].includes(a.kind) ||
          (a.kind === "result" &&
            /选考结果|面试结果|录用|未通过|選考結果|不採用|内定|not selected|not moving forward|we regret|job offer|interview outcome/i.test(
              m.subject + " " + a.evidence,
            )),
      ),
    );
    const response = replies.length > 0;
    const dates = {
      offer: [],
      interview: [],
      reply: replies
        .filter((m) => m.receivedAt)
        .map((m) => dateKey(new Date(m.receivedAt))),
    };
    for (const event of job.events) {
      const stamp = dateKey(new Date(event.at));
      if (event.status === "offer") dates.offer.push(stamp);
      if (event.status === "interviewing") dates.interview.push(stamp);
      if (
        ["assessment", "rejected", "interviewing", "offer"].includes(
          event.status,
        )
      )
        dates.reply.push(stamp);
    }
    const offer = history.has("offer"),
      interview = history.has("interviewing");
    rows.push({
      job,
      day,
      source: channelName(job),
      dates,
      employer:
        job.employerType?.trim() || job.guopin?.owner?.trim() || "未分类",
      direction: job.role_category?.trim() || "未分类",
      version: archive?.name || "",
      versionId: archive ? versionId : "",
      versionDate: archive?.updated_at,
      offer,
      interview,
      reply:
        response ||
        offer ||
        interview ||
        history.has("assessment") ||
        history.has("rejected"),
      waiting: info?.waiting ?? awaitingReply(job, obs, true),
    });
  }
  return rows;
}
export function aggregate(rows) {
  let replies = 0,
    interviews = 0,
    offers = 0;
  for (const row of rows) {
    replies += Number(row.reply);
    interviews += Number(row.interview);
    offers += Number(row.offer);
  }
  return { total: rows.length, replies, interviews, offers };
}
export function grouped(rows, field) {
  const groups = new Map();
  for (const row of rows) {
    const key = field === "version" ? row.versionId : row[field];
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return Array.from(groups, ([key, items]) => ({
    key,
    title: items[0][field] || "版本未知",
    updated: field === "version" && items[0].versionDate,
    items,
    ...aggregate(items),
  })).sort((a, b) => b.total - a.total);
}
export function followups(rows, day) {
  return rows
    .filter(
      (r) =>
        r.day &&
        r.waiting &&
        !r.reply &&
        dayDistance(day, r.day) >= 14 &&
        (!r.job.followupAfter || day >= r.job.followupAfter),
    )
    .sort((a, b) => a.day.localeCompare(b.day));
}
