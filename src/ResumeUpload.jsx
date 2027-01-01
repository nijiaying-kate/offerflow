import { predecessors, suggestedBase } from "./resumeImpact";
import { Impact } from "./ImpactPanel";
import { useRef, useEffect, useState } from "react";
import { Upload, X, FileText } from "lucide-react";
import { readResumePair } from "./resumeImport";
export default function ResumeUpload({
  create,
  close,
  directions = [],
  tabs = [],
  activeTab = "",
  refreshRole,
  state,
  observed,
}) {
  const dialog = useRef(null),
    input = useRef(null),
    version = useRef(0);
  const [parent, pick] = useState(null);
  const [item, setItem] = useState(null),
    [tab, setTab] = useState(activeTab),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [saving, setSaving] = useState(false),
    [drag, setDrag] = useState(false);
  useEffect(() => {
    dialog.current.showModal();
  }, []);
  async function load(files) {
    if (!files.length || saving) return;
    const id = ++version.current;
    setError("");
    setItem(null);
    pick(null);
    setLoading(true);
    try {
      const result = await readResumePair(Array.from(files));
      if (id === version.current) setItem(result);
    } catch (e) {
      if (id === version.current) setError(e.message);
    } finally {
      if (id === version.current) setLoading(false);
    }
  }
  const canGroup =
    item && !item.record.is_template && !item.record.is_role_resume;
  const destination = canGroup ? tab.trim() : "";
  const matches =
    item?.record.original.ext === "pdf" &&
    item.record.resume_draft &&
    refreshRole
      ? directions.filter((r) => r.original.name === item.record.original.name)
      : [];
  const match = matches.length === 1 ? matches[0] : null;
  const choices = predecessors(state?.resumes || [], item?.record);
  const previous =
    parent === null
      ? suggestedBase(choices, item?.record)
      : choices.find((x) => x.id === parent);
  async function replace() {
    if (!match || saving || loading) return;
    setSaving(true);
    if (await refreshRole(match, item.record)) close();
    else {
      setSaving(false);
      setError("未更新。请检查当前版本并重新选择文件。");
    }
  }
  async function save() {
    setSaving(true);
    const record = item.record.is_template
      ? { ...item.record, resume_draft: "" }
      : previous
        ? { ...item.record, previousId: previous.id }
        : item.record;
    if (
      await create(
        destination ? { ...record, resume_tab: destination } : record,
      )
    )
      close();
    else {
      setSaving(false);
      setError("未保存，请检查浏览器可用空间后重试。");
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="rs-upload-title"
      className="rs-upload"
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) close();
      }}
    >
      <header>
        <h2 id="rs-upload-title">上传简历</h2>
        <button aria-label="关闭上传" disabled={saving} onClick={close}>
          <X size={18} />
        </button>
      </header>
      <input
        ref={input}
        hidden
        type="file"
        multiple
        aria-label="选择简历文件"
        accept=".docx,.doc,.pdf"
        onChange={(e) => {
          load(e.target.files);
          e.target.value = "";
        }}
      />
      <button
        className="rs-drop"
        data-drag={drag}
        disabled={saving}
        onClick={() => input.current.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          load(e.dataTransfer.files);
        }}
      >
        {item ? <FileText size={24} /> : <Upload size={24} />}
        <strong>
          {loading
            ? "正在读取…"
            : item?.record.original.name || "拖放文件或点击选择"}
        </strong>
        <span>
          {item ? "点击更换文件" : "Word（.docx / .doc）或 PDF · 最大 8 MB"}
        </span>
      </button>
      {!item && (
        <p>上传 Word 时可同时选择同名的 PDF（1 MB 以内），用于预览原件。</p>
      )}
      {item?.record.original_preview && (
        <p>已配对同名 PDF，可预览上传时的版式。</p>
      )}
      {error && <p role="alert">{error}</p>}
      {item?.warning && <p role="status">{item.warning}</p>}
      {item && (
        <label>
          简历名称
          <input
            value={item.record.name}
            onChange={(e) =>
              setItem({
                ...item,
                record: { ...item.record, name: e.target.value },
              })
            }
          />
        </label>
      )}
      {item?.record.original.ext === "pdf" && (
        <label className="rs-template-choice">
          <input
            type="checkbox"
            checked={!!item.record.is_role_resume}
            onChange={(e) =>
              setItem({
                ...item,
                record: { ...item.record, is_role_resume: e.target.checked },
              })
            }
          />
          单列为岗位方向简历
        </label>
      )}
      {item && item.record.original.ext !== "pdf" && (
        <label className="rs-template-choice">
          <input
            type="checkbox"
            checked={!!item.record.is_template}
            onChange={(e) =>
              setItem({
                ...item,
                record: { ...item.record, is_template: e.target.checked },
              })
            }
          />
          作为只读原模板保存
        </label>
      )}
      {canGroup && (
        <label className="rs-tab-field">
          简历分页（可选）
          <input
            aria-label="简历分页（可选）"
            list="rs-tab-names"
            maxLength={40}
            placeholder="选择或新建分页，留空存入基础简历"
            value={tab}
            onChange={(e) => setTab(e.target.value)}
          />
          <datalist id="rs-tab-names">
            {tabs.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </label>
      )}
      {!!choices.length && (
        <label>
          同语种对照版本
          <select
            aria-label="同语种对照版本"
            value={previous?.id || ""}
            onChange={(e) => pick(e.target.value)}
          >
            <option value="">独立保存，不关联旧版</option>
            {choices.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {previous && (
        <Impact {...{ state, previous, observed }} next={item.record} preview />
      )}
      {item?.record.resume_draft && (
        <div className="rs-extract">
          {item.record.resume_draft.slice(0, 650)}
        </div>
      )}
      <p>
        仅保存在本机浏览器，原件会随备份导出。提取的文字可编辑，排版可能与原件不同。
      </p>
      {match && (
        <div>
          <p>
            已有同名方向文件。更新会替换 PDF 和编辑正文，保留名称及投递快照。
          </p>
          <button disabled={saving || loading} onClick={replace}>
            更新「{match.name}」原件和正文
          </button>
        </div>
      )}
      <footer>
        <button onClick={close} disabled={saving}>
          取消
        </button>
        <button
          className="rs-confirm"
          disabled={!item?.record.name.trim() || saving || loading}
          onClick={save}
        >
          {saving
            ? "保存中…"
            : item?.record.is_template
              ? "保存到原模板"
              : item?.record.is_role_resume
                ? "保存到岗位方向简历"
                : destination
                  ? "保存到「" + destination + "」"
                  : "保存到基础简历"}
        </button>
      </footer>
    </dialog>
  );
}
