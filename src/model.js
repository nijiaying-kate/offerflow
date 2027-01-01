import { validatePrefs } from "./workspacePrefs";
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
const labels = {
  to_review:"待评估", to_apply:"待投递", resume_in_progress:"准备简历中", applied:"已投递", assessment:"笔试中", interviewing:"面试中", waiting_for_response:"等待反馈", offer:"收到 Offer", rejected:"未通过", abandoned:"已停止",
  high:"高", medium:"中", low:"低", unsure:"未确定",
  not_started:"未开始", needs_tailored_resume:"需定制简历", resume_ready:"简历已备好", needs_additional_materials:"需补充材料", final_version_submitted:"已提交最终版",
  education:"教育", internship:"实习", work_experience:"工作经历", project:"项目", research:"研究", skill:"技能", achievement:"成果", self_introduction:"自我介绍", star_story:"STAR 案例", behavioral_example:"行为案例", failure_reflection:"失败复盘", career_motivation:"求职动机",
  jobs_discovered:"发现岗位数", jobs_imported:"导入岗位数", jobs_applied:"投递岗位数", interviews_received:"面试邀请数", responses_received:"回复数", rejections_received:"拒信数", offers_received:"收到 Offer 数",
};
export const label = (value) => Object.hasOwn(labels,value) ? labels[value] :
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
    ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString("zh-CN", {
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
  employerType: z.string().max(160).optional(),
  offerTerms: z.object({
    currency:z.enum(["JPY","CNY"]),
    salary:z.number().finite().nonnegative(), bonus:z.number().finite().nonnegative(),
    deductions:z.number().finite().nonnegative(), rent:z.number().finite().nonnegative(),expenses:z.number().finite().nonnegative(),
    overtime:z.number().finite().min(0).max(744),location:z.string().max(500),growth:z.string().max(5000),
  }).optional(),
  confirmedSnapshotId: z.string().optional(),
  followupAfter: z.string().refine(validDate).optional(),
  submission: submissionSchema.optional(),
  direct_question: z.string().trim().max(400).optional(),
  direct_draft: submissionSchema.optional(),
  gpSelected: z.string().datetime().optional(),
  gpPrepared: z.string().datetime().optional(),
  direct_ready: z.boolean().optional(),
  local_favorite: z.boolean().optional(),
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
    inputs: z.partialRecord(z.enum(["brief","fit","research","strategy","prepare","apply","practice"]),z.string().max(80)).optional(),
    audit:z.object({key:z.string().max(80),verdict:z.enum(["pass","verify","revise"]),feedback:z.string().max(18000)}).optional(),
    letterLanguage:z.string().optional(),
    documents:z.array(z.object({inputKey:z.string().max(80).optional(),at:z.string().datetime(),format:z.string(),language:z.string(),body:z.string(),prompt:z.string().optional(),limit:z.number().int().positive().optional(),unit:z.string().optional(),breaks:z.string().optional()})).optional(),
    researchedCompany:z.string().optional(),
    companyBrief:z.string().optional(),
    researchedAt: z.string().datetime().optional(),
    retrieval: z.string().max(80).optional(),
    citations: z.array(z.object({
      quote: z.string().min(1).max(500),
      ids: z.array(z.string().regex(/^S[1-9][0-9]?$/)).min(1).max(10),
    })).max(40).optional(),
    brief:z.string().optional(),strategy:z.string().optional(),letter:z.string().optional(),prep:z.string().optional(),
    recommendation:z.enum(["prioritize","try","verify","pass"]).optional(),
    strength:z.string().optional(),risk:z.string().optional(),nextStep:z.string().optional(),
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
    financeGroups: z.array(z.number().int().min(1).max(searches.length)).optional(),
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
  lockedParagraphs: z.array(z.object({start:z.number().int().nonnegative(),text:z.string()})).optional(),
  draftLanguage: z.string().optional(),
  basisId: z.string().optional(),
  previousId: z.string().optional(),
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
  fact_links: z.array(z.object({
    key: z.string(), lang: z.enum(["zh","en","ja"]), value: z.string().min(1),
    updated: z.string().datetime(), source: z.string(), title: z.string().optional(),
  })).optional(),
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
const memoryField = z.string().max(300).default("");
const memorySchema = z.object({
  voice: z.string().max(300).optional(),
  ignored:z.array(z.string().max(360)).max(300).optional(),
  roles: memoryField, cities: memoryField, markets: memoryField, employers: memoryField,
  style: memoryField, avoid: memoryField, salary: memoryField,
  enabled: z.boolean().default(true),
  includeFacts: z.boolean().default(false),
  lessons: z.array(z.object({
    id: z.string().min(1), text: z.string().trim().min(1).max(1200),
    updated: z.string().datetime(), active: z.boolean(), share: z.boolean(),
  })).refine(rows=>new Set(rows.map(r=>r.id)).size===rows.length).default([]),
});
const savedRow={id:z.string().min(1),updated:z.string().datetime()};
const formRow=z.object({prompt:text,body:text,format:z.string(),language:z.string(),unit:z.string(),breaks:z.string(),limit:z.number().int().positive().optional(),copies:count,required:z.boolean()})
const kitFile=z.object({name:z.string(),body:text.optional(),original:originalSchema.optional()})
const goalSchema=z.object({mode:z.enum(["auto","light","sprint","research","rest","30","60","240"]).optional(),market:z.enum(["JP","CN",""]).optional(),focus:z.string().max(120).optional(),until:date.optional(),hold:z.boolean().optional()});
export const stateSchema = z.object({
  planning:z.object({
    policies:z.record(z.string(),z.object({type:z.enum(["dream","priority","practice","backup","pause"]),hold:z.boolean()})).optional(),
    batches:z.record(z.string(),z.string().trim().min(1).max(80)).optional(),
    targets:z.array(z.string().min(1).max(512)).optional(),goal:goalSchema.optional(),completed:z.array(z.string()).optional()}).optional(),
  applicationReviews:z.array(z.object({id:z.string().min(1),at:z.string().datetime(),phase:z.enum(["review","revise","ready"]),scope:z.string(),files:z.array(kitFile),note:z.string().max(2000),cv:z.string(),emphasis:z.string()})).optional(),
  applicationForms:z.array(z.object({...savedRow,jobId:z.string(),raw:text,rows:z.array(formRow),company:text,resumeId:text,documentIds:z.array(z.string()),checks:z.array(z.string()),strategy:text,step:count,files:z.array(originalSchema),custom:text})).optional(),
  packHistory:z.array(z.object({id:z.string().min(1),jobId:z.string(),company:z.string(),role:z.string(),at:z.string().datetime(),strategy:text,files:z.array(kitFile),versionId:text})).optional(),
  projectStories:z.array(z.object({...savedRow,title:text,confirmed:z.boolean().optional(),answers:z.array(z.string()),versions:z.array(z.object({at:z.string().datetime(),format:text,language:text,role:text,body:text}))})).optional(),
  planReview:z.array(z.object({week:date,titles:z.array(z.string())})).optional(),
  memory: memorySchema.optional(),
  answerBank:z.array(z.object({id:z.string(),at:z.string().datetime(),language:z.string(),prompt:z.string(),body:z.string().trim().min(1),format:z.string(),company:z.string()})).optional(),
  weeklyActions:z.array(z.object({week:date,title:z.string()})).optional(),
  mockSessions:z.array(z.object({id:z.string(),jobId:z.string(),at:z.string().datetime(),round:z.string(),language:z.string(),report:z.string(),turns:z.array(z.object({question:z.string(),answer:z.string(),feedback:z.string()}))})).optional(),
  cnyPer100Jpy:z.number().finite().positive().optional(),
  sameJobPairs: z.array(z.tuple([z.string(),z.string()])).optional(),
  jobPairs: z.array(z.tuple([z.string(),z.string()])).optional(),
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
    title: z.string().optional(), value: z.string().trim().min(1), source: z.string(),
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
// Workspace records contain plain data. Never collapse opaque values or missing fields.
export function sameData(a, b) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++)
      if ((i in a) !== (i in b) || !sameData(a[i], b[i])) return false;
    return true;
  }
  if (Object.getPrototypeOf(a) !== Object.prototype || Object.getPrototypeOf(b) !== Object.prototype) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && sameData(a[key], b[key]));
}

