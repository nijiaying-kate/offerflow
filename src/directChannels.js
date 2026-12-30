import { summarize } from "./channels";
import { isLinked, norm } from "./linkedinJobs";
import { isMynavi } from "./mynavi";

// Old tracker entries sometimes have the channel only in Source and Notes.
// Never infer the region of an unrelated job just because it is in Japan.
export function directCountry(job) {
  if (job.direct_country) return job.direct_country;
  if (job.linkedin_country || job.r_agent) return;
  const source = job.source.trim();
  if (/^日本(?:公司|企业|企業)?官网(?:投递)?$/.test(source)) return "JP";
  if (!/^(?:公司|企业|企業)?官[网網](?:投递)?$/.test(source)) return;
  if (
    /官网JP\d{4}\b/i.test(job.notes) ||
    /^(日本|東京|东京|Japan\b|Tokyo\b|JP\b)/i.test(job.location.trim())
  )
    return "JP";
}

const order = ["ready", "review", "pending", "receipt", "sent", "hold", "archive"];

export function directQueue(job) {
  if (job.is_archived) return "archive";
  if (summarize([job]).roles) return "sent";
  if (["rejected", "abandoned"].includes(job.status)) return "hold";
  if (job.direct_receipt_pending) return "receipt";
  if (job.direct_question?.trim()) return "review";
  const draft = job.direct_draft;
  if (job.direct_ready && (draft?.files.length || draft?.no_file) && draft.answers?.trim())
    return "ready";
  return "pending";
}

export function officialLink(job) {
  return isLinked(job) || isMynavi(job) ? job.external_url : job.job_link;
}

export function japanRows(jobs) {
  return jobs
    .filter((j) => directCountry(j) === "JP")
    .map((job) => ({
      job,
      queue: directQueue(job),
      text: norm(
        [
          job.company,
          job.role,
          job.location,
          job.notes,
          job.next_action,
          job.direct_question,
          hiringText(job),
          job.direct_cohort,
          deadlineText(job),
        ].join(" "),
      ),
    }))
    .sort(
      (a, b) =>
        order.indexOf(a.queue) - order.indexOf(b.queue) ||
        (a.job.deadline || "9999").localeCompare(b.job.deadline || "9999") ||
        Number(b.job.priority === "high") - Number(a.job.priority === "high") ||
        a.job.company.localeCompare(b.job.company, "ja"),
    );
}

export const hiringTypes = {
  graduate: "新卒",
  experienced: "中途",
  both: "新卒 / 中途",
  intern: "实习",
};

export const deadlineRules = {
  unpublished: "官网未公布",
  capacity: "招满即止",
  ongoing: "通年招聘",
  portal: "登录后确认",
  closed: "已停止接收",
};

export function hiringText(job) {
  return hiringTypes[job.direct_hiring] || "类型待核实";
}

export function deadlineText(job) {
  if (job.deadline)
    return (
      job.deadline +
      (job.direct_cutoff_time ? " " + job.direct_cutoff_time + " JST" : "")
    );
  return deadlineRules[job.direct_deadline_rule] || "截止日待核实";
}
