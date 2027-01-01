import { isFact, titleOf } from "./facts";
import { hasSubmission } from "./lifecycle";
import { label } from "./model";
import { postingOf } from "./jobPacket";

export const redact = (s) =>
  (s.includes("@")
    ? s.replace(/[\w.+-]{1,128}@[\w.-]+\.\w+/g, "[email]")
    : s
  ).replace(/\+?\d[\d ()-]{8,30}\d/g, "[phone]");

// Local concept expansion keeps multilingual searches usable without a remote embedding service.
const concepts = [
  ["机器学习", "機械学習", "machine learning", "ml"],
  [
    "遥感",
    "リモートセンシング",
    "remote sensing",
    "衛星",
    "satellite",
    "地球观测",
  ],
  ["可解释性", "可解释", "解釈", "explainability", "shap"],
  ["深度学习", "深層学習", "deep learning", "ニューラルネット"],
  ["自然语言处理", "自然言語処理", "nlp", "natural language processing"],
  ["大语言模型", "大規模言語モデル", "llm", "large language model"],
  ["计算机视觉", "画像認識", "computer vision", "图像识别"],
  ["时序预测", "时间序列", "時系列", "time series", "forecasting", "需求预测"],
  ["数据分析", "データ分析", "data analysis", "analytics", "data analyst"],
  ["数据科学", "データサイエンス", "data science", "data scientist"],
  [
    "风险管理",
    "风险预测",
    "风控",
    "リスク",
    "risk management",
    "risk modeling",
  ],
  ["数据工程", "データエンジニア", "data engineer", "etl"],
  ["数据库", "データベース", "database", "sql"],
  ["可视化", "可視化", "visualization", "dashboard"],
  ["论文", "論文", "publications", "publication"],
  ["研究", "research", "researcher", "科研"],
  ["人工智能", "人工知能", "ai", "artificial intelligence"],
  ["优化", "最適化", "optimization"],
  ["实习", "インターン", "internship"],
  ["远程", "リモート", "remote"],
  ["混合办公", "ハイブリッド", "hybrid"],
  ["东京", "東京", "tokyo"],
  ["日本", "japan"],
  ["中国", "china"],
];
const norm = (value) => (value || "").normalize("NFKC").toLowerCase();
const stop = new Set(
  "and the with for our from have this that you your are will an or as on in at of to be is we 工作 经验 相关 要求 负责 能力 岗位 进行 以及 优先 以上 具有 职位 需要 具备 参与 など ため する".split(
    " ",
  ),
);
function terms(text) {
  const s = norm(text).replace(/[-‐‑]/g, " ");
  const result = new Set();
  for (const word of s.match(
    /[a-z][a-z0-9+#]*|[\p{Script=Han}\p{Script=Katakana}ー]+/gu,
  ) || []) {
    if (/^[a-z]/.test(word)) {
      if (word.length > 1 && !stop.has(word)) result.add(word);
    } else {
      for (let i = 1; i < word.length; i++) {
        const pair = word.slice(i - 1, i + 1);
        if (!stop.has(pair)) result.add(pair);
      }
    }
  }
  for (const group of concepts)
    if (
      group.some((x) =>
        x.length <= 3 && /^[a-z]/.test(x) ? result.has(x) : s.includes(x),
      )
    )
      result.add("~" + group[0]);
  return result;
}
const join = (...values) => values.filter(Boolean).join("\n");
export const jobQuery = (j) =>
  j ? join(j.role, j.role_category, postingOf(j)) : "";
export function records(state, { local = false, base = "" } = {}) {
  const docs = [];
  const add = (kind, id, title, body, tags = "") => {
    if (body?.trim()) docs.push({ kind, id, title, body, tags });
  };
  for (const r of state.resumes || [])
    if (local || r.id === base)
      add("简历", r.id, r.name, r.resume_draft, r.role_category);
  for (const m of state.materials || [])
    add(
      "素材",
      m.id,
      m.title,
      join(
        m.resume_phrasing,
        m.body === m.resume_phrasing ? "" : m.body,
        m.quantified_results,
      ),
      join(m.tags, m.role_categories),
    );
  for(const item of state.projectStories||[]) {
    if(!item.confirmed||!state.materials?.some(m=>m.id===item.id)) continue;
    add("项目贡献",item.id,item.title,item.answers.slice(0,4).join("\n"))
  }
  if (local || state.memory?.includeFacts)
    for (const f of state.library || [])
      if (f.verified && isFact(f))
        add("事实", f.lang + ":" + f.key, titleOf(f), f.value);
  if (local) {
    const jobs = new Map((state.jobs || []).map((j) => [j.id, j]));
    for (const n of state.interviewNotes || []) {
      const j = jobs.get(n.jobId);
      add(
        "面试",
        n.id,
        join(j?.company, n.role || j?.role, n.round).replaceAll("\n", " · "),
        join(n.questions, n.feedback, n.improve),
        j?.role_category,
      );
    }
    for (const r of state.reviews || [])
      add(
        "周报",
        r.id,
        r.week_start_date,
        join(
          r.main_blockers,
          r.resume_or_strategy_changes,
          r.next_week_priorities,
          r.freeform_reflection,
        ),
      );
    for (const m of state.memory?.lessons || [])
      if (m.active) add("经验", m.id, "已确认经验", m.text);
    for (const j of jobs.values())
      if (hasSubmission(j) || j.status === "rejected")
        add(
          "记录",
          j.id,
          j.company + " · " + j.role,
          join(
            j.source,
            j.location,
            j.applied_date,
            label(j.status),
            j.next_action,
          ),
          j.role_category,
        );
  }
  return docs;
}

// Score passages, not whole files. Repeated terms count once and rare terms carry more weight.
export function retrieve(docs, query, limit = 8) {
  const keys = terms(query),
    counts = new Map(),
    matches = [];
  if (!keys.size) return [];
  for (const doc of docs) {
    const head = terms(join(doc.title, doc.tags));
    const clean = redact(doc.body);
    for (let start = 0; start < clean.length; start += 740) {
      const text = clean.slice(start, start + 840).trim();
      const words = terms(text);
      const hits = [...new Set([...words, ...head])].filter((k) => keys.has(k));
      if (hits.length) {
        for (const k of hits) counts.set(k, (counts.get(k) || 0) + 1);
        matches.push({ ...doc, text, hits, head, start, words });
      }
      if (start + 840 >= clean.length) break;
    }
  }
  for (const row of matches) {
    row.score = row.hits.reduce(
      (sum, k) =>
        sum +
        (k.startsWith("~") ? 3 : 1) *
          (row.head.has(k) ? 1.5 : 1) *
          (row.words.has(k) ? 1 : 0.65) *
          Math.log1p((matches.length + 1) / counts.get(k)),
      0,
    );
    row.hits = row.hits.map((k) => k.replace(/^~/, "")).slice(0, 6);
  }
  const seen = new Set(),
    result = [];
  for (const row of matches.sort((a, b) => b.score - a.score)) {
    const key = row.kind + ":" + row.id;
    if (seen.has(key) || seen.has("text:" + row.text)) continue;
    seen.add(key);
    seen.add("text:" + row.text);
    result.push(row);
    if (result.length === limit) break;
  }
  return result;
}
const tools = import.meta.env.DEV && import.meta.env.MODE === "development"
  ? Object.values(
      import.meta.glob("../private/linkedin-defaults.json", {
        eager: true,
        import: "default",
      }),
    )[0]?.verifiedTools || []
  : [];
const defaults = import.meta.env.EXPERIENCE_DEFAULTS || {};
export function contextFor(state, base, job) {
  const facts = Object.entries(defaults)
    .filter(([key, val]) => key.endsWith("_years") && typeof val === "number")
    .map(([key, val]) => key + " " + val);
  if (tools.length) facts.push("Verified tools: " + tools.join(", "));
  return evidenceFor(state, base, job, facts.join("\n"));
}
export function evidenceFor(state, base, job, defaults = "") {
  const docs = records(state, { base });
  const query = jobQuery(job);
  const selected = docs.find((d) => d.kind === "简历");
  const ranked = retrieve(
    docs.filter((d) => d !== selected),
    query,
  );
  const refs = [];
  function add(d, text) {
    if (!text?.trim()) return;
    refs.push({
      kind: d.kind,
      id: d.id,
      title: redact(d.title || d.kind).slice(0, 96),
      hits: d.hits || [],
      text,
      code: "S" + (refs.length + 1),
    });
  }
  if (selected) {
    const body = redact(selected.body);
    const [best] = body.length > 8000 ? retrieve([selected], query, 1) : [];
    add(
      selected,
      best && best.start + 840 > 8000
        ? body.slice(0, 6900) + "\n…\n" + best.text
        : body.slice(0, 8000),
    );
  }
  add(
    { kind: "技能", id: "defaults", title: "已配置技能与年限" },
    redact(defaults).slice(0, 1200),
  );
  for (const row of ranked) add(row, row.text);
  const profile = refs
    .map((r) => "[" + r.code + "] " + r.kind + " · " + r.title + "\n" + r.text)
    .join("\n\n");
  return { refs, profile };
}
export function practiceNotes(state, job) {
  const docs = (state.memory?.lessons || [])
    .filter((m) => m.active && m.share)
    .map((m) => ({ kind: "经验", id: m.id, title: "面试复盘", body: m.text }));
  return retrieve(docs, jobQuery(job), 3)
    .map((x) => x.text)
    .join("\n");
}
export const preferenceFields = {
  roles: "目标岗位",
  cities: "目标城市",
  markets: "国家或地区",
  employers: "企业或企业类型",
  style: "工作方式",
  avoid: "尽量避开",
  salary: "薪资目标",
};
export function preferenceMatch(memory, row) {
  if (!memory?.enabled) return { points: 0, reasons: [] };
  const j = row.job;
  const market =
    row.region === "JP"
      ? "日本 Japan JP"
      : row.region === "CN"
        ? "中国 China CN"
        : "";
  const role = join(j.role, j.role_category),
    employer = join(j.company, j.employerType, j.guopin?.owner);
  const body =
    memory.style || memory.avoid
      ? join(role, j.location, employer, postingOf(j), j.notes)
      : "";
  const values = {
    roles: role,
    cities: j.location,
    markets: market,
    employers: employer,
    style: body,
    avoid: body,
  };
  let points = 0;
  const reasons = [];
  for (const [key, value] of Object.entries(values)) {
    if (!memory[key] || !value) continue;
    const s = norm(value);
    const hit = memory[key]
      .split(/[,，、;；\n]/)
      .map((x) => norm(x.trim()))
      .find(
        (x) =>
          x &&
          (s.includes(x) ||
            concepts.some(
              (g) =>
                g.includes(x) &&
                g.some(
                  (k) => (k.length > 2 || /[^a-z]/.test(k)) && s.includes(k),
                ),
            )),
      );
    if (!hit) continue;
    const delta = key === "avoid" ? -12 : key === "roles" ? 5 : 2;
    points += delta;
    reasons.push(preferenceFields[key] + " · " + hit);
  }
  return { points: Math.min(10, points), reasons };
}
