import { useRef, useEffect, useState } from "react";
import { Upload, X, FileText } from "lucide-react";
import { readResume } from "./resumeImport";
export default function ResumeUpload({ create, close }) {
  const dialog = useRef(null),
    input = useRef(null),
    version = useRef(0);
  const [item, setItem] = useState(null),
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
    setLoading(true);
    try {
      if (files.length !== 1) throw Error("请一次选择一份简历。");
      const result = await readResume(files[0]);
      if (id === version.current) setItem(result);
    } catch (e) {
      if (id === version.current) setError(e.message);
    } finally {
      if (id === version.current) setLoading(false);
    }
  }
  async function save() {
    setSaving(true);
    if (await create(item.record)) close();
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
      {item?.record.resume_draft && (
        <div className="rs-extract">
          {item.record.resume_draft.slice(0, 650)}
        </div>
      )}
      <p>
        仅保存在本机浏览器，原件会随备份导出。提取的文字可编辑，排版可能与原件不同。
      </p>
      <footer>
        <button onClick={close} disabled={saving}>
          取消
        </button>
        <button
          className="rs-confirm"
          disabled={!item?.record.name.trim() || saving || loading}
          onClick={save}
        >
          {saving ? "保存中…" : "保存到基础简历"}
        </button>
      </footer>
    </dialog>
  );
}
