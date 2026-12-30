import { mailList, interviewList } from "./mail";
import { exclusionReason } from "./guopinExclusions";
import { z } from "zod";
import { searches } from "../extension/search.js";

export const STATUSES = [
  "to_review",
  "to_apply",
  "resume_in_progress",
  "applied",
  "assessment",
  "interviewing",
  "waiting_for_response",
  "offer",
  "rejected",
  "abandoned",
];
export const PRIORITIES = ["high", "medium", "low", "unsure"];
export const MATERIAL_STATUSES = [
  "not_started",
  "needs_tailored_resume",
  "resume_ready",
  "needs_additional_materials",
  "final_version_submitted",
];
export const MATERIAL_TYPES = [
  "education",
  "internship",
  "work_experience",
  "project",
  "research",
  "skill",
  "achievement",
  "self_introduction",
  "star_story",
  "behavioral_example",
  "failure_reflection",
  "career_motivation",
];
export const label = (value) =>
  value.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
export const today = () => dateKey(new Date());
export function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function monday(date = new Date()) {
  const d = new Date(date);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dateKey(d);
}
export function dayDistance(date, base = today()) {
  return Math.round(
    (Date.parse(`${date}T12:00:00Z`) - Date.parse(`${base}T12:00:00Z`)) /
      86400000,
  );
}
export const formatDate = (value) =>
  value
    ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "No date";
export function safeUrl(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}
export function validDate(value) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value
  );
}
const text = z.string().max(500000).default("");
const date = z
  .string()
  .refine((v) => !v || validDate(v), "Use a valid date")
  .default("");
const url = z
  .string()
  .refine((v) => !v || !!safeUrl(v), "Use an http:// or https:// link")
  .default("");
