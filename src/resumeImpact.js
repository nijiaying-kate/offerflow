import { changesBetween } from "./reviewGate";
import { hasSubmission } from "./lifecycle";
import { languageOf, skillsIn, contains } from "./positioning";
import { postingOf } from "./jobPacket";

const lang = (r) =>
  r.draftLanguage && r.draftLanguage !== "跟随岗位"
    ? r.draftLanguage
    : languageOf(r.resume_draft);
const stem = (r) =>
  (r.original?.name || r.name)
    .normalize("NFKC")
    .replace(/\.(docx?|pdf)$/i, "")
    .replace(/[ _.-]+(?:v\d+|rev\d+|新版|修订版|修改版|final)$/i, "")
    .trim()
    .toLowerCase();

export function predecessors(list, r) {
  if (!r?.resume_draft || r.is_template) return [];
  return list.filter(
    (x) =>
      x.id !== r.id &&
      !x.is_template &&
      !x.captured_at &&
      x.resume_draft &&
      lang(x) === lang(r),
  );
}
export function suggestedBase(list, r) {
  const matches = list.filter((x) => stem(x) === stem(r));
  return matches.length === 1 ? matches[0] : undefined;
}
export function resumeImpact(state, previous, next, observed = new Map()) {
  const delta = changesBetween(previous.resume_draft, next.resume_draft);
  const result = { ...delta, affected: [], frozen: [], projects: [] };
  if (!delta.reordered || lang(previous) !== lang(next)) return result;
  const changed = [...delta.added, ...delta.removed]
    .join("\n")
    .normalize("NFKC")
    .toLowerCase();
  const matches = state.materials.filter(
    (m) =>
      m.title?.trim().length >= 3 &&
      changed.includes(m.title.trim().normalize("NFKC").toLowerCase()),
  );
  result.projects = [...new Set(matches.map((m) => m.title))];
  const projectIds = new Set(matches.map((m) => m.id));
  const key = previous.id;
  const forms = new Map(state.applicationForms?.map((f) => [f.jobId, f]));
  const archived = new Set(state.packHistory?.map((p) => p.jobId));
  const snapshots = new Map(state.deskResumes?.map((r) => [r.id, r.file]));
  const derived = new Set(
    state.resumes
      .filter(
        (r) =>
          (r.basisId === key ||
            r.matched_material_ids?.some((id) => projectIds.has(id))) &&
          lang(r) === lang(next),
      )
      .map((x) => x.id),
  );
  const linked = (id) => id === key || derived.has(id);
  const fragments = delta.removed
    .filter((line) => line.length >= 12)
    .slice(0, 80);
  const newSkills = skillsIn(delta.added.join("\n")).filter(
    (t) => !contains(previous.resume_draft, t),
  );
  const mentions = (body) => body && fragments.some((t) => body.includes(t));
  const interviews = new Map();
  for (const n of state.interviewNotes || []) {
    if (!interviews.has(n.jobId)) interviews.set(n.jobId, []);
    interviews.get(n.jobId).push(n);
  }
  for (const j of state.jobs) {
    const f = forms.get(j.id),
      ai = j.journey?.ai;
    const snapshot = snapshots.get(j.desk?.snapshotId || j.confirmedSnapshotId);
    const direct =
      j.id === previous.job_id ||
      [
        f?.resumeId,
        j.desk?.resumeId,
        ai?.resumeId,
        snapshot?.id,
        snapshot?.basisId,
      ].some(linked);
    const text = [
      ...(ai?.documents || []).map((d) => d.body),
      ai?.letter,
      j.direct_draft?.answers,
      j.direct_draft?.motivation,
    ];
    const rows = f?.rows.filter((r) => mentions(r.body)) || [];
    const notes = interviews.get(j.id);
    const practice =
      mentions(ai?.prep) ||
      notes?.some((n) => mentions(n.example) || mentions(n.intro));
    const literal = text.some(mentions) || rows.length || practice;
    if (!direct && !literal) continue;
    const sent =
      hasSubmission(j, observed.get(j.r_agent?.platform_id)) || !!snapshot;
    const reasons = [];
    if (direct) reasons.push("关联简历");
    if (!sent) {
      if (text.some(mentions)) reasons.push("申请稿引用旧表述");
      else if (direct && text.some(Boolean)) reasons.push("复核申请稿");
      if (rows.length)
        reasons.push(...rows.map((r) => "网申 · " + r.prompt.slice(0, 50)));
      else if (direct && f?.rows.length) reasons.push("复核 ES / 网申回答");
      const terms = newSkills.filter((t) => contains(postingOf(j), t));
      if (terms.length) reasons.push("可突出 " + terms.join("、"));
    }
    if (
      practice ||
      (direct && (notes?.length || ai?.prep || ai?.turns?.length))
    )
      reasons.push("更新面试回答");
    if (sent || archived.has(j.id)) result.frozen.push(j);
    if (!j.is_archived && (!sent || reasons.includes("更新面试回答")))
      result.affected.push({ job: j, reasons, sent });
  }
  return result;
}