// Dexie and validation return fresh objects, including for unchanged collections.
export function reuseWorkspace(previous, next) {
  if (!previous) return next;
  const shared = { ...next };
  let changed = Object.keys(previous).length !== Object.keys(next).length;
  for (const key of Object.keys(next)) {
    if (Object.hasOwn(previous, key) && sameData(previous[key], next[key]))
      shared[key] = previous[key];
    else changed = true;
  }
  return changed ? shared : previous;
}

// Compare the fields the editor actually changed inside the write transaction.
// A missing base means an explicit create, never a fallback for a deleted row.
export function saveEdit(state, collection, base, draft) {
  const current = state[collection].find(x => x.id === draft.id);
  if (!base) {
    if (current) throw Error("记录已存在，请重新打开。");
    return upsert(state, collection, draft);
  }
  if (!current || base.id !== draft.id) throw Error("记录已删除，未保存。请先复制需要保留的内容。");
  let changed = false;
  const next = { ...current };
  for (const key of new Set([...Object.keys(base), ...Object.keys(draft)])) {
    if (["id","updated_at","created_at","events"].includes(key) || sameData(draft[key],base[key]) || sameData(current[key],draft[key])) continue;
    if (!sameData(current[key],base[key]))
      throw Error("同一字段已在别处修改。未覆盖新内容，请复制草稿后重新打开核对。");
    next[key] = draft[key];
    changed = true;
  }
  return changed ? upsert(state, collection, next) : state;
}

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
  // The transaction validates the entire workspace on read and before commit.
  const schema = stateSchema.shape[collection];
  const record = (schema.element || schema.unwrap().element).parse(next);
  return {
    ...state,
    [collection]: previous
      ? state[collection].map((x) => (x.id === next.id ? record : x))
      : [...state[collection], record],
  };
}
export function removeEntry(state, collection, id) {
  const next = {
    ...state,
    [collection]: state[collection].filter((x) => x.id !== id),
  };
  if (collection === "jobs") {
    if(state.applicationReviews)next.applicationReviews=state.applicationReviews.filter(x=>x.id!==id);
    for(const k of ["applicationForms","packHistory"]) if(state[k]) next[k]=state[k].map(x=>x.jobId===id?{...x,jobId:"",...(k==="applicationForms"?{id:"detached-"+crypto.randomUUID()}: {})}:x);
    if(state.sameJobPairs) next.sameJobPairs=state.sameJobPairs.filter(pair=>!pair.includes(id));
    if(state.jobPairs) next.jobPairs=state.jobPairs.filter(pair=>!pair.includes(id));
    for (const key of ["mail", "interviewNotes","mockSessions"]) {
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
  if(wrapper.data.platform_preferences!==undefined)state.platform_preferences=validatePrefs(wrapper.data.platform_preferences);
  if(wrapper.data.platform_usage!==undefined)state.platform_usage=z.record(z.string().refine(validDate),z.record(z.string().max(80),z.number().int().nonnegative().max(172800000))).parse(wrapper.data.platform_usage);
  if(wrapper.data.daily_usage!==undefined)state.daily_usage=z.record(z.string().refine(validDate),z.number().int().nonnegative().max(172800000)).parse(wrapper.data.daily_usage);
  for (const collection of [
    "tasks",
    "jobs",
    "materials",
    "resumes",
    "reviews",
    "imports",
    ...["applicationReviews","answerBank","mockSessions","applicationForms","packHistory","projectStories"].filter(k=>state[k]),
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
  const links = new Set((state.jobPairs || []).map(p=>JSON.stringify([...p].sort())));
  if (state.sameJobPairs?.some(([a,b])=>a===b || !ids.has(a) || !ids.has(b) ||
    !links.has(JSON.stringify([a,b].sort())))) throw Error("Invalid same-job link.");
  if (state.applicationReviews?.some(r=>!ids.has(r.id))) throw Error("Invalid application review.");
  if (
    [state.mail, state.interviewNotes,state.mockSessions,state.applicationForms,state.packHistory].some(list => list?.some(x => x.jobId && !ids.has(x.jobId))) ||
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
