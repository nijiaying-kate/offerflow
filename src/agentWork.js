import { metered } from "./taskMeter";
import { sameJobRoot } from "./jobGroups";
import { agenda } from "./mail";
import { collisions, timing } from "./schedule";
import { langFor } from "./deskRules";
import { preflight } from "./preparation";
import { relationships, restrictions } from "./relations";
import { jobFacts, localTime } from "./lifecycle";
import { jobPacket, adviceLabels } from "./jobPacket";
import { agentInput, owner } from "./agents";

export function dispatchAgent(kind, input, signal) {
  return metered(kind, signal, () => request(kind, input, signal));
}
async function request(kind, input, signal) {
  const r = await fetch("/_journeyAI", {
    method: "POST",
    signal,
    headers: { "X-OfferFlow": "1" },
    body: JSON.stringify({ kind, input: agentInput(kind, input) }),
  }).catch((e) => {
    if (e.name === "AbortError") throw e;
    throw Error("无法连接本地 AI 服务，请重试。");
  });
  if (r.status === 409) throw Error("另一个 AI 任务正在运行，请稍后重试。");
  if (!r.ok || !r.headers.get("content-type")?.includes("application/json"))
    throw Error(
      "AI 调用未完成。请检查本地开发服务、Codex 登录状态和网络，然后重试。",
    );
  const result = await r.json();
  const agent = owner(kind);
  const { required, output } = agent.tasks[kind];
  if (
    kind === "research" &&
    (typeof result?.sources !== "string" || !sources(result.sources).length)
  )
    throw Error("没有可靠来源，企业研究已暂停。");
  if (
    required.some((k) => typeof result?.[k] !== "string" || !result[k].trim())
  )
    throw Error(agent.name + "没有返回完整结果，请从这里继续。");
  if (
    kind === "fit" &&
    (!["review", "skip", "proceed"].includes(result.decision) ||
      (result.recommendation !== undefined &&
        !Object.hasOwn(adviceLabels, result.recommendation)))
  )
    throw Error("无法判断匹配度，请重试。");
  if (
    kind === "interview" &&
    input.answer?.trim() &&
    (typeof result.feedback !== "string" || !result.feedback.trim())
  )
    throw Error("未收到完整反馈，请重试。");
  if (
    kind === "audit" &&
    !["pass", "verify", "revise"].includes(result.verdict)
  )
    throw Error("复核结果不完整，请重试。");
  const answer = Object.fromEntries(
    output.map((k) => [
      k,
      typeof result[k] === "string" ? result[k] : undefined,
    ]),
  );
  if (kind === "prepare") answer.citations = result.citations;
  return answer;
}

export function discover(rows, pairs) {
  const root = sameJobRoot(pairs),
    seen = new Set(),
    picks = [];
  for (const row of rows) {
    if (["暂缓", "不考虑"].includes(row.bucket)) continue;
    const key = root(row.job.id);
    if (seen.has(key)) continue;
    seen.add(key);
    picks.push(row);
    if (picks.length === 3) break;
  }
  return picks;
}

export function sources(text = "") {
  return [
    ...new Set(
      text.split(/\s+/).filter((x) => {
        try {
          const u = new URL(x);
          return u.protocol === "https:" && !u.username && !u.password;
        } catch {
          return false;
        }
      }),
    ),
  ];
}

export function fresh(ai) {
  const age = Date.now() - Date.parse(ai?.researchedAt);
  return (
    age >= 0 &&
    age < 7 * 86400000 &&
    !!ai.report?.trim() &&
    !!sources(ai.sources).length
  );
}

export function handoff(
  kind,
  { post, ai, profile, resume, lessons, goal, language, voice, focus, angle },
) {
  const research = goal !== "resume" && fresh(ai);
  return agentInput(kind, {
    ...post,
    angle,
    language,
    voice,
    focus,
    profile,
    resume,
    lessons,
    brief: ai.brief?.slice(0, 4000),
    evidence: ai.evidence?.slice(0, 6000),
    gaps: ai.gaps?.slice(0, 3000),
    strategy: goal !== "resume" && ai.strategy?.slice(0, 6000),
    report: research && ai.report.slice(0, 12000),
    sources: research && ai.sources.slice(0, 3000),
  });
}

export function interviewReview(state, job, clock = localTime(Date.now())) {
  const rows = agenda({ jobs: [job], mail: state.mail }).filter((r) => r.mail);
  const mine = (r) => r.job?.id === job.id && !r.limit && r.kind === "interview";
  const invites = rows.filter((r) => mine(r) && timing(r, clock) !== "late");
  const conflicts = collisions(rows, clock).filter((pair) => pair.some(mine));
  return {
    invites: invites.map((r) =>
      r.uncertain ? "面试时间待确认" : "面试 " + r.at.replace("T", " "),
    ),
    conflicts: conflicts.map(
      (pair) =>
        "时间冲突 · " +
        pair.map((r) => r.at.replace("T", " ") + " " + r.label).join(" / "),
    ),
  };
}

export function reviewApplication(
  state,
  job,
  resume,
  observations,
  observed,
  language,
) {
  const info = jobFacts(job, observed);
  const packet = jobPacket(state, job);
  const related = relationships(state, observations)
    .forJob(job)
    .filter((r) => r.similar && r.submitted);
  const warnings = [];
  if (info.submitted) {
    if (!packet.snapshots[0]?.resume_draft?.trim())
      warnings.push("没有可读的投递快照，只按岗位准备面试");
  } else {
    for (const row of related)
      warnings.push(
        row.source +
          " · " +
          (row.same ? "同一岗位已投递" : "相似岗位已投递，请核对"),
      );
    warnings.push(
      ...restrictions(job),
      ...preflight(
        job,
        resume,
        { 中文: "zh", 日本語: "ja", English: "en" }[language] ||
          langFor({ ...job, linkedin_jd: job.journey?.jd || job.linkedin_jd }),
        state.jobs,
        state.library,
      ),
    );
  }
  return {
    warnings,
    mail: packet.mail.length,
    submitted: info.submitted,
    snapshot: packet.snapshots[0],
  };
}
