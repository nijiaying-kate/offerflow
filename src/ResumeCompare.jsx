import { useState, useMemo } from "react";
import { Modal } from "./components";
import { compareLines } from "./textDiff";
import { listVersions, versionData } from "./storage";

function Comparison({ r, choices, history }) {
  const [id, pick] = useState(""),
    [full, toggle] = useState(false),
    [saved, set] = useState(null),
    [error, fail] = useState("");
  const [loading, wait] = useState(false);
  const selected = choices.find((c) => c.id === id)?.file || saved;
  const diff = useMemo(
    () => selected && compareLines(selected.resume_draft, r.resume_draft),
    [selected, r.resume_draft],
  );
  async function change(value) {
    pick(value);
    set(null);
    fail("");
    if (!value.startsWith("history:")) return;
    wait(true);
    try {
      const archive = await versionData(value.slice(8));
      const row = archive.data.resumes.find((x) => x.id === r.id);
      if (!row) throw Error("此时还没有这份简历，请选择其他时间。");
      set(row);
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="p2 findPanel">
      <b>当前版本 · {r.name}</b>
      <label>
        选择对比基准
        <select
          disabled={loading}
          value={id}
          onChange={(e) => change(e.target.value)}
        >
          <option value="">请选择历史版本或其他简历</option>
          {history.map((h) => (
            <option key={h.id} value={"history:" + h.id}>
              本地历史 · {new Date(h.at).toLocaleString()}
            </option>
          ))}
          {choices.map(({ id, file, source }) => (
            <option key={id} value={id}>
              {source} · {file.name} ·{" "}
              {new Date(file.captured_at || file.updated_at).toLocaleString()}
            </option>
          ))}
        </select>
      </label>
      {loading && <p>正在读取历史版本…</p>}
      {error && <p role="status">{error}</p>}
      {diff && (
        <>
          <p>
            新增 {diff.filter((d) => d.kind === "add").length} 行 · 删除{" "}
            {diff.filter((d) => d.kind === "remove").length} 行
          </p>
          <button aria-pressed={full} onClick={() => toggle(!full)}>
            {full ? "只看变化" : "显示全文"}
          </button>
          <div className="lineDiff">
            {diff.every((d) => d.kind === "same") && !full ? (
              <p>两份正文一致。</p>
            ) : (
              diff
                .filter((d) => full || d.kind !== "same")
                .map((d, i) => (
                  <div key={i} className={d.kind}>
                    {{ same: "  ", add: "+ ", remove: "− " }[d.kind] + d.line}
                  </div>
                ))
            )}
          </div>
        </>
      )}
      <small>
        仅比较提取的正文，保留原始文件及版式。超长文档的中间变化按整段显示。
      </small>
    </div>
  );
}
export default function ResumeCompare({ state, record }) {
  const [history, show] = useState(null);
  const choices = useMemo(
    () =>
      history
        ? [
            ...(state.deskResumes || []).map((x) => ({
              id: "desk:" + x.id,
              file: x.file,
              source: "投递留档",
            })),
            ...state.resumes
              .filter((x) => x.id !== record.id)
              .map((file) => ({
                id: "r:" + file.id,
                file,
                source: file.captured_at ? "手动快照" : "简历",
              })),
          ].filter((x) => x.file.resume_draft)
        : [],
    [history, state, record.id],
  );
  return (
    <>
      <button
        type="button"
        onClick={async () => show(await listVersions().catch(() => []))}
      >
        对比简历版本
      </button>
      {history && (
        <Modal title="简历正文差异" onClose={() => show(null)} wide>
          <Comparison r={record} choices={choices} history={history} />
        </Modal>
      )}
    </>
  );
}