const base = {
  id: z.string().min(1),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
};
const originalSchema = z.object({name:z.string().min(1).max(512).regex(/^[^/\\]+[.](?:docx?|pdf)$/i),ext:z.enum(["doc","docx","pdf"]),data:z.string().max(11184812).regex(/^[A-Za-z0-9+/]+={0,2}$/)}).refine(o=>o.data.length%4===0&&o.name.toLowerCase().endsWith("."+o.ext));
const submissionSchema = z.object({
  files: z.array(originalSchema.refine(file => file.ext !== "pdf" || file.data.startsWith("JVBERi0"))),
  no_file: z.boolean().optional(),
  motivation: text.optional(),
  answers: text.optional(),
  receipt: text.optional(),
}).refine(record => !record.no_file || !record.files.length);
export const guopinDecisionSchema = z.object({
  posting: z.string().regex(/^\d{1,30}$/),
  label: z.enum(["能投", "条件投", "暂缓", "备选"]),
  reason: z.string().trim().min(1).max(800),
  quota: z.string().trim().min(1).max(500),
  reviewed: z.string().refine(validDate),
  order: z.number().int().positive(),
  priorityOrder: z.number().int().positive().optional(),
  portal: z.string().max(1024).refine(v => safeUrl(v).startsWith("https://")).optional(),
}).strict();
const jobSchema = z.object({
  submission: submissionSchema.optional(),
  direct_question: z.string().trim().max(400).optional(),
  direct_draft: submissionSchema.optional(),
  gpSelected: z.string().datetime().optional(),
  gpPrepared: z.string().datetime().optional(),
  direct_ready: z.boolean().optional(),
  direct_favorite: z.boolean().optional(),
  desk: z.object({
    group: text, limit: z.number().int().positive().optional(), choice: z.number().int().positive().optional(),
    later: z.boolean().optional(), uncertain:z.boolean().optional(),
    checked:z.string().optional(), resumeId:text, receipt:text, recorded:z.string().datetime().optional(),
    snapshotId:z.string().optional()
  }).optional(),
  guopin:z.object({decision:guopinDecisionSchema.optional(),owner:text,contract:text,eligible:text,signer:text,proof:text,business:text,hours:text,growth:text,pay:text,checked:z.boolean().optional()}).optional(),
  ...base,
  company: z.string().trim().min(1),
  role: z.string().trim().min(1),
  status: z.enum(STATUSES),
  priority: z.enum(PRIORITIES),
  role_category: text,
  location: text,
  journey:z.object({ai:z.object({
    brief:z.string().optional(),strategy:z.string().optional(),letter:z.string().optional(),prep:z.string().optional(),
    decision:z.string().optional(), evidence:z.string().optional(), gaps:z.string().optional(),
    report:z.string().optional(), sources:z.string().optional(), checks:z.string().optional(),
    resumeId:z.string().optional(), question:z.string().optional(),
    turns:z.array(z.object({round:z.string(),question:z.string(),answer:z.string(),feedback:z.string(),at:z.string()})).optional()
  }).optional(),jd:z.string(),research:z.string(),due:z.string(),log:z.array(z.object({at:z.string(),note:z.string()}))}).optional(),
  linkedin_term:text.optional(),
  linkedin_jd:text.optional(),
  linkedin_country:z.enum(["JP","CN"]).optional(),
  external_url:url.optional(),easy_apply:z.boolean().optional(),
  direct_country:z.enum(["JP","CN"]).optional(),
  direct_hiring: z.enum(["graduate","experienced","both","intern"]).optional(),
  direct_cohort: z.string().max(100).optional(),
  direct_deadline_rule: z.enum(["unpublished","capacity","ongoing","portal","closed"]).optional(),
  direct_cutoff_time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$|^$/).optional(),
  direct_checked: z.preprocess(v => v === "" ? undefined : v, z.string().refine(validDate).optional()),
  direct_receipt_pending: z.boolean().optional(),
  direct_linkedin: z.enum(["applied","not_applied"]).optional(),
  registering:z.boolean().optional(),
  applied_date: date.optional(),
  requested_at: z.string().datetime().optional(),
  open_date: date,
  deadline: date,
  source: text,
  job_link: url,
  next_action: text,
  materials_status: z.enum(MATERIAL_STATUSES),
  notes: text,
  is_archived: z.boolean(),
  import_batch_id: text,
  r_agent: z.object({
    platform_id: text,
    // Preserve historical memberships when opening old workspaces and backups.
    searchGroups: z.array(z.number().int().min(1).max(45)).optional(),
    precisionGroups: z.array(z.number().int().min(1).max(searches.length)).optional(),
    holidayDays: z.number().optional(),
    evidence: z.string().optional(),
    verifiedAt: z.string().optional(),
    observed: text,review_note:z.string().optional(),
    salary: text,
    description: text,
    analysis_hash: text,
    analysis: z.any().nullable().default(null),
  }).optional(),
  events: z.array(
    z.object({ status: z.enum(STATUSES), at: z.string().datetime() }),
  ),
});
const materialSchema = z.object({
  ...base,
  title: z.string().trim().min(1),
  type: z.enum(MATERIAL_TYPES),
  tags: text,
  role_categories: text,
  body: z.string().trim().min(1),
  quantified_results: text,
  resume_phrasing: text,
  interview_phrasing: text,
});
const resumeSchema = z.object({
  ...base,
  name: z.string().trim().min(1),
  role_category: text,
  target_company: text,
  target_role: text,
  job_id: text,
  job_link: url,
  job_description: text,
  job_description_keywords: text,
  matched_material_ids: z.array(z.string()),
  original: originalSchema.optional(),
  is_template: z.boolean().optional(),
  is_role_resume: z.boolean().optional(),
  resume_tab: z.string().trim().min(1).max(40).optional(),
  word_layout: z.object({
    changes: z.record(z.string().regex(/^(0|[1-9]\d{0,4})$/), z.string().max(4000)),
    pdf: z.string().max(1500000).regex(/^JVBERi0[A-Za-z0-9+/=]+$/),
  }).optional(),
  original_preview: z.string().max(1500000).regex(/^JVBERi0[A-Za-z0-9+/=]+$/).optional(),
  pdf_snapshot: z.string().max(1500000).regex(/^JVBERi0[A-Za-z0-9+/=]+$/).optional(),
  tailored: z.boolean().optional(),
  captured_at: z.string().datetime().optional(),
  resume_draft: text,
  resume_file_path: text,
  revision_notes: text,
  is_final_version: z.boolean(),
});
const count = z.number().int().nonnegative();
const reviewSchema = z.object({
  ...base,
  week_start_date: z.string().refine(validDate),
  jobs_discovered: count,
  jobs_imported: count,
  jobs_applied: count,
  interviews_received: count,
  responses_received: count,
  rejections_received: count,
  offers_received: count,
  top_active_opportunities: text,
  main_blockers: text,
  resume_or_strategy_changes: text,
  next_week_priorities: text,
  energy_notes: text,
  freeform_reflection: text,
});
export const rulesSchema = z.object({
  include: text,
  exclude: text,
  locations: text,
  categories: text,
  eligibility: text,
  company_types: text,
  openOnly: z.boolean().default(true),
});
const gpExclusion = z.object({
  id: z.string().min(1),
  company: z.string().trim().min(1),
  targets: z.array(z.string().min(1)).min(1),
});
export const stateSchema = z.object({
  mail: mailList.optional(),
  interviewNotes: interviewList.optional(),
  guopinExclusions: z.array(z.discriminatedUnion("scope", [
    gpExclusion.extend({scope:z.literal("company")}),
    gpExclusion.extend({
      scope:z.literal("job"), role:z.string().trim().min(1),
      location:text, posting:z.string().regex(/^\d*$/),
    }),
  ])).optional(),
  version: z.literal(1),
  platforms:z.array(z.object({
    id:z.string().min(1),country:z.enum(["JP","CN"]),name:z.string().trim().min(1),url,phase:text,
    companies:count.nullable().optional(),roles:count.nullable().optional(),interviews:count.nullable().optional(),offers:count.nullable().optional(),
    last:date,deadline:date,archived:z.boolean().optional(),order:count.optional()
  })).optional(),
  bloomPlans:z.record(z.string(),z.object({d:date.optional(),time:text.optional(),done:z.boolean().optional(),doneAt:count.optional(),scheduledAt:count.optional()})).optional(),
  tasks: z.array(z.object({
    ...base,title:z.string().trim().min(1),project:text,notes:text,deadline:date,
    horizon:z.enum(["auto","short","medium","long"]),priority:z.boolean(),
    status:z.enum(["todo","doing","done"]),completed:z.string().datetime().nullable(),
  })).default([]),
  jobs: z.array(jobSchema),
  library: z.array(z.object({
    key: z.string().min(1), lang: z.enum(["zh","en","ja"]),
    value: z.string().trim().min(1), source: z.string(),
    verified: z.boolean(), updated: z.string().datetime(),
  })).refine(rows => new Set(rows.map(r=>r.lang+":"+r.key)).size === rows.length).optional(),
  materials: z.array(materialSchema),
  resumes: z.array(resumeSchema),
  deskResumes: z.array(z.object({id:z.string(),file:resumeSchema})).optional(),
  reviews: z.array(reviewSchema),
  imports: z.array(
    z.object({
      id: z.string(),
      source: text,
      method: text,
      count,
      created_at: z.string().datetime(),
    }),
  ),
  preferences: rulesSchema,
  mapping: z.record(z.string(), z.string()),
});
export const blankState = () => ({
  version: 1,
  tasks: [],
  jobs: [],
  materials: [],
  resumes: [],
  reviews: [],
  imports: [],
  preferences: {
    include: "",
    exclude: "",
    locations: "",
    categories: "",
    eligibility: "",
    company_types: "",
    openOnly: true,
  },
  mapping: {},
});
export const meta = () => ({
  id: crypto.randomUUID(),
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
});
export function newJob(values = {}) {
  const item = {
    ...meta(),
    company: "",
    role: "",
    status: "to_apply",
    priority: "unsure",
    role_category: "",
    location: "",
    open_date: "",
    deadline: "",
    source: "",
    job_link: "",
    next_action: "",
    materials_status: "not_started",
    notes: "",
    is_archived: false,
    import_batch_id: "",
    ...values,
  };
  return {
    ...item,
    events: values.events || [{ status: item.status, at: item.created_at }],
  };
}
export const newMaterial = () => ({
  ...meta(),
  title: "",
  type: "project",
  tags: "",
  role_categories: "",
  body: "",
  quantified_results: "",
  resume_phrasing: "",
  interview_phrasing: "",
});
export const newResume = (job = {}) => ({
  ...meta(),
  name: job.role ? `${job.company} - ${job.role}` : "",
  role_category: job.role_category || "",
  target_company: job.company || "",
  target_role: job.role || "",
  job_id: job.id || "",
  job_link: job.job_link || "",
  job_description: job.linkedin_jd || "",
  job_description_keywords: "",
  matched_material_ids: [],
  resume_draft: "",
  resume_file_path: "",
  revision_notes: "",
  is_final_version: false,
});
export function applicationDay(job) {
  if (job.applied_date) return job.applied_date;
  const first = [job.requested_at,...job.events.filter(e=>e.status==="applied").map(e=>e.at)].filter(Boolean).sort((a,b)=>Date.parse(a)-Date.parse(b))[0];
  return first ? dateKey(new Date(first)) : "";
}
export function weeklyCounts(jobs, week) {
  const inside = (value) => {
    const d = dayDistance(dateKey(new Date(value)), week);
    return d >= 0 && d < 7;
  };
  const transitioned = (statuses) =>
    jobs.filter((j) =>
      j.events.some((e) => statuses.includes(e.status) && inside(e.at)),
    ).length;
  return {
    jobs_discovered: jobs.filter((j) => inside(j.created_at)).length,
    jobs_imported: jobs.filter((j) => j.import_batch_id && inside(j.created_at))
      .length,
    jobs_applied: jobs.filter(j=>{
      const day=applicationDay(j)
      return day && dayDistance(day,week)>=0 && dayDistance(day,week)<7
    }).length,
    interviews_received: transitioned(["interviewing"]),
    responses_received: transitioned([
      "assessment",
      "interviewing",
      "offer",
      "rejected",
    ]),
    rejections_received: transitioned(["rejected"]),
    offers_received: transitioned(["offer"]),
  };
}
export const newReview = (jobs,week=monday()) => ({
  ...meta(),
  week_start_date: week,
  ...weeklyCounts(jobs, week),
  top_active_opportunities: "",
  main_blockers: "",
  resume_or_strategy_changes: "",
  next_week_priorities: "",
  energy_notes: "",
  freeform_reflection: "",
});
export function upsert(state, collection, entry) {
  const previous = state[collection].find((x) => x.id === entry.id);
  const next = { ...entry, updated_at: new Date().toISOString() };
  if (previous?.guopin && ["role","company","job_link"].some(k=>previous[k]!==next[k])) delete next.guopin;
  if(collection==="jobs" && !previous && next.status==="applied" && !next.events.some(e=>e.status==="applied"))
    next.events=[...next.events,{status:"applied",at:next.updated_at}];
  if (collection === "jobs") {
    if (!next.is_archived && ["to_review","to_apply","resume_in_progress","registering"].includes(next.status) &&
        (!previous || previous.is_archived || ["role","company","job_link","location","source"].some(k => previous[k] !== next[k]))) {
      const reason = exclusionReason(next, state.guopinExclusions);
      if (reason) throw Error(reason + "，请先在国聘网「已归档」中解除排除。");
    }
    if (next.deadline) delete next.direct_deadline_rule;
    else delete next.direct_cutoff_time;
  }
  if(collection==="jobs"&&next.status!=="to_apply"&&next.registering)next.registering=false;
  if (collection === "jobs" && previous)
    next.events =
      previous.status === next.status
        ? previous.events
        : [...previous.events, { status: next.status, at: next.updated_at }];
  if (
    collection === "reviews" &&
    state.reviews.some(
      (x) => x.id !== entry.id && x.week_start_date === entry.week_start_date,
    )
  )
    throw new Error(
      "A review already exists for this week. Open that review to edit it.",
    );
  return stateSchema.parse({
    ...state,
    [collection]: previous
      ? state[collection].map((x) => (x.id === next.id ? next : x))
      : [...state[collection], next],
  });
}
export function removeEntry(state, collection, id) {
  const next = {
    ...state,
    [collection]: state[collection].filter((x) => x.id !== id),
  };
  if (collection === "jobs") {
    for (const key of ["mail", "interviewNotes"]) {
      if (state[key]) next[key] = state[key].map(entry =>
        entry.jobId === id ? { ...entry, jobId:"", updated:new Date().toISOString() } : entry);
    }
  }
  if (collection === "jobs")
    next.resumes = state.resumes.map((x) =>
      x.job_id === id ? { ...x, job_id: "" } : x,
    );
  if (collection === "materials")
    next.resumes = state.resumes.map((x) => ({
      ...x,
      matched_material_ids: x.matched_material_ids.filter((mid) => mid !== id),
    }));
  return next;
}
export function parseBackup(raw) {
  const wrapper = JSON.parse(raw);
  if (wrapper.app !== "OfferFlow")
    throw new Error("This is not an OfferFlow backup.");
  const state = stateSchema.parse(wrapper.data);
  if(wrapper.data.daily_usage!==undefined)state.daily_usage=z.record(z.string().refine(validDate),z.number().int().nonnegative().max(172800000)).parse(wrapper.data.daily_usage);
  for (const collection of [
    "tasks",
    "jobs",
    "materials",
    "resumes",
    "reviews",
    "imports",
  ])
    if (
      new Set(state[collection].map((x) => x.id)).size !==
      state[collection].length
    )
      throw new Error("Backup contains duplicate record IDs.");
  if (
    new Set(state.reviews.map((x) => x.week_start_date)).size !==
    state.reviews.length
  )
    throw new Error("Backup contains duplicate weeks.");
  const ids = new Set(state.jobs.map(j => j.id));
  if (
    [state.mail, state.interviewNotes].some(list => list?.some(x => x.jobId && !ids.has(x.jobId))) ||
    state.resumes.some(
      (r) =>
        (r.job_id && !state.jobs.some((j) => j.id === r.job_id)) ||
        r.matched_material_ids.some(
          (id) => !state.materials.some((m) => m.id === id),
        ),
    )
  )
    throw new Error("Backup contains missing linked records.");
  return state;
}
export function download(content, name, type = "application/json") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
