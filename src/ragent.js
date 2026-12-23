import { isDuplicate } from "./importer";
import { newJob } from "./model";

import { salaryBounds, salaryEligibility } from "../extension/salary.js";
export { salaryEligibility };
export const weights = { relevance: 60, details: 25, salary: 15 };
export function gradeFor(score) {
  return score >= 85
    ? "S"
    : score >= 75
      ? "A"
      : score >= 65
        ? "B"
        : score >= 55
          ? "C"
          : "D";
}
export const strictConditions = { weekend: false, permanent: false };
export function workConditions(job) {
  const agent = job.r_agent || {};
  const text = [job.role, agent.description || job.notes, agent.evidence]
    .join("\n")
    .normalize("NFKC")
    .replace(/[ \t]/g, "");
  const days =
    agent.holidayDays ??
    Number(text.match(/年間休日(?:数)?[:：\s]*(\d{2,3})日/)?.[1]);
  // Ignore compensation clauses, not a separate weekend shift in the same ad.
  const exceptions = text
    .replace(/休日出勤は原則なく(?=[、。\n]|$)/g, "")
    .replace(
      /(?:土日祝?|土曜(?:日)?|日曜(?:日)?|休日)(?:の|に)?(?:出勤|勤務|出社)(?:手当|割増賃金|割増率|割増手当)/g,
      "",
    )
    .replace(
      /(?:土日祝?|土曜(?:日)?|日曜(?:日)?|休日)(?:の|に)?(?:出勤|勤務|出社)(?:は|が|を)?[、:]*原則(?:として)?(?:禁止|なし|無し|ありません|ない)|(?:土日祝?|土曜(?:日)?|日曜(?:日)?|休日)(?:の|に)?(?:出勤|勤務|出社)(?:は|が|を)?(?:禁止|なし|無し|ありません|ない)/g,
      "",
    );
  const possible =
    /(?:土日祝?|土曜(?:日)?|日曜(?:日)?|休日)(?:の|に)?(?:出勤|勤務|出社)(?:する|した|をさせる)?(?:の|となる)?(?:可能性|場合)/g;
  const confirmed =
    /(?:土日祝?|土曜(?:日)?|日曜(?:日)?|休日)(?:の|に)?(?:出勤|勤務|出社)|土曜に[^。\n]+出勤|土日祝?を含むシフト/.test(
      exceptions.replace(possible, ""),
    );
  const off =
    /土日(?:祝)?休|土曜(?:日)?[、・/]*日曜(?:日)?(?:祝日)?(?:休み|[、,。)]|$)|週休2日制[(]土[・、]?日/m.test(
      text,
    ) ||
    (/土曜(?:日)?出勤なし/.test(text) && /日曜(?:日)?出勤なし/.test(text));
  const weekend = confirmed
    ? false
    : possible.test(exceptions) || /部署によってはシフト制/.test(text)
      ? null
      : off
        ? true
        : null;
  const permanent = /契約社員|派遣社員|正社員登用|パート採用/.test(text)
    ? false
    : /(?:^|\n)(?:雇用形態[:：]?)?正社員(?:のみ|[（(]|$|\n)|正社員$/.test(text)
      ? true
      : null;
  return { weekend, permanent, days: days || null };
}

// Public scoring uses explicit local keywords and listing completeness.
export function analyze(
  job,
  profile = {},
  customWeights = weights,
  conditions = strictConditions,
) {
  const agent = job.r_agent || {},
    facts = workConditions(job);
  const text = [job.role, agent.description, job.notes]
    .join(" ")
    .normalize("NFKC")
    .toLowerCase();
  const terms = (key) =>
    Array.isArray(profile[key])
      ? profile[key].filter((x) => typeof x === "string" && x.trim())
      : [];
  const match = (x) => text.includes(x.normalize("NFKC").toLowerCase());
  const keywords = terms("keywords"),
    matched = keywords.filter(match),
    failed = terms("exclude").filter(match);
  const unverified = [];
  const salary = salaryEligibility(agent.salary, profile.minimum_salary || 0);
  if (salary === "exclude") failed.push("Salary");
  if (salary === "unknown") unverified.push("Salary");
  if (!agent.description) unverified.push("Description");
  for (const key of ["weekend", "permanent"])
    if (conditions[key] && facts[key] !== true)
      (facts[key] === false ? failed : unverified).push(key);
  const points = {
    relevance: keywords.length
      ? Math.round((weights.relevance * matched.length) / keywords.length)
      : weights.relevance / 2,
    details: agent.description ? weights.details : 0,
    salary: salary === "pass" ? weights.salary : 0,
  };
  const score = Object.values(points).reduce((a, b) => a + b, 0);
  return {
    score,
    grade: gradeFor(score),
    gradeType: "",
    eligibility: failed.length
      ? "exclude"
      : unverified.length
        ? "unknown"
        : "pass",
    facts,
    points,
    unverified,
    failed,
    reasons: keywords.length ? matched : ["No keywords configured"],
    risks: [...failed, ...unverified],
  };
}
export function parseRagentRows(raw) {
  const lines = raw.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) throw new Error("请粘贴带表头的 TSV 数据。");
  const headers = lines
    .shift()
    .split("\t")
    .map((s) => s.trim().toLowerCase());
  const field = (row, names) => {
    const i = headers.findIndex((h) => names.includes(h));
    return i < 0 ? "" : (row[i] || "").trim();
  };
  return lines.map((line) => {
    const row = line.split("\t");
    const company = field(row, ["company", "会社", "企業名", "公司"]);
    const role = field(row, ["role", "title", "求人名", "職種", "职位"]);
    if (!company || !role) throw new Error("每行须有 company 和 role。");
    const link = field(row, ["url", "link", "job_link", "求人url"]);
    if (link && !/^https:\/\//i.test(link))
      throw new Error("岗位链接须为 HTTPS。");
    return {
      company,
      role,
      job_link: link,
      location: field(row, ["location", "勤務地", "地点"]),
      salary: field(row, ["salary", "年収", "薪资"]),
      description: field(row, ["description", "jd", "仕事内容", "岗位描述"]),
      platform_id: field(row, ["id", "job_id", "求人id"]),
    };
  });
}
export function verifyHistory(state, rows, profile) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const norm = (s) =>
    String(s || "")
      .normalize("NFKC")
      .replace(/\s/g, "");
  return {
    ...state,
    jobs: state.jobs.map((job) => {
      const old = job.r_agent,
        row = byId.get(old?.platform_id);
      if (
        !row ||
        job.source !== "R-Agent" ||
        norm(row.company) !== norm(job.company) ||
        norm(row.title) !== norm(job.role) ||
        (!row.description && row.observed !== "closed")
      )
        return job;
      const agent = {
        ...old,
        evidence: row.evidence ?? old.evidence,
        holidayDays: row.holidayDays ?? old.holidayDays,
        description: row.description || old.description,
        salary: salaryBounds(row.salary) ? row.salary : old.salary,
        observed: old.observed === "requested" ? "requested" : row.observed,
        verifiedAt: new Date().toISOString(),
        analysis_hash: "",
      };
      const next = { ...job, r_agent: agent };
      agent.analysis = analyze(next, profile, weights, strictConditions);
      return next;
    }),
  };
}

