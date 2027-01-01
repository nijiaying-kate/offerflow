import { checkField } from "./formRules";
import { jobPacket } from "./jobPacket";
import { channelName } from "./outcomes";
import { hasSubmission } from "./lifecycle";
import { download, sameData } from "./model";
export const strategies = [
  "个人贡献",
  "科研创新",
  "业务价值",
  "技术深度",
  "协作与交付",
  "综合",
];
export function formFor(j) {
  return {
    id: j ? "job-" + j.id : "personal",
    jobId: j?.id || "",
    company: j?.company || "",
    raw: "",
    rows: [],
    step: 0,
    checks: [],
    documentIds: [],
    resumeId: "",
    files: [],
    custom: "",
    strategy: "",
  };
}
export const kits = {
  "R-Agent": ["推荐岗位条件", "应募材料", "猎头沟通"],
  Mynavi: ["ES", "自己PR", "志望動機"],
  日本官网: ["履歴書", "職務経歴書", "研究概要", "志望動機"],
  LinkedIn: ["英文简历", "Cover Letter", "筛选问题"],
  国聘网: ["资格条件", "志愿限制", "证明材料", "报名表"],
  国内官网: ["中文简历", "项目经历", "报名附件"],
};
export function kitChannel(j) {
  const name = channelName(j);
  return j.r_agent || /r[- ]?agent/i.test(name)
    ? "R-Agent"
    : /mynavi/i.test(name)
      ? "Mynavi"
      : /linkedin/i.test(name)
        ? "LinkedIn"
        : /国聘/.test(name)
          ? "国聘网"
          : name === "日本官网"
            ? name
            : j.direct_country === "CN" || /官网/.test(name)
              ? "国内官网"
              : name;
}
export function requirements(j, f) {
  return [
    ...new Set([
      "核对公司与岗位",
      ...(Object.hasOwn(kits, kitChannel(j))
        ? kits[kitChannel(j)]
        : ["岗位简历", "申请问答"]),
      ...f.custom
        .split(/\n/)
        .map((x) => x.trim())
        .filter(Boolean),
      "最终附件与平台要求",
    ]),
  ];
}
export function kitProgress(j, f) {
  const steps = requirements(j, f);
  const complete = f.rows.filter((r) => !checkField(r, f.rows)).length;
  return {
    steps,
    done: steps.filter((s) => f.checks.includes(s)).length + complete,
    total: steps.length + f.rows.length,
  };
}
const safe = (s) =>
  Array.from(
    s
      .normalize("NFKC")
      .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, "_")
      .replace(/^[. ]+|[. ]+$/g, ""),
  )
    .slice(0, 48)
    .join("") || "file";
