import { priorityDeadline } from "./guopinRank";
import { employerKey } from "./guopinExclusions";
import { sent } from "./deskRules";
import { validDate } from "./model";

export function deadlineGroup(job) {
  if (job.status === "abandoned") return "已放弃";
  if (sent(job)) return "已投递";
  if (
    job.desk?.uncertain ||
    job.direct_receipt_pending ||
    job.desk?.receipt ||
    job.submission?.receipt
  )
    return "待查回执";
  return "未投递";
}

// Use the original Beijing clock time. Unknown times follow timed entries on the same day.
export function monthlyDeadlines(list, month) {
  const entries = list
    .filter(
      (j) =>
        j.source === "国聘网" &&
        !j.is_archived &&
        j.deadline?.startsWith(month + "-") &&
        validDate(j.deadline),
    )
    .map((job) => {
      const stamp = priorityDeadline(job, true);
      const key =
        stamp.length === 10
          ? stamp + " 99"
          : stamp.length === 16
            ? stamp + ":00"
            : stamp;
      return { job, stamp, key, group: deadlineGroup(job) };
    });
  entries.sort(
    (a, b) =>
      a.key.localeCompare(b.key) ||
      a.job.company.localeCompare(b.job.company, "zh") ||
      a.job.role.localeCompare(b.job.role, "zh"),
  );
  return {
    entries,
    employers: new Set(entries.map((e) => employerKey(e.job.company))).size,
  };
}