export function rescoreJobs(
  state,
  profile,
  include = () => true,
  conditions = strictConditions,
) {
  return {
    ...state,
    jobs: state.jobs.map((job) => {
      if (job.source !== "R-Agent" || !job.r_agent || !include(job)) return job;
      const analysis = analyze(job, profile, weights, conditions);
      return {
        ...job,
        r_agent: { ...job.r_agent, analysis, analysis_hash: "" },
      };
    }),
  };
}

export function importRagent(state, rows, profile, customWeights) {
  let added = 0,
    updated = 0;
  const jobs = [...state.jobs];
  const byId = new Map(),
    unidentified = new Set();
  jobs.forEach((job, index) => {
    if (job.source !== "R-Agent") return;
    if (job.r_agent?.platform_id) byId.set(job.r_agent.platform_id, index);
    else unidentified.add(index);
  });
  for (let row of rows) {
    let index = row.platform_id ? byId.get(row.platform_id) : undefined;
    if (index === undefined) {
      for (const candidate of row.platform_id ? unidentified : jobs.keys()) {
        if (
          jobs[candidate].source === "R-Agent" &&
          isDuplicate(row, jobs[candidate])
        ) {
          index = candidate;
          break;
        }
      }
    }
    index ??= jobs.length;
    if (row.platform_id) {
      byId.set(row.platform_id, index);
      unidentified.delete(index);
    } else unidentified.add(index);
    const existing = jobs[index];
    const old = existing?.r_agent;
    const searchGroups = [
      ...new Set([...(old?.searchGroups || []), ...(row.searchGroups || [])]),
    ].sort((a, b) => a - b);
    row = {
      ...row,
      description: row.description || old?.description || "",
      observed:
        old?.observed === "requested"
          ? "requested"
          : row.observed || old?.observed || "",
    };
    const source = {
      ...row,
      r_agent: {
        observed: row.observed,
        platform_id: row.platform_id,
        searchGroups,
        evidence: row.evidence ?? old?.evidence,
        verifiedAt: old?.verifiedAt,
        holidayDays: row.holidayDays ?? old?.holidayDays,
        salary: row.salary,
        description: row.description,
        analysis_hash: "",
        analysis: null,
      },
    };
    const hash = JSON.stringify([
      "candidate-fit-v6",
      source.r_agent.evidence,
      source.r_agent.holidayDays,
      row.company,
      row.role,
      row.location,
      row.salary,
      row.description,
      row.observed,
      customWeights,
      profile?.minimum_salary,
      profile?.keywords,
      profile?.exclude,
    ]);
    if (existing) {
      if (existing.r_agent?.analysis_hash === hash) {
        if (
          (row.job_link && existing.job_link !== row.job_link) ||
          searchGroups.length !== (old.searchGroups?.length || 0)
        )
          jobs[index] = {
            ...existing,
            job_link: row.job_link || existing.job_link,
            r_agent: { ...old, searchGroups },
          };
        continue;
      }
      const next = {
        ...existing,
        company: row.company,
        role: row.role,
        location: row.location,
        job_link: row.job_link || existing.job_link,
        r_agent: {
          ...source.r_agent,
          review_note:
            existing.r_agent?.description === source.r_agent.description
              ? existing.r_agent?.review_note
              : undefined,
          analysis_hash: hash,
          analysis: analyze(source, profile, customWeights),
        },
        updated_at: new Date().toISOString(),
      };
      jobs[index] = next;
      updated++;
    } else {
      const analysis = analyze(source, profile, customWeights);
      jobs.push(
        newJob({
          company: row.company,
          role: row.role,
          location: row.location,
          job_link: row.job_link,
          source: "R-Agent",
          status: "to_review",
          r_agent: { ...source.r_agent, analysis_hash: hash, analysis },
        }),
      );
      added++;
    }
  }
  return { state: { ...state, jobs }, added, updated };
}
