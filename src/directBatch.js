import { newJob, stateSchema } from "./model";
import { directCountry, directQueue } from "./directChannels";

// Merge only explicitly selected fields. Never import status, identifiers,
// application history or submitted documents from a draft batch.
export function prepareDirectBatch(state, data) {
  if (data?.format !== "OfferFlow JP drafts 1" || !Array.isArray(data.items) ||
      !data.items.length || data.items.length > 100) throw Error("请选择日本官网岗位草稿文件");
  const seen = new Set();
  const changes = data.items.map((row) => {
    const { company, role, job_link, location, direct_hiring, direct_cohort,
      direct_deadline_rule, direct_checked, deadline, direct_cutoff_time,
      priority, next_action, direct_question, direct_draft, notes } = row;
    if (!job_link?.startsWith("https://") || seen.has(job_link))
      throw Error("官网链接缺失或重复");
    seen.add(job_link);
    const matched = state.jobs.filter(j => directCountry(j) === "JP" && j.job_link === job_link);
    const current = matched[0];
    if (direct_draft?.receipt || direct_draft?.files?.some(f => f.ext !== "pdf"))
      throw Error("草稿仅支持 PDF 附件，不可包含回执");
    if (row.update) {
      if (matched.length !== 1 || current.company !== company || current.role !== role ||
          directQueue(current) !== "pending" || current.submission || current.direct_draft ||
          current.next_action !== row.previous_action || current.notes !== row.previous_notes)
        throw Error(company + " 的记录已变化或已有草稿，请先核对");
      return { ...current, notes, next_action, direct_draft, direct_question, direct_checked,
        direct_ready: false, updated_at: new Date().toISOString() };
    }
    if (current) throw Error(company + " 此链接已有记录");
    return newJob({ company, role, job_link, location, direct_hiring, direct_cohort,
      direct_deadline_rule, direct_checked, deadline: deadline || "", direct_cutoff_time,
      priority: priority || "medium", next_action, direct_question, direct_draft, notes,
      source: "公司官网", direct_country: "JP" });
  });
  return stateSchema.shape.jobs.parse(changes);
}

export function applyDirectBatch(state, changes) {
  const records = new Map(changes.map(j => [j.id, j]));
  return { ...state, jobs: [...state.jobs.map(j => records.get(j.id) || j),
    ...changes.filter(j => !state.jobs.some(old => old.id === j.id))] };
}
