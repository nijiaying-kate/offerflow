import {PackReview} from "./ReviewCenter";
import { useState, useEffect, useRef } from "react";
import {
  formFor,
  kitChannel,
  kitProgress,
  packData,
  archivePack,
  exportPack,
  strategies,
} from "./kitRules";
import { FormFields } from "./FormDesk";
import { readOriginal } from "./resumeImport";
import { useLocalDraft } from "./useLocalDraft";
import { hasSubmission } from "./lifecycle";
import { preflight } from "./preparation";
import { langFor } from "./deskRules";
import { jobPacket } from "./jobPacket";
const toggle = (list, key) =>
  list.includes(key) ? list.filter((x) => x !== key) : [...list, key];
function Editor(props) {
  const { job: j, state, mutate, notify, observed } = props;
  const saved = useLocalDraft(props, "applicationForms", formFor(j));
  const { draft: f, change, status } = saved;
  const { steps, done, total } = kitProgress(j, f);
  const { cv, files, versions, issues, review } = packData(
    state,
    j,
    f,
    observed,
  );
  const sent = hasSubmission(j, observed);
  const frozen = jobPacket(state, j).snapshots[0];
  const [reading, lock] = useState(false);
  const notes = preflight(j, cv, langFor(j), state.jobs, state.library, review);
  const history = state.packHistory?.filter((p) => p.jobId === j.id) || [];
  async function attach(e) {
    const selected = [...e.target.files];
    e.target.value = "";
    lock(true);
    try {
      const add = await Promise.all(selected.map(readOriginal));
      change({ files: [...f.files, ...add] });
    } catch (e) {
      notify(e.message, true);
    } finally {
      lock(false);
    }
  }
  async function archive() {
    if (
      !window.confirm(
        "确认清单内的文件和回答就是此次实际提交的内容？将保留只读副本，不改变投递状态。",
      )
    )
      return;
    try {
      await mutate((s) => archivePack(s, j, f, files, observed));
      notify("已保存投递材料快照");
    } catch (e) {
      notify(e.message, true);
    }
  }
  return (
    <div className="assistContent">
      <small>
        {kitChannel(j)} ·
        以下为建议清单，按原公告逐项核对，无需提供的也可勾选。选填题可留空。只在本机整理。
      </small>
      <progress max={total} value={done} />
      <div className="kitChecks">
        {steps.map((x) => (
          <label key={x}>
            <input
              type="checkbox"
              checked={f.checks.includes(x)}
              onChange={() => change({ checks: toggle(f.checks, x) })}
            />
            {x}
          </label>
        ))}
      </div>
      <details>
        <summary>补充平台要求</summary>
        <textarea
          aria-label="额外申请清单"
          placeholder="每行一项"
          value={f.custom}
          onChange={(e) => change({ custom: e.target.value })}
        />
      </details>
      <details open={!!f.rows.length || !!f.raw}>
        <summary>
          网申草稿 · {f.rows.filter((r) => r.body.trim()).length}/
          {f.rows.length} 已填写
        </summary>
        <div className="assistContent">
          <FormFields {...props} {...saved} />
        </div>
      </details>
      <div className="assistRow">
        <select
          aria-label="申请包简历"
          disabled={!!frozen}
          value={frozen ? "" : f.resumeId}
          onChange={(e) => change({ resumeId: e.target.value })}
        >
          <option value="">
            {frozen ? "已确认快照" : "关联版本"} ·{" "}
            {frozen?.name || (!f.resumeId && cv?.name) || "请选择"}
          </option>
          <option value="none">本次不含简历文件</option>
          {state.resumes
            .filter((r) => !r.is_template && (!r.job_id || r.job_id === j.id))
            .map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
        </select>
        <select
          aria-label="本次表达重点"
          value={f.strategy}
          onChange={(e) => change({ strategy: e.target.value })}
        >
          <option value="">进取型 · 标记表达重点</option>
          {strategies.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </div>
      {!!versions.length && (
        <details>
          <summary>选入申请稿 · {f.documentIds.length} 份</summary>
          {versions.map((d) => (
            <div key={d.at}>
              <label>
                <input
                  type="checkbox"
                  checked={f.documentIds.includes(d.at)}
                  onChange={() =>
                    change({ documentIds: toggle(f.documentIds, d.at) })
                  }
                />
                {d.format} · {d.language} · {d.at.slice(0, 10)}
              </label>
              <pre>{d.body}</pre>
            </div>
          ))}
        </details>
      )}
      <label>
        增加 Word 或 PDF 附件
        <input
          type="file"
          disabled={reading}
          multiple
          accept=".doc,.docx,.pdf"
          onChange={attach}
        />
      </label>
      {f.files.map((file, i) => (
        <button
          key={i}
          type="button"
          disabled={reading}
          onClick={() => change({ files: f.files.filter((_, k) => k !== i) })}
        >
          移出本包 · {file.name}
        </button>
      ))}
      {!sent&&<PackReview {...props} disabled={reading||status==="保存中…"||status.startsWith("未保存")}/>}
      <strong>导出内容 · {files.length} 份</strong>
      {files.map((x) => (
        <details key={x.name}>
          <summary>{x.name}</summary>
          {x.original ? x.original.name : <pre>{x.body}</pre>}
        </details>
      ))}
      {cv?.original && (
        <small>原附件与编辑正文分开导出。请核对实际上传版本。</small>
      )}
      {!!notes.length && (
        <details>
          <summary>提交前提示 · {notes.length}</summary>
          {notes.map((n) => (
            <div key={n}>{n}</div>
          ))}
        </details>
      )}
      {issues.map((x) => (
        <small key={x}>{x}</small>
      ))}
      <div className="assistRow">
        <button
          type="button"
          disabled={!!issues.length || reading}
          onClick={() => exportPack({ ...j, files }, notify)}
        >
          下载申请包 ZIP
        </button>
        {sent && (
          <button
            type="button"
            disabled={
              !!issues.length ||
              reading ||
              done !== total ||
              !f.updated ||
              status === "保存中…" ||
              status.startsWith("未保存")
            }
            onClick={archive}
          >
            确认实际提交并留档
          </button>
        )}
      </div>
      <small>
        {sent
          ? "清单核对完毕后可保存实际提交版本。"
          : "投递后在平台或岗位中记录结果，再回来确认实际版本。"}
        下载不会发起投递。
      </small>
      {history.map((p) => (
        <button key={p.id} type="button" onClick={() => exportPack(p, notify)}>
          下载历史快照 · {new Date(p.at).toLocaleString()} · {p.files.length} 份
        </button>
      ))}
    </div>
  );
}
export default function ApplicationKit(props) {
  const j = props.job;
  const f =
    props.state.applicationForms?.find((x) => x.jobId === j.id) || formFor(j);
  const { done, total } = kitProgress(j, f);
  const [open, set] = useState(false),
    [seen, mount] = useState(false);
  const ref = useRef();
  useEffect(() => {
    function reveal() {
      if (
        window.location.hash !==
        "#journey/" + encodeURIComponent(j.id) + "/pack"
      )
        return;
      mount(true);
      set(true);
      requestAnimationFrame(() =>
        ref.current?.scrollIntoView({ block: "start" }),
      );
    }
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, [j.id]);
  return (
    <details
      ref={ref}
      className="ofAssist kit"
      open={open}
      onToggle={(e) => {
        set(e.currentTarget.open);
        if (e.currentTarget.open) mount(true);
      }}
    >
      <summary>
        {f.updated ? "继续申请包" : "准备申请包"} · {done}/{total}
      </summary>
      {seen && <Editor {...props} />}
    </details>
  );
}
