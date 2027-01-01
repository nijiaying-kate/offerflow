import { hasSubmission, expired, localTime, needsReceipt } from "./lifecycle";
import { exclusionReason } from "./guopinExclusions";
import { trackFor, priority, checkConditions } from "./screening";
import Papa from "papaparse";
import { newJob, upsert, validDate, today } from "./model";
import { isLinked, jobId, market, norm } from "./linkedinJobs";
import { rank } from "./guopinRank";
import {
  rateJob,
  loadPlans,
  experienceHint,
  applicationPolicy,
} from "./linkedinProfile";

export const GP = "国聘网";
export const channel = (j) =>
  j.source === GP ? GP : isLinked(j) ? "LinkedIn" : "";
export const dayCN = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(
    new Date(),
  );
export const sent = (j) => hasSubmission(j) || j.status==="rejected" || j.events.some(e=>e.status==="rejected");
export function clean(raw, guopin = false) {
  try {
    const u = new URL(raw);
    if (
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      (guopin && !/(^|\.)iguopin\.com$/i.test(u.hostname))
    )
      return "";
    for (const k of [...u.searchParams.keys()])
      if (
        /^(utm_|trk$|refid$|trackingid$|from$|share$|session|token|access_token|auth|signature|code$)/i.test(
          k,
        )
      )
        u.searchParams.delete(k);
    if (!u.hash.startsWith("#/") && !u.hash.startsWith("#!")) u.hash = "";
    u.searchParams.sort();
    return u.href.replace(/\/$/, "");
  } catch {
    return "";
  }
}
export function identity(raw) {
  const id = jobId(raw);
  return id ? "li:" + id : clean(raw);
}
export function quota(text) {
  const raw = text
    .normalize("NFKC")
    .match(
      /(?:每[人位][^。，\n]{0,14}?(?:仅能|最多|限|只可|只能|可)|限报|限投|最多(?:可)?(?:投递|申请|报考|选择))\s*(?:申请|报名|投递|报考|选择|填报)?\s*([一二两三四五六七八九]|[1-9]\d?)\s*个?(?:岗位|职位|志愿|岗)/,
    )?.[1];
  return raw
    ? Number(raw) || "一二三四五六七八九".indexOf(raw.replace("两", "二")) + 1
    : undefined;
}
export function gpRows(raw) {
  const input = raw.trimEnd().replace(/^\uFEFF/, "");
  if (!input) return [];
  const parsed = Papa.parse(input, {
    delimiter: input.includes("\t") ? "\t" : ",",
    skipEmptyLines: "greedy",
  });
  if (parsed.errors.length) return [{ error: "引号不完整，请检查表格" }];
  return parsed.data.flatMap((cells, i) => {
    const [
      job_link,
      company,
      role,
      location = "",
      deadline = "",
      notes = "",
      group = "",
      limit = "",
    ] = cells.map((x) => x.trim());
    if (!i && /^(链接|岗位链接|url|link)$/i.test(job_link)) return [];
    if (cells.length > 8 || (limit && !/^[1-9]\d?$/.test(limit)))
      return [{ error: "列数或限报名额有误" }];
    return [
      {
        job_link,
        company,
        role,
        location,
        deadline,
        notes,
        desk: { group, limit: Number(limit) || quota(notes) },
      },
    ];
  });
}
export function gpPreview(rows, jobs, day = dayCN(), exclusions) {
  const seen = new Set(
    jobs
      .flatMap((j) => [identity(j.job_link), identity(j.external_url)])
      .filter(Boolean),
  );
  return rows.map((x, i) => {
    const blocked = exclusionReason({...x, source: GP}, exclusions);
    if (blocked) return { i, problem: blocked, blocked: true };
    const link = clean(x.job_link, true),
      deadline = x.deadline || "";
    const problem =
      x.error ||
      (!link
        ? "需国聘 HTTPS 链接"
        : !x.company?.trim() || !x.role?.trim()
          ? "缺单位或职位"
          : deadline && !validDate(deadline)
            ? "日期格式错误"
            : seen.has(link)
              ? "重复"
              : deadline && deadline < day
                ? "已截止"
                : "");
    if (problem) return { i, problem };
    seen.add(link);
    const job = newJob({
      job_link: link,
      source: GP,
      status: "to_review",
      company: x.company.trim(),
      role: x.role.trim(),
      location: x.location || "",
      notes: x.notes || "",
      deadline,
      desk: {
        group: x.desk?.group || "",
        limit: x.desk?.limit || quota(x.notes || ""),
      },
    });
    const rating = rank(job, day);
    return {
      i,
      job,
      rating,
      problem: rating.bucket === "已排除" ? rating.reason : "",
    };
  });
}
export function importGP(s, rows, ids) {
  const chosen = gpPreview(rows, s.jobs, dayCN(), s.guopinExclusions).filter(
    (x) => !x.problem && ids.has(x.i),
  );
  if (!chosen.length || chosen.length !== ids.size)
    throw Error("名单已变化，请重新核对");
  const batch = crypto.randomUUID();
  return {
    ...s,
    jobs: [
      ...s.jobs,
      ...chosen.map((x) => ({ ...x.job, import_batch_id: batch })),
    ],
  };
}
const topics = [
  /遥感|リモートセンシング|remote sensing|衛星|satellite|地球观测/i,
  /python/i,
  /\bsql\b/i,
  /机器学习|機械学習|machine learning/i,
  /时序|时间序列|時系列|time[- ]series/i,
  /金融|信贷|リスク|financ|risk/i,
  /人工智能|人工知能|\bAI\b/i,
  /SHAP|解释|解釈|explainab/i,
  /数据科学|データサイエンス|data scien/i,
  /研究|research/i,
  /预测|予測|forecast/i,
  /LLM|生成式|生成AI/i,
];
export function langFor(j) {
  if (channel(j) === GP || market(j) === "CN") return "zh";
  return /[ぁ-んァ-ヿ]/.test(j.role + (j.linkedin_jd || "").slice(0, 500))
    ? "ja"
    : "en";
}
export function recommend(j, resumes, lang = langFor(j)) {
  const jd = [j.role, j.notes, j.linkedin_jd].join(" ");
  return resumes
    .filter((r) => !r.is_template)
    .map((r) => {
      const text =
        r.name + " " + r.role_category + " " + r.resume_draft.slice(0, 3500);
      const match = topics.filter((re) => re.test(jd) && re.test(text)).length;
      const locale = /履歴書|職務経歴書|[ぁ-んァ-ヿ]/.test(text)
        ? "ja"
        : /[\u4e00-\u9fff]{4}/.test(text)
          ? "zh"
          : "en";
      const own = r.job_id === j.id,
        other =
          (r.job_id && !own) ||
          (r.target_company && norm(r.target_company) !== norm(j.company));
      const eligible =
        !other &&
        !!(r.resume_draft.trim() || r.pdf_snapshot || r.original) &&
        locale === lang &&
        !/模板|想定問答|面试稿|template|interview questions/i.test(r.name);
      return {
        r,
        match,
        eligible,
        score:
          (eligible ? 100 : 0) +
          (own ? 35 : 0) +
          match * 3 +
          (r.is_final_version ? 5 : 0),
      };
    })
    .sort((a, b) => b.score - a.score);
}
export const jdOf = (j) =>
  channel(j) === GP ? j.notes : j.linkedin_jd || j.journey?.jd || "";