export function packData(state, j, f, observed) {
  const packet = jobPacket(state, j);
  const cv =
    packet.snapshots[0] ||
    (f.resumeId === "none"
      ? null
      : f.resumeId
        ? state.resumes.find((x) => x.id === f.resumeId)
        : state.resumes.find(
            (r) => r.id === (j.desk?.resumeId || j.journey?.ai?.resumeId),
          ));
  const files = [];
  function add(name, body, original) {
    if (!body?.trim() && !original) return;
    files.push({
      name:
        String(files.length + 1).padStart(2, "0") +
        "_" +
        safe(name) +
        "." +
        (original?.ext || "txt"),
      // Keep the empty text field identical to the portable file schema.
      ...(original ? { original, body: "" } : { body }),
    });
  }
  if (cv?.original) add("简历原件_" + cv.name, null, cv.original);
  if (cv?.pdf_snapshot && cv.pdf_snapshot !== cv.original?.data)
    add("简历快照_" + cv.name, null, {
      name: safe(cv.name) + ".pdf",
      ext: "pdf",
      data: cv.pdf_snapshot,
    });
  if (cv?.resume_draft) add("简历正文_" + cv.name, cv.resume_draft);
  const submission = hasSubmission(j, observed) ? j.submission : j.direct_draft;
  const attachments = [...(submission?.files || []), ...f.files];
  for (const file of attachments)
    add(file.name.replace(/\.[^.]+$/, ""), null, file);
  add(
    "平台回答",
    [submission?.motivation, submission?.answers].filter(Boolean).join("\n\n"),
  );
  const ai = j.journey?.ai;
  const versions = [...(ai?.documents || [])];
  if (ai?.letter)
    versions.push({ at: "letter", format: "申请动机", body: ai.letter });
  const selected = versions.filter((d) => f.documentIds.includes(d.at));
  for (const d of selected)
    add(d.format + "_" + (d.language || "正文"), d.body);
  for (const r of f.rows)
    if (r.body.trim()) add(r.format, r.prompt + "\n\n" + r.body);
  const issues = f.rows
    .map(
      (r, i) =>
        checkField(r, f.rows) &&
        "第 " + (i + 1) + " 题 · " + checkField(r, f.rows),
    )
    .filter(Boolean);
  if (f.resumeId && f.resumeId !== "none" && !cv)
    issues.push("已选简历已移除，请重新选择");
  if (selected.length !== f.documentIds.length)
    issues.push("申请稿发生变化，请重新选择");
  if (!files.length) issues.push("尚无可保存的材料");
  if (f.raw.trim() && !f.rows.length) issues.push("请先识别网申题目");
  const review = {
    ...submission,
    files: attachments,
    answers: [
      submission?.answers,
      ...selected.map((d) => d.body),
      ...f.rows.map((r) => r.body),
    ]
      .filter(Boolean)
      .join("\n"),
  };
  return { cv, versions, files, issues, review };
}
export function archivePack(s, j, f, expected, observed) {
  const current = s.jobs.find((x) => x.id === j.id);
  if (
    !current ||
    !hasSubmission(current, observed) ||
    !sameData(j, current) ||
    !sameData(
      s.applicationForms?.find((x) => x.jobId === j.id),
      f,
    )
  )
    throw Error("投递或草稿有变化，请保存后重新核对。");
  const { files, issues, cv } = packData(s, current, f, observed);
  const { done, total } = kitProgress(current, f);
  if (done !== total) throw Error("请先核对清单和必填题。");
  if (issues.length || !sameData(files, expected))
    throw Error("材料发生变化，请重新检查。");
  const at = new Date().toISOString();
  const versionId =
    current.desk?.snapshotId || current.confirmedSnapshotId || "";
  const history = s.packHistory || [];
  const last = history.find((x) => x.jobId === j.id);
  if (last && sameData(files, last.files) && last.strategy === f.strategy)
    throw Error("已留存这版材料。");
  const snapshot = {
    id: crypto.randomUUID(),
    jobId: j.id,
    at,
    role: j.role,
    company: j.company,
    files,
    strategy: f.strategy,
    versionId,
  };
  if (cv && !versionId) {
    const id = crypto.randomUUID();
    snapshot.versionId = id;
    s = {
      ...s,
      deskResumes: [
        ...(s.deskResumes || []),
        { id, file: { ...cv, captured_at: at, is_final_version: true } },
      ],
      jobs: s.jobs.map((x) =>
        x.id === j.id ? { ...x, confirmedSnapshotId: id, updated_at: at } : x,
      ),
    };
  }
  return { ...s, packHistory: [snapshot, ...history] };
}
export async function buildZip(pack) {
  const { default: Zip } = await import("jszip");
  const zip = new Zip();
  const prefix =
    safe(pack.company).slice(0, 24) + "_" + safe(pack.role).slice(0, 24);
  pack.files.forEach(({ name, body, original }, i) => {
    const stem = safe(name.replace(/\.[^.]+$/, ""));
    const file =
      prefix + "_" + (i + 1) + "_" + stem + "." + (original?.ext || "txt");
    if (original) zip.file(file, original.data, { base64: true });
    else zip.file(file, body || "");
  });
  return {
    name: prefix + ".zip",
    data: await zip.generateAsync({ type: "blob" }),
  };
}
export async function exportPack(pack, notify) {
  try {
    const { name, data } = await buildZip(pack);
    download(data, name, "application/zip");
  } catch {
    notify("未能导出申请包，请检查附件和浏览器存储。", true);
  }
}
