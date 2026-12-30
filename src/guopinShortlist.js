import { reviewTarget } from "../extension/guopinBatch.js";
import {
  assess,
  indexJobs,
  answerKeys,
  recommend,
  sent,
  GP,
} from "./deskRules";
import { employerKey, postingId, exclusionReason } from "./guopinExclusions";
import { reviewable } from "./guopinDecisions";
import { priorityDeadline, priorityLabel } from "./guopinRank";
import { gpTracks, libraryForJob } from "./guopinLibrary";
import { applicationPolicy } from "./linkedinProfile";

export function inScope(j, state) {
  return (
    reviewable(j) &&
    !j.is_archived &&
    !exclusionReason(j, state.guopinExclusions)
  );
}
const org = (j) => employerKey(j.company);
const scope = (j) => employerKey(j.desk?.group?.trim() || j.company);
const key = (j) => postingId(j) || [org(j), j.role, j.location].join("|");
const preferred = (j) => /上海|杭州|成都/.test(j.location || "");
export const selectedJobs = (s) =>
  s.jobs.filter((j) => j.gpSelected && inScope(j, s));
const changed = () => {
  throw Error("岗位或筛选结果已变化，请检查后重新准备。");
};
export function toggleShortlist(state, job) {
  const current = state.jobs.find((j) => j.id === job.id);
  if (
    !current ||
    current.updated_at !== job.updated_at ||
    !inScope(current, state) ||
    current.gpSelected !== job.gpSelected
  )
    changed();
  if (
    !current.gpSelected &&
    selectedJobs(state).some((j) => key(j) === key(current))
  )
    throw Error("此岗位已在待投递清单中");
  const stamp = new Date().toISOString();
  return {
    ...state,
    jobs: state.jobs.map((j) =>
      j !== current
        ? j
        : {
            ...j,
            updated_at: stamp,
            gpSelected: j.gpSelected ? undefined : stamp,
            gpPrepared: undefined,
          },
    ),
  };
}
function reviewUrl(j) {
  const id = postingId(j);
  if (!id) return "";
  const portal = j.guopin?.decision?.portal;
  const canonical = reviewTarget(portal);
  if (canonical && new URL(canonical).searchParams.get("job_id") === id)
    return canonical;
  return "https://www.iguopin.com/job/detail?id=" + id;
}
export function shortlist(s, now = Date.now()) {
  const index = indexJobs(s);
  const clock = new Date(now + 8 * 3600000)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");
  index.cn = clock.slice(0, 10);
  const past = new Set(),
    reserved = new Set(),
    protectedGroups = new Set();
  for (const j of s.jobs.filter((j) => j.source === GP)) {
    if (priorityLabel(j)) {
      reserved.add(org(j));
      protectedGroups.add(scope(j));
    }
    if (
      sent(j) ||
      j.desk?.uncertain ||
      j.direct_receipt_pending ||
      j.desk?.receipt ||
      j.submission?.receipt
    )
      past.add(key(j));
  }
  const rows = selectedJobs(s)
    .map((j) => {
      const a = assess(j, index),
        end = priorityDeadline(j, true),
        d = j.guopin?.decision;
      const reasons = [...a.blocks];
      if (reserved.has(org(j)) || protectedGroups.has(scope(j)))
        reasons.push("本人单独办理，保留名额");
      if (past.has(key(j))) reasons.push("已投或回执待核对");
      if (j.deadline && (end.length === 10 ? end < index.cn : end <= clock))
        reasons.push("已截止");
      if (
        !preferred(j) &&
        (!j.location?.trim() ||
          !/(校招|校园招聘|应届生招聘)/.test(j.role + " " + j.notes) ||
          /社会招聘|社招/.test(j.role))
      )
        reasons.push("三城以外仅限已核实校招");
      if (d?.label === "暂缓" || j.desk?.later) reasons.push("已暂缓");
      const url = reviewUrl(j);
      if (!url) reasons.push("缺国聘职位编号");
      return { ...a, end, url, reasons: [...new Set(reasons)] };
    })
    .sort(
      (a, b) =>
        Number(!!a.reasons.length) - Number(!!b.reasons.length) ||
        Number(preferred(b.j)) - Number(preferred(a.j)) ||
        b.score - a.score ||
        (a.j.guopin?.decision?.order ?? Infinity) -
          (b.j.guopin?.decision?.order ?? Infinity) ||
        a.end.localeCompare(b.end) ||
        a.j.gpSelected.localeCompare(b.j.gpSelected) ||
        a.j.id.localeCompare(b.j.id),
    );
  const planned = new Map(),
    seen = new Set();
  for (const r of rows) {
    const group = scope(r.j),
      n = planned.get(group) || 0;
    if (seen.has(key(r.j))) r.reasons.push("本批重复");
    if (n + r.used >= (r.limit || 1))
      r.reasons.push(r.limit ? "本批已达限额" : "限额待核实，先准备一个首选");
    if (!r.reasons.length) {
      planned.set(group, n + 1);
      seen.add(key(r.j));
    }
  }
  return rows.sort(
    (a, b) => Number(!!a.reasons.length) - Number(!!b.reasons.length),
  );
}
export const batchRows = (s, n) =>
  shortlist(s)
    .filter((r) => !r.reasons.length)
    .slice(0, n);
export function prepareBatch(state, preview, n) {
  const rows = batchRows(state, n);
  if (
    !rows.length ||
    rows.length !== preview.length ||
    rows.some(
      ({ j, url }, i) =>
        j.id !== preview[i].j.id ||
        j.updated_at !== preview[i].j.updated_at ||
        url !== preview[i].url,
    )
  )
    changed();
  const ids = new Set(rows.map((r) => r.j.id)),
    stamp = new Date().toISOString();
  return {
    ...state,
    jobs: state.jobs.map((j) =>
      ids.has(j.id) ? { ...j, gpPrepared: stamp, updated_at: stamp } : j,
    ),
  };
}
export function packet(s, row) {
  const { j, fit } = row;
  const selected = Object.entries(applicationPolicy.online || {}).find(
    ([, v]) => v && v === j.role_category,
  )?.[0];
  const manual =
    selected ||
    (/机器学习|人工智能研发|算法与智能体/.test(j.role_category)
      ? "research"
      : /金融科技|风险建模/.test(j.role_category)
        ? "finance"
        : /能源预测/.test(j.role_category)
          ? "energy"
          : /数据分析与AI产品/.test(j.role_category)
            ? "general"
            : null);
  const track = manual ? { ...fit.track, key: manual } : fit.track;
  const name =
    j.role_category ||
    applicationPolicy.online?.[track.key] ||
    gpTracks[track.key];
  const available = libraryForJob(s.library, j, track.key, "zh").filter(
    (r) =>
      r.value.trim() &&
      !r.key.startsWith("private") &&
      (r.scoped || r.verified),
  );
  const keys = [
    ...new Set([
      ...answerKeys(j, track),
      "projects",
      "work",
      "education",
      "certs",
      "languages",
    ]),
  ];
  const answers = keys
    .map((k) => available.find((r) => r.key === k))
    .filter(Boolean);
  const choices = recommend(j, s.resumes || [], "zh").filter((x) => x.eligible);
  const resume =
    choices.find((x) => x.r.job_id === j.id) ||
    choices.find(
      (x) => name && (x.r.name.includes(name) || x.r.role_category === name),
    );
  return { name, resume: resume?.r, answers };
}