const groupOf = (j) => norm(j.desk?.group?.trim() || j.company);
const idsOf = (j) =>
  [identity(j.job_link), identity(j.external_url)].filter(Boolean);
const duplicateKeys = (j) => ({
  links: idsOf(j),
  role: norm(j.company) + "|" + norm(j.role),
});
export function indexJobs(state) {
  const byLink = new Map(),
    byRole = new Map(),
    groups = new Map(),
    keys = new Map(),
    limits = new Map();
  // Parse a posting only when its group is assessed, once per workspace snapshot.
  function limitOf(job) {
    if (!limits.has(job)) limits.set(job, job.desk?.limit || quota(jdOf(job)));
    return limits.get(job);
  }
  function add(m, k, j) {
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(j);
  }
  for (const j of state.jobs) {
    const key = duplicateKeys(j);
    keys.set(j, key);
    key.links.forEach((k) => add(byLink, k, j));
    if (j.company !== "待补充") add(byRole, key.role, j);
    if (channel(j) === GP) add(groups, groupOf(j), j);
  }
  const facts = new Map(
    (state.library || [])
      .filter(
        (r) => r.lang === "zh" && r.verified && !r.key.startsWith("private"),
      )
      .map((r) => [r.key, r.value]),
  );
  return {
    byLink,
    byRole,
    keys,
    groups,
    limitOf,
    facts,
    plans: loadPlans(),
    cn: dayCN(),
    day: today(),
  };
}
function fingerprint(data) {
  let hash = 0;
  for (const c of JSON.stringify(data))
    hash = Math.imul(hash ^ c.codePointAt(0), 16777619);
  return String(hash);
}
export function aboveLimit(jd, max = applicationPolicy.max) {
  if (!Number.isFinite(max)) return false;
  const required = jd
    .normalize("NFKC")
    .split(
      /preferred qualifications|nice to have|歓迎条件|歓迎要件|优先条件|加分项/i,
    )[0]
    .replace(/([一二三四五六七八九十])(?=年)/g, (v) =>
      String("一二三四五六七八九十".indexOf(v) + 1),
    )
    .replace(
      /\b(three|four|five|six|seven|eight|nine|ten)\b(?=\s+years?)/gi,
      (v) =>
        String(
          "zero one two three four five six seven eight nine ten"
            .split(" ")
            .indexOf(v.toLowerCase()),
        ),
    )
    .replace(/(\d+)\s*(?:years?|年)\s*(?:to|[-~–—至到])\s*(\d+)/gi, "$1-$2")
    .replace(/(\d+)\s*(?:〜|to)\s*(\d+)/gi, "$1-$2")
    .replace(
      /(?:up to|less than|within|不超过|最多)\s*\d+\s*(?:years?|年)|\d+年(?:以内|以下|未満)/gi,
      "",
    )
    .replace(
      /(\d+年(?:以上|及以上)?)\s*(?:優遇|优先考虑|为佳|が望ましい)/g,
      "$1 preferred",
    )
    .replace(/(\d+)\s*\+?\s*years?\s+in\b/gi, "$1 years of experience in");
  return required
    .split(/[;；。\n]/)
    .some((line) => experienceHint(line)?.minimum > max);
}
export function assess(j, index) {
  const gp = channel(j) === GP,
    jd = jdOf(j),
    d = j.desk || {},
    date = gp ? index.cn : index.day;
  const { facts, byLink, byRole, groups, plans } = index;
  const flags = [], blocks = [];
  const { role, links } = index.keys.get(j) ?? duplicateKeys(j);
  const related = (byRole.get(role) || []).filter((x) => x.id !== j.id);
  const same = links
    .flatMap((k) => byLink.get(k) || [])
    .filter((x) => x.id !== j.id);
  if (same.some((x) => sent(x) || x.desk?.uncertain))
    blocks.push("同链接已投或结果待查");
  else if (same.length || related.length)
    flags.push(
      related.some(sent) ? "同公司同岗位有投递历史" : "疑似重复，请核对编号",
    );
  if (needsReceipt(j) && !j.desk?.uncertain) blocks.push("请先核对官网回执");
  if (j.direct_deadline_rule==="closed" || (j.direct_cutoff_time ? expired(j,localTime(Date.now())) : j.deadline && j.deadline < date)) blocks.push("已过截止日");
  if (jd.startsWith("公开摘要")) flags.push("官网在招状态与完整要求待核实");
  if (aboveLimit(jd))
    blocks.push("经验硬门槛超过 " + applicationPolicy.max + " 年");
  if (!jd.trim()) flags.push("缺少 JD");
  if (j.company === "待补充" || /^LinkedIn #/.test(j.role))
    flags.push("补充单位或岗位");
  if (!clean(j.external_url || j.job_link)) flags.push("核对申请链接");
  const rating = gp
    ? rank(j, date)
    : rateJob(j, plans?.[market(j)] || { groups: [] });
  const evidence = [
    facts.get("skills"),
    facts.get("research"),
    facts.get("work"),
  ].join(" ");
  const hits = [
    ...new Set(
      topics
        .map((re) => re.test(evidence) && jd.match(re)?.[0])
        .filter(Boolean),
    ),
  ];
  let peers = [],
    limit,
    used = 0;
  if (gp) {
    if (rating.bucket === "已排除") blocks.push(rating.reason);
    else if (rating.bucket !== "推荐")
      flags.push(rating.reason || rating.bucket);
    if (!j.deadline) flags.push("截止时间未确认");
    if (facts.has("conditions")) {
      if (
        /高校|大学|研究院|事业单位/.test(j.company + jd) &&
        !/纳入事业编制|正式编制内/.test(jd)
      )
        flags.push("核实正式编制或国企主体");
      if (/固定期限|轮岗|调剂|第三方签约|派遣|外包/.test(jd))
        flags.push("核对直签、续签、调剂及轮岗");
    }
    if (/专业代码|专业目录|应届|留学|境外|毕业时间|毕业年度/.test(jd))
      flags.push("核实专业、毕业窗口和应届身份");
    peers = (groups.get(groupOf(j)) || []).filter((x) => x.id !== j.id);
    const limits = [...new Set([j, ...peers].map(index.limitOf).filter(Boolean))];
    limit = limits.length ? Math.min(...limits) : undefined;
    const occupied = peers.filter((x) => sent(x) || x.desk?.uncertain);
    used = occupied.length;
    if (limits.length > 1) blocks.push("同批次限额不一致");
    if (limit && used >= limit) blocks.push("限报名额已占用");
    if (limit && d.choice > limit) blocks.push("志愿顺序超出限额");
    if (d.choice && occupied.some((x) => x.desk?.choice === d.choice))
      blocks.push("该志愿已占用");
    if (
      limit ||
      peers.some((x) => !x.is_archived) ||
      /限报|限投|志愿|仅可投/.test(jd)
    )
      flags.push("核对限报范围与志愿");
  } else {
    if (/sponsorship|work authori[sz]ation|ビザ|在留資格/i.test(jd))
      flags.push("核实签证条件");
    if (/JLPT\s*N[12]|日本語能力試験\s*N[12]/i.test(jd))
      flags.push("核实日语门槛");
    if (
      /(?:minimum|at least|必須|以上)|\d+\+?\s*years/i.test(jd) &&
      /\d+\+?\s*(?:years|年)/i.test(jd)
    )
      flags.push("核实实务年限口径");
    if (rating.grade === "?" && jd) flags.push("JD 信息不足");
  }
  checkConditions(
    j,
    jd,
    gp ? "CN" : market(j),
    flags,
    blocks,
    applicationPolicy.floor,
  );
  const fit = priority(
    j,
    jd,
    rating,
    hits,
    blocks.length > 0,
    [
      "projects",
      "research",
      "work",
      "intern",
      "case0",
      "case1",
      "case2",
      "case3",
      "case4",
    ]
      .map((k) => facts.get(k))
      .join(" "),
  );
  if (fit.agency) flags.push("核实实际雇主及重复推荐");
  const stamp = fingerprint([
    j.job_link,
    j.external_url,
    j.company,
    j.role,
    j.location,
    j.deadline,
    jd,
    j.guopin,
    d.group,
    d.limit,
    d.choice,
    flags,
    used,
    limit,
    peers.map((x) => [x.id, x.desk?.choice, x.desk?.limit]),
    related.map((x) => x.id),
    facts.get("conditions"),
    facts.get("payRules"),
    facts.get("availability"),
  ]);
  const bucket = sent(j)
    ? "已记录"
    : d.uncertain
      ? "结果待查"
      : blocks.length
        ? "不宜投递"
        : d.later || (gp && d.later !== false && ["暂缓", "备选"].includes(j.guopin?.decision?.label))
          ? "稍后"
          : flags.length && stamp !== d.checked
            ? "待核实"
            : "可处理";
  return {
    j,
    rating,
    flags,
    blocks,
    stamp,
    bucket,
    peers,
    limit,
    used,
    hits,
    fit,
    score: fit.score,
  };
}
export function queueOf(state, platform) {
  const candidates = state.jobs.filter((j) => {
    const source = channel(j);
    if (!source || (platform && platform !== source)) return false;
    return j.desk?.recorded || j.desk?.uncertain ||
      (!sent(j) && !j.is_archived &&
        ["to_apply", "to_review", "resume_in_progress"].includes(j.status) &&
        !exclusionReason(j, state.guopinExclusions));
  });
  if (!candidates.length) return [];
  const index = indexJobs(state);
  return candidates.map((j) => assess(j, index))
    .sort(
      (a, b) =>
        (a.j.deadline || "9999").localeCompare(b.j.deadline || "9999") ||
        b.score - a.score,
    );
}

export function deskUpdate(state, row, action, options = {}) {
  const j = state.jobs.find((x) => x.id === row.j.id);
  if (!j || !channel(j) || sent(j) || j.updated_at !== row.j.updated_at)
    throw Error("岗位已变动，请刷新后重试");
  const now = assess(j, indexJobs(state));
  const d = { ...j.desk };
  if (action === "edit") {
    const { company, role, deadline, group, limit, choice, jd } = options;
    if (!company.trim() || !role.trim() || (deadline && !validDate(deadline)))
      throw Error("请填写单位、岗位并检查日期");
    if ([limit, choice].some((x) => x && !/^[1-9]\d?$/.test(String(x))))
      throw Error("限额和志愿请填写正整数");
    const next = {
      ...j,
      company: company.trim(),
      role: role.trim(),
      deadline,
      ...(channel(j) === GP ? { notes: jd } : { linkedin_jd: jd }),
      desk: {
        ...d,
        group: group.trim(),
        limit: Number(limit) || undefined,
        choice: Number(choice) || undefined,
        checked: undefined,
      },
    };
    if (jd !== jdOf(j)) delete next.guopin;
    return upsert(state, "jobs", next);
  }
  if (action === "receipt") {
    if (!d.uncertain && (now.bucket !== "可处理" || now.stamp !== row.stamp))
      throw Error("需先核实岗位和限报条件");
    if (!options.confirmed || !options.receipt?.trim())
      throw Error("请先核对官网结果");
    const snapshot = state.resumes.find((r) => r.id === options.resumeId);
    if (
      options.resumeId &&
      (!snapshot || snapshot.updated_at !== options.version)
    )
      throw Error("简历有变化，请重新核对版本");
    const date = options.date || today();
    if (!validDate(date) || date > today()) throw Error("请核对实际投递日期");
    let snapshotId;
    if (snapshot) {
      const archive = state.deskResumes || [];
      const version = JSON.stringify(snapshot);
      snapshotId = archive.find(
        (x) => x.file.id === snapshot.id && JSON.stringify(x.file) === version,
      )?.id;
      if (!snapshotId) {
        snapshotId = crypto.randomUUID();
        state = {
          ...state,
          deskResumes: [
            ...archive,
            { id: snapshotId, file: structuredClone(snapshot) },
          ],
        };
      }
    }
    return upsert(state, "jobs", {
      ...j,
      status: "applied",
      applied_date: date,
      desk: {
        ...d,
        recorded: new Date().toISOString(),
        receipt: options.receipt.trim(),
        snapshotId,
        resumeId: options.resumeId || "",
        uncertain: false,
        later: false,
      },
    });
  }
  if (action === "check") {
    if (now.blocks.length || now.stamp !== row.stamp || d.uncertain)
      throw Error("请重新核对条件");
    d.checked = now.stamp;
    d.later = false;
  } else if (action === "uncertain") d.uncertain = true;
  else if (action === "clear") d.uncertain = false;
  else if (action === "later") d.later = now.bucket !== "稍后";
  else throw Error("无法识别操作");
  return upsert(state, "jobs", {
    ...j,
    desk: d,
    ...(action === "check" ? { status: "to_apply" } : {}),
  });
}

export function collectLeads(state, entries) {
  const seen = new Set(state.jobs.flatMap(idsOf));
  const batch = crypto.randomUUID();
  const fresh = [];
  for (const [
    country,
    url,
    company,
    role,
    location,
    summary,
    deadline = "",
  ] of entries) {
    const li = jobId(url);
    const link = clean(url, !li);
    if (
      !link ||
      !["CN", "JP"].includes(country) ||
      (!li && country !== "CN") ||
      !company ||
      !role ||
      !summary ||
      aboveLimit(summary) ||
      (deadline &&
        (!validDate(deadline) || deadline < (li ? today() : dayCN()))) ||
      seen.has(identity(link))
    )
      continue;
    const jd = "公开摘要 · 在招状态待核实｜" + summary;
    const j = newJob({
      company,
      role,
      location,
      job_link: link,
      deadline,
      source: li ? "LinkedIn" : GP,
      status: "to_review",
      import_batch_id: batch,
      ...(li ? { linkedin_country: country, linkedin_jd: jd } : { notes: jd }),
    });
    if (!li && (exclusionReason(j, state.guopinExclusions) || rank(j, dayCN()).bucket === "已排除")) continue;
    seen.add(identity(link));
    fresh.push(j);
  }
  return fresh.length ? { ...state, jobs: [...state.jobs, ...fresh] } : state;
}

export function materialFit(j, track) {
  const { key } = track || trackFor(j, jdOf(j));
  if (key === "finance") return [key, "case0", "why_fintech", "research"];
  if (key === "energy") return [key, "case3", "projects", "skills"];
  if (key === "research") return [key, "research", "case4", "papers", "why_ai"];
  if (/产品/.test(j.role)) return [key, "case1", "case0", "case2"];
  if (/医药|国药/.test(j.company)) return [key, "case2", "case0", "skills"];
  return ["general", "case0", "projects", "skills"];
}
export function answerKeys(j, track) {
  const text = j.role + " " + jdOf(j);
  return [
    ...new Set([
      ...materialFit(j, track).slice(1),
      ...(/研究|博士|research|遥感|リモートセンシング|remote sensing/i.test(
        text,
      )
        ? ["topic", "research", "papers"]
        : []),
      ...(/工程|算法|開発|engineer|AWS/i.test(text)
        ? ["results", "projects", "skills"]
        : []),
      ...(/years|年限|実務/i.test(text) ? ["years", "work"] : []),
      "summary",
      "motivation",
    ]),
  ];
}
