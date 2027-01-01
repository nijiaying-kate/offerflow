// Scope and language are independent. Unprefixed records keep their existing meaning.
export const gpTracks = {
  research: "国聘 · 研发",
  finance: "国聘 · 金融",
  energy: "国聘 · 能源",
  general: "国聘 · 数据与产品",
};

const common = [
  ["education", "教育经历"],
  ["papers", "博士科研成果"],
  ["certs", "资格证书"],
  ["other", "兴趣爱好"],
  ["case1", "案例 · 支付产品", "check"],
];
const byTrack = [
  ["intent", "求职意向"],
  ["work", "工作与实习经历"],
  ["projects", "项目经历"],
  ["summary", "自我评价", "check"],
  ["topic", "研究内容", "check"],
  ["results", "项目成果", "check"],
  ["case0", "案例 · 金融产品运营", "check"],
  ["case3", "案例 · 能源预测", "check"],
  ["case2", "案例 · 医疗 AI", "check"],
];
export function gpFields(track) {
  if (!Object.hasOwn(gpTracks, track)) return [];
  const rows = byTrack.filter(([key]) =>
    key !== "case2" || ["research", "general"].includes(track)
  );
  return [
    ...common.map(([k, title, kind]) => ["gp:shared:" + k, title + " · 国聘共用", null, kind]),
    ...rows.map(([k, title, kind]) => ["gp:" + track + ":" + k, title, null, kind]),
  ];
}
const confirmable = new Set(Object.keys(gpTracks).flatMap(gpFields)
  .filter(([, , , kind]) => !kind).map(([key]) => key));
export const isGPFact = (key) => confirmable.has(key);

// Resolve before searching, so an unmatched query cannot reveal another variant.
export function libraryForJob(library = [], job, track, lang) {
  // Resume-only statements require an explicit insertion in the editor.
  const rows = library.filter(r => r.lang === lang && !r.key.startsWith("fact:"));
  const base = rows.filter(r => !r.key.startsWith("gp:"));
  if (job.source !== "国聘网" || [job.direct_country, job.linkedin_country].some(c => c && c !== "CN")
      || /日本|東京|东京|大阪|京都|名古屋|Japan|Tokyo|Osaka|Kyoto|Nagoya/i.test(job.location || "")) return base;
  const allowed = new Map(gpFields(track).map(([key,title,,kind]) => [key,{title,kind}]));
  const specific = rows.filter(r => allowed.has(r.key) && r.value.trim() &&
    (allowed.get(r.key).kind === "check" || r.verified)).map(r => ({
      ...r, key: r.key.split(":")[2], scoped: true,
      label: allowed.get(r.key).title, verified: isGPFact(r.key) && r.verified,
    }));
  if (!specific.length) return base;
  // Once a version exists, never reintroduce a deliberately omitted case or old employer narrative.
  const shared = new Set(["name", "nameParts", "email", "phone", "languages", "conditions",
    "payRules", "availability", "experience", "salary", "visa", "permit", "start", "visaStatus"]);
  return [...specific, ...base.filter(r => shared.has(r.key))];
}
