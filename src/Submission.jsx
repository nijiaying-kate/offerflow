import { useEffect, useState } from "react";
import { ChevronDown, Download, ExternalLink, Paperclip } from "lucide-react";
import { Field } from "./components";
import { downloadOriginal, readOriginal } from "./resumeImport";
import "./submission.css";

function Original({ file, onRemove }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (file.ext !== "pdf") return;
    const bytes = Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0));
    const link = URL.createObjectURL(
      new Blob([bytes], { type: "application/pdf" }),
    );
    setUrl(link);
    return () => URL.revokeObjectURL(link);
  }, [file]);
  return (
    <div className="submissionFile">
      <Paperclip size={15} />
      <span>{file.name}</span>
      {url && (
        <a href={url} target="_blank" rel="noopener noreferrer">
          查看 PDF 原件 <ExternalLink size={13} />
        </a>
      )}
      <button type="button" onClick={() => downloadOriginal(file)}>
        <Download size={14} /> 下载原件
      </button>
      {onRemove && (
        <button type="button" onClick={onRemove}>
          移除附件
        </button>
      )}
    </div>
  );
}

const fields = [
  ["motivation", "志望动机原文"],
  ["answers", "表单留言与其他回答原文"],
  ["receipt", "官网回执原文"],
];

export function SubmissionView({ job, draft = false }) {
  const [expanded, setExpanded] = useState(false);
  const data = draft ? job.direct_draft : job.submission;
  if (!data) return null;
  return (
    <details
      className="submissionView"
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>
        <ChevronDown size={14} />
        {draft ? "查看申请草稿（未提交）" : "查看投递材料"}
        {data.files.length > 0
          ? " · 原件 " + data.files.length + " 份"
          : data.no_file
            ? " · 未上传附件"
            : ""}
        {data.motivation && " · 志望动机"}
        {data.answers && " · 表单回答"}
      </summary>
      {expanded && (
        <div>
          <strong>
            {job.company}　{job.applied_date || ""}
          </strong>
          {data.files.map((file, i) => (
            <Original key={i} file={file} />
          ))}
          {data.no_file && <p>{draft ? "仅填表，无附件。" : "本次仅提交表单，未上传附件。"}</p>}
          {fields.map(
            ([key, title]) =>
              data[key] && (
                <div className="submissionText" key={key}>
                  <b>{title}</b>
                  <p>{data[key]}</p>
                </div>
              ),
          )}
        </div>
      )}
    </details>
  );
}

export function SubmissionFields({ value, onChange, reading, setReading, draft = false }) {
  const [error, setError] = useState("");
  const data = value || { files: [] };
  function change(partial) {
    const next = { ...data, ...partial };
    const any =
      next.no_file ||
      next.files.length ||
      fields.some(([key]) => next[key]?.trim());
    onChange(any ? next : undefined);
  }
  async function attach(event) {
    const list = Array.from(event.target.files);
    event.target.value = "";
    if (!list.length) return;
    setReading(true);
    setError("");
    try {
      const files = [...data.files];
      for (const file of list) {
        const original = await readOriginal(file);
        if (
          !files.some(
            (f) => f.name === original.name && f.data === original.data,
          )
        )
          files.push(original);
      }
      change({ files, no_file: false });
    } catch (e) {
      setError(e.message);
    } finally {
      setReading(false);
    }
  }
  return (
    <details className="wide submissionEdit">
      <summary>{draft ? "申请草稿（未提交）" : "实际投递材料"}{value ? " · 已填写" : ""}</summary>
      <fieldset disabled={reading}>
        <p>
          {draft ? "仅保存在本机。保存草稿不会向企业发送申请。" : "只保存本次提交的原件和回答。文件仅保存在本机，随完整备份导出。"}
        </p>
        {data.files.map((file, i) => (
          <Original
            key={i}
            file={file}
            onRemove={() =>
              change({ files: data.files.filter((_, n) => n !== i) })
            }
          />
        ))}
        {!data.no_file && (
          <Field title={draft ? "添加申请草稿附件" : "添加已提交的原件（PDF 或 Word，每份最多 8 MB）"}>
            <input
              type="file"
              accept=".pdf,.doc,.docx"
              multiple
              onChange={attach}
            />
          </Field>
        )}
        {reading && <small role="status">正在读取原件…</small>}
        {error && <small role="alert">{error}</small>}
        {!data.files.length && (
          <label className="submissionCheck">
            <input
              type="checkbox"
              checked={!!data.no_file}
              onChange={(e) => {
                setError("");
                change({ no_file: e.target.checked });
              }}
            />
            {draft ? "本次申请不需要附件" : "本次未上传附件"}
          </label>
        )}
        {fields.filter(([key]) => !draft || key !== "receipt").map(([key, title]) => (
          <Field key={key} title={draft ? "拟提交 · " + title : title}>
            <textarea
              rows={key === "receipt" ? 2 : 5}
              value={data[key] || ""}
              onChange={(e) => change({ [key]: e.target.value })}
            />
          </Field>
        ))}
      </fieldset>
    </details>
  );
}
