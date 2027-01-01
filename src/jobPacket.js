import { hasSubmission } from "./lifecycle";
export const postingOf = (j) =>
  j.journey?.jd ||
  j.linkedin_jd ||
  j.r_agent?.description ||
  (j.source === "国聘网" ? j.notes : "") ||
  "";
export const adviceLabels = {
  prioritize: "优先申请",
  try: "值得尝试",
  verify: "先核实条件",
  pass: "建议暂不申请",
};
export function jobPacket(state, job) {
  const id = job.id;
  const matching = state.resumes.filter((r) => r.job_id === id);
  const actual = state.deskResumes?.find(
    (x) => x.id === (job.desk?.snapshotId || job.confirmedSnapshotId),
  )?.file;
  const recent = (a, b) => Date.parse(b.updated) - Date.parse(a.updated);
  return {
    drafts: matching.filter((r) => !r.captured_at),
    snapshots: actual ? [actual] : [],
    copies: matching.filter((r) => r.captured_at && r.id !== actual?.id),
    mail: (state.mail || []).filter((m) => m.jobId === id).sort(recent),
    rounds: (state.interviewNotes || [])
      .filter((n) => n.jobId === id)
      .sort(recent),
  };
}

export function confirmVersion(state, original, id) {
  const current = state.jobs.find((j) => j.id === original.id);
  if (
    !current ||
    current.desk?.snapshotId ||
    current.updated_at !== original.updated_at ||
    current.confirmedSnapshotId !== original.confirmedSnapshotId ||
    !hasSubmission(current)
  )
    throw Error("投递记录已更新，请重新核对。");
  let archive = state.deskResumes || [],
    confirmedSnapshotId;
  if (id) {
    const file = state.resumes.find((r) => r.id === id);
    if (!file?.captured_at || (file.job_id && file.job_id !== current.id))
      throw Error("请选择当前岗位或通用简历的只读快照。");
    confirmedSnapshotId = archive.find(
      (row) =>
        row.file.id === file.id &&
        row.file.updated_at === file.updated_at &&
        JSON.stringify(row.file) === JSON.stringify(file),
    )?.id;
    if (!confirmedSnapshotId) {
      confirmedSnapshotId = crypto.randomUUID();
      archive = [
        ...archive,
        { id: confirmedSnapshotId, file: structuredClone(file) },
      ];
    }
  }
  return {
    ...state,
    deskResumes: archive,
    jobs: state.jobs.map((j) =>
      j === current
        ? { ...j, confirmedSnapshotId, updated_at: new Date().toISOString() }
        : j,
    ),
  };
}
