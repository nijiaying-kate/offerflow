import { tooLong } from "./formRules";
import { angle, languageOf } from "./positioning";
import { owner } from "./agents";
import { dispatchAgent, handoff, fresh, sources } from "./agentWork";
import { jobPacket } from "./jobPacket";
import { needsEvidence } from "./journeyStages";
import { contextFor, practiceNotes, redact } from "./knowledge";
import { schedule, stageName, citationsFor, stamp } from "./conductor";
import { hasSubmission } from "./lifecycle";
import { upsert, newResume, sameData } from "./model";
import { readMeter, recordReuse } from "./taskMeter";
const now = () => new Date().toISOString();
export function candidate(state, base, job) {
  return contextFor(state, base, job).profile;
}
export async function updateAI(mutate, j, patch, note, resume, validate) {
  return mutate((s) => {
    const current = s.jobs.find((x) => x.id === j.id);
    if (
      !current?.journey ||
      current.journey.jd !== j.journey.jd ||
      current.company !== j.company ||
      current.role !== j.role ||
      current.is_archived
    )
      throw Error("岗位已更改，请重新启动。");
    validate?.(s, current);
    const f = current.journey;
    const next = upsert(s, "jobs", {
      ...current,
      journey: {
        ...f,
        ai: { ...f.ai, ...patch },
        log: [...f.log, { at: now(), note }],
      },
    });
    return resume ? upsert(next, "resumes", resume) : next;
  });
}
export const researchKey = (j) =>
  stamp(["research", { company: j.company, role: j.role }, null]);
export async function pipeline({
  job: j,
  state,
  base,
  profile,
  mutate,
  say,
  existing,
  goal = "full",
  observed,
  observations,
  signal,
  language,
  focus,
  mode = readMeter().mode,
  preview = false,
  retryOnly = false,
  question,
}) {
  const data = state ? contextFor(state, base, j) : { profile, refs: [] };
  const post = {
    company: j.company,
    role: j.role,
    jd: j.journey.jd.slice(0, 18000),
  };
  const origin = await stamp(data.refs);
  let current = j,
    ai = j.journey.ai || {},
    draft = existing;
  const memory = state?.memory;
  const sent = hasSubmission(j, observed);

  const snapshot = state && jobPacket(state, j).snapshots[0]?.resume_draft;
  const lessons = state ? practiceNotes(state, j) : "";
  const completed = new Set();
  function route(job, workspace) {
    return schedule(
      job,
      goal,
      observed,
      workspace,
      undefined,
      observations,
      mode,
    );
  }
  function check(s, record, kind) {
    signal?.throwIfAborted();
    if (
      !sameData(record.journey.ai || {}, ai) ||
      record.status !== current.status ||
      !route(record, s).steps.includes(kind) ||
      (state &&
        (!sameData(memory, s.memory) ||
          !sameData(contextFor(s, base, record).refs, data.refs) ||
          (draft &&
            s.resumes.find((r) => r.id === draft.id)?.resume_draft !==
              draft.resume_draft) ||
          (sent &&
            jobPacket(s, record).snapshots[0]?.resume_draft !== snapshot)))
    )
      throw Error("岗位、记忆或素材已更新，已暂停。请核对后继续。");
  }
  const estimate = { calls: 0, reused: 0, web: false };
  let reused = 0,
    revision = "",
    corrected = false,
    audited = false,
    called = false;
  async function reuse(kind) {
    reused++;
    if (preview) estimate.reused++;
    else await recordReuse(kind);
  }
  const prefs = { angle: angle(j), language, focus, voice: memory?.voice };
  function paused(message) {
    if (preview) return estimate;
    say(message);
  }
  const identity = await researchKey(j);
  while (true) {
    signal?.throwIfAborted();
    const plan = route(current, state);
    if (mode === "deep" && completed.has("prepare") && !audited) {
      const auditInput = handoff("audit", {
        post,
        ai,
        profile: data.profile,
        resume: redact(draft?.resume_draft || "").slice(0, 16000),
        goal,
        ...prefs,
      });
      const key = await stamp(["audit", auditInput]);
      let verdict = ai.audit;
      if (verdict?.key === key && verdict.verdict === "pass" && !revision)
        await reuse("audit");
      else if (preview) estimate.calls++;
      else {
        if (retryOnly && called)
          return paused("单步已完成，选择执行计划继续。");
        say("交叉复核 · 人岗匹配 Agent 处理中");
        verdict = await dispatchAgent("audit", auditInput, signal);
        called = true;
        const saved = await updateAI(
          mutate,
          j,
          { audit: { ...verdict, key } },
          "人岗匹配 Agent · 简历复核 " + verdict.verdict,
          undefined,
          (s, record) => check(s, record, "prepare"),
        );
        current = saved.jobs.find((x) => x.id === j.id);
        ai = current.journey.ai;
        if (verdict.verdict === "revise" && !corrected) {
          corrected = true;
          revision = verdict.feedback.slice(0, 4000);
          completed.delete("prepare");
          continue;
        }
        if (verdict.verdict !== "pass")
          return paused("复核待确认 · " + verdict.feedback);
      }
      audited = true;
    }
    const kind = plan.steps.find((k) => !completed.has(k));
    if (!kind) {
      if (question && completed.has("apply")) {
        const { format, prompt, unit, breaks, limit } = question;
        const target =
          question.language && question.language !== "跟随岗位"
            ? question.language
            : language || languageOf(post.jd);
        const input = {
          ...post,
          profile: data.profile,
          language: target,
          voice: prefs.voice,
          angle: prefs.angle,
          format,
          prompt: limit
            ? prompt + "\n最终上限 " + limit + " " + unit + "，换行 " + breaks
            : prompt,
        };
        const key = await stamp(["compose", input, "progressive-v1"]);
        const docs = ai.documents || [];
        if (docs.some((d) => d.inputKey === key)) await reuse("compose");
        else if (preview) estimate.calls++;
        else {
          say("投递管理 Agent · 准备申请问答");
          const { document } = await dispatchAgent("compose", input, signal);
          const entry = {
            at: now(),
            format,
            language: target,
            prompt,
            unit,
            breaks,
            limit,
            body: document,
            inputKey: key,
          };
          await updateAI(
            mutate,
            j,
            { documents: [entry, ...docs] },
            "投递管理 Agent · 申请问答草稿",
            undefined,
            (s, record) => check(s, record, "apply"),
          );
          if (tooLong(document, entry))
            return paused("问答草稿已保存，超过字数上限，请修订后再使用。");
        }
      }
      if (preview) return estimate;
      say(
        plan.reason +
          " · " +
          completed.size +
          " 步已处理" +
          (reused ? "，复用 " + reused + " 步" : ""),
      );
      return;
    }
    const label = stageName(kind);
    if (!preview && kind === "fit" && !data.profile)
      throw Error(
        "没有匹配的个人证据。请选基础简历、补充素材或授权已核实的事实。",
      );
    const resume = redact((sent ? snapshot : draft?.resume_draft) || "").slice(
      0,
      12000,
    );
    const input = handoff(kind, {
      post,
      ai:
        ai.inputs?.research === identity
          ? ai
          : { ...ai, researchedAt: undefined },
      profile: data.profile,
      resume,
      lessons,
      goal,
      ...prefs,
    });
    const key = await stamp([
      kind,
      input,
      kind === "prepare"
        ? [origin, "progressive-v1"]
        : kind === "apply" || kind === "practice"
          ? "progressive-v2"
          : null,
    ]);
    const prev = ai.inputs?.[kind];
    const lostQuote =
      kind === "prepare" &&
      ai.retrieval &&
      prev === key &&
      draft?.resume_draft &&
      needsEvidence(ai, draft);
    if (lostQuote && goal !== "resume" && !revision) {
      return paused(
        "简历原文与引用不符，已暂停交接。请核对当前版本，或选择「定制简历」生成新稿。",
      );
      return;
    }
    const ready =
      kind === "prepare"
        ? !lostQuote && draft?.resume_draft
        : owner(kind).tasks[kind].required.every((k) => ai[k]?.trim()) &&
          (kind !== "research" || sources(ai.sources).length);
    if (
      ready &&
      !(kind === "prepare" && revision) &&
      (prev ? prev === key : !state) &&
      (kind !== "research" || !state || fresh(ai))
    ) {
      await reuse(kind);
      completed.add(kind);
      continue;
    }
    signal?.throwIfAborted();

    const cached =
      kind === "research" &&
      state?.jobs.find((other) => {
        const info = other.journey?.ai;
        return (
          other.id !== j.id &&
          !other.is_archived &&
          other.company === j.company &&
          other.role === j.role &&
          info?.inputs?.research === key &&
          fresh(info)
        );
      })?.journey.ai;
    if (cached) await reuse(kind);
    if (preview) {
      if (!cached) {
        estimate.calls++;
        if (kind === "research") estimate.web = true;
      }
      completed.add(kind);
      continue;
    }
    if (retryOnly && called && !cached)
      return paused("单步已完成，选择执行计划继续。");
    if (kind === "prepare" && revision)
      Object.assign(input, { revision, previous: resume });
    say(label + " · " + owner(kind).name + " Agent 处理中");
    const result = cached || (await dispatchAgent(kind, input, signal));
    if (!cached) called = true;
    signal?.throwIfAborted();
    const patch = cached
      ? {
          report: cached.report,
          sources: cached.sources,
          companyBrief: cached.companyBrief,
        }
      : { ...result };
    const inputs = { ...ai.inputs, [kind]: key };
    let review = false;
    if (kind === "apply" && ai.letter && ai.letter !== patch.letter) {
      patch.documents = [
        {
          at: now(),
          format: "申请动机 · 上一版",
          language: ai.letterLanguage || "原语言",
          body: ai.letter,
        },
        ...(ai.documents || []),
      ];
    }
    if (kind === "apply") patch.letterLanguage = language || "跟随岗位";
    if (kind === "research") {
      patch.researchedAt = cached?.researchedAt || now();
      patch.researchedCompany = j.company;
    }
    let nextDraft;
    if (kind === "prepare") {
      const citations = citationsFor(result, data.refs);
      const used = new Set(citations.flatMap((c) => c.ids));
      nextDraft = {
        ...newResume(j),
        ...(base ? { basisId: base } : {}),
        ...(language
          ? { name: j.company + " · " + j.role + " · " + language }
          : {}),
        job_description: j.journey.jd,
        resume_draft: result.resume,
        draftLanguage: language || languageOf(result.resume),
        matched_material_ids: data.refs
          .filter((r) => r.kind === "素材" && used.has(r.code))
          .map((r) => r.id),
        revision_notes: goal === "resume" ? ai.evidence : ai.strategy,
      };
      delete patch.resume;
      Object.assign(patch, {
        resumeId: nextDraft.id,
        citations,
        retrieval: origin,
        audit: undefined,
      });
      review =
        data.refs.length > 0 &&
        (!citations.length || citations.length !== result.citations.length);
      if (review) delete inputs.prepare;
      delete inputs.apply;
      delete inputs.practice;
    }
    const saved = await updateAI(
      mutate,
      j,
      { ...patch, inputs },
      owner(kind).name +
        " Agent · " +
        label +
        (review
          ? " · 来源待补查"
          : cached
            ? " · 复用同公司同岗位近 7 天调研"
            : " · 已完成"),
      nextDraft,
      (s, record) => check(s, record, kind),
    );
    if (nextDraft) draft = nextDraft;
    current = saved.jobs.find((x) => x.id === j.id);
    ai = current.journey.ai;
    if (review && mode === "deep" && !corrected) {
      revision = "逐条补齐简历原句与真实来源编号，删去没有依据的内容。";
      corrected = true;
      continue;
    }
    if (review) {
      say(
        "简历定制 · 引用不完整，草稿已保留。请核对个人资料后重新执行，暂不交给投递管理。",
      );
      return;
    }
    completed.add(kind);
  }
}
