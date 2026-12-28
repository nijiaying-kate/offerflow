import { resumeTemplates } from "./resumeTemplates";
import ResumeSkills from "./ResumeSkills.jsx";
import ResumeUpload from "./ResumeUpload";
import { downloadOriginal } from "./resumeImport";
import { Upload } from "lucide-react";
import { useState, useRef, useLayoutEffect, useEffect, useMemo } from "react";
import {
  Plus,
  Copy,
  Files,
  FileText,
  History,
  Trash2,
  Printer,
  Download,
  Check,
  Link2,
} from "lucide-react";
import { newResume, upsert } from "./model";
import { paragraphs, word, sections } from "./resumeFormat";
import "./resumeStudio.css";
function Paper({ rows }) {
  const source = useRef(),
    holder = useRef();
  useLayoutEffect(() => {
    const container = holder.current;
    const sheet = () => {
      const p = document.createElement("article");
      p.className = "rs-paper " + rows[0].template;
      container.append(p);
      return p;
    };
    container.style.zoom = 1;
    container.replaceChildren();
    let page = sheet();
    const els = [...source.current.children];
    for (const [i, el] of els.entries()) {
      let line = el.cloneNode(true);
      const extra = ["heading", "role", "topic"].includes(rows[i].kind)
        ? Math.min(40, els[i + 1]?.offsetHeight || 0)
        : 0;
      page.append(line);
      if (
        page.children.length > 1 &&
        line.offsetTop + line.offsetHeight + extra > page.clientHeight - 50
      ) {
        page = sheet();
        page.append(line);
      }
      while (line.offsetTop + line.offsetHeight > page.clientHeight - 50) {
        const chars = Array.from(line.textContent);
        if (chars.length < 2) break;
        let lo = 1,
          hi = chars.length;
        while (hi - lo > 1) {
          const mid = (hi + lo) >> 1;
          line.textContent = chars.slice(0, mid).join("");
          if (line.offsetTop + line.offsetHeight > page.clientHeight - 50)
            hi = mid;
          else lo = mid;
        }
        line.textContent = chars.slice(0, lo).join("");
        page = sheet();
        line = el.cloneNode(false);
        line.textContent = chars.slice(lo).join("");
        page.append(line);
      }
    }
    const adjust = () =>
      (container.style.zoom = Math.min(
        1,
        (container.parentElement.clientWidth - 24) / 794,
      ));
    adjust();
    const ro = new ResizeObserver(adjust);
    ro.observe(container.parentElement);
    return () => ro.disconnect();
  }, [rows]);
  return (
    <div className="rs-preview">
      <div
        className={"rs-paper rs-measure " + rows[0].template}
        aria-hidden
        ref={source}
      >
        {rows.map(({ kind, parts }, i) => (
          <p key={i} className={"rs-" + kind}>
            {parts.map((part, j) => (
              <span key={j}>{part || (parts.length === 1 ? " " : "")}</span>
            ))}
          </p>
        ))}
      </div>
      <div className="rs-pages" ref={holder} />
    </div>
  );
}
function JobLink({ jobs, record, change }) {
  const [q, search] = useState(""),
    linked = jobs.find((j) => j.id === record.job_id);
  return (
    <details className="rs-link">
      <summary>
        <Link2 size={14} />
        {linked ? linked.company + " · " + linked.role : "关联岗位"}
      </summary>
      <input
        type="search"
        value={q}
        placeholder="搜索公司或岗位"
        onChange={(e) => search(e.target.value)}
      />
      {linked && (
        <button
          onClick={() =>
            change({
              job_id: "",
              job_description: "",
              target_company: "",
              target_role: "",
              job_link: "",
            })
          }
        >
          取消关联
        </button>
      )}
      {jobs
        .filter((j) =>
          (j.company + " " + j.role).toLowerCase().includes(q.toLowerCase()),
        )
        .slice(0, 8)
        .map((j) => (
          <button
            key={j.id}
            onClick={(e) => {
              e.currentTarget.closest("details").open = false;
              change({
                job_id: j.id,
                job_description: j.linkedin_jd || j.r_agent?.description || j.notes || "",
                target_company: j.company,
                target_role: j.role,
                job_link: j.job_link || "",
                tailored: true,
              });
            }}
          >
            {j.company} · {j.role}
          </button>
        ))}
    </details>
  );
}
function Document({ item, state, mutate, notify, create, deleteItem }) {
  const [r, set] = useState(item),
    [previewOnly, setPreviewOnly] = useState(false),
    [status, say] = useState("已保存");
  const pending = useRef({}),
    timer = useRef(),
    version = useRef(0),
    latest = useRef(item);
  const frozen = !!r.captured_at;
  const rows = useMemo(() => paragraphs(r.resume_draft), [r.resume_draft]);
  async function flush() {
    clearTimeout(timer.current);
    const patch = pending.current;
    if (!Object.keys(patch).length) return;
    pending.current = {};
    const id = version.current;
    try {
      await mutate((s) => {
        const current = s.resumes.find((x) => x.id === item.id);
        if (!current) throw Error("记录已删除");
        return upsert(s, "resumes", {
          ...current,
          ...patch,
          name: patch.name?.trim() || current.name,
        });
      });
      if (id === version.current) say("已保存");
    } catch (e) {
      pending.current = { ...patch, ...pending.current };
      say("保存失败，点击重试");
      notify(e.message, true);
    }
  }
  useEffect(() => {
    const leave = () => flush();
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      flush();
    };
  }, []);
  function change(patch) {
    if (frozen) return;
    const next = { ...latest.current, ...patch };
    latest.current = next;
    set(next);
    Object.assign(pending.current, patch);
    version.current++;
    say("保存中…");
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 500);
  }
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      notify("已复制");
    } catch {
      notify("请选中文字后复制", true);
    }
  }
  function print() {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const title = document.title;
        document.title = r.name;
        try {
          window.print();
        } finally {
          document.title = title;
        }
      }),
    );
  }
  return (
    <div className="rs-doc">
      <div className="rs-name">
        <input
          aria-label="简历名称"
          readOnly={frozen}
          value={r.name}
          onChange={(e) => change({ name: e.target.value })}
          onBlur={() => {
            if (!r.name.trim()) change({ name: item.name });
            flush();
          }}
        />
        <button onClick={flush}>
          <Check size={14} />
          {frozen ? "只读快照" : status}
        </button>
        <button
          aria-label="删除简历"
          onClick={() => deleteItem("resumes", r, "resume")}
        >
          <Trash2 size={15} />
        </button>
      </div>
      <div className="rs-tools">
        {r.original && (
          <button
            title={r.original.name}
            onClick={() => downloadOriginal(r.original)}
          >
            <Download size={14} />
            下载原件 · {r.original.ext.toUpperCase()}
          </button>
        )}
        <button
          aria-pressed={!previewOnly}
          onClick={() => setPreviewOnly(false)}
        >
          {frozen ? "正文" : "编辑"}
        </button>
        <button aria-pressed={previewOnly} onClick={() => setPreviewOnly(true)}>
          A4 预览
        </button>
        <button onClick={() => copy(r.resume_draft)}>
          <Copy size={14} />
          复制全文
        </button>
        <select
          aria-label="分段复制"
          value=""
          onChange={(e) =>
            copy(sections(rows)[+e.target.value].lines.join("\n"))
          }
        >
          <option disabled value="">
            分段复制
          </option>
          {sections(rows).map((p, i) => (
            <option key={i} value={i}>
              {p.name}
            </option>
          ))}
        </select>
        <button
          onClick={() =>
            word(r.name, rows).catch((e) => notify(e.message, true))
          }
        >
          <Download size={14} />
          Word
        </button>
        <button title="在打印窗口中选择另存为 PDF" onClick={print}>
          <Printer size={14} />
          PDF
        </button>
      </div>
      <div className="rs-meta">
        {!frozen && (
          <JobLink jobs={state.jobs} record={r} change={change} />
        )}
        {frozen && (
          <small>
            {new Date(r.captured_at).toLocaleString()}　{r.target_company}{" "}
            {r.target_role}
          </small>
        )}
        <button
          onClick={() =>
            create({
              ...newResume(),
              name: r.name + " · 副本",
              resume_draft: r.resume_draft,
              tailored: true,
            })
          }
        >
          <Files size={14} />
          创建岗位版
        </button>
        {!frozen && (
          <button
            disabled={!r.resume_draft.trim()}
            onClick={() =>
              create({
                ...newResume(),
                name: r.name + " · " + new Date().toLocaleDateString(),
                resume_draft: r.resume_draft,
                job_id: r.job_id,
                target_company: r.target_company,
                target_role: r.target_role,
                job_link: r.job_link,
                captured_at: new Date().toISOString(),
                is_final_version: true,
              })
            }
          >
            <History size={14} />
            保存投递快照
          </button>
        )}
      </div>
      <ResumeSkills key={r.job_id} r={r} jobs={state.jobs} copy={copy} create={create} />
      <div className={previewOnly ? "rs-content" : "rs-split"}>
        {!previewOnly && (
          <textarea
            aria-label="简历正文"
            className="rs-editor"
            readOnly={frozen}
            spellCheck={false}
            placeholder="输入或粘贴简历正文，每个小节标题单独一行。"
            value={r.resume_draft}
            onChange={(e) => change({ resume_draft: e.target.value })}
            onBlur={flush}
          />
        )}
        <Paper rows={rows} />
      </div>
      {r.revision_notes && (
        <details className="rs-notes">
          <summary>核对备注 · 不参与导出</summary>
          {r.revision_notes}
        </details>
      )}
    </div>
  );
}
export default function ResumeStudio({
  state,
  mutate,
  notify,
  deleteItem,
  selected,
  select,
}) {
  const [upload, setUpload] = useState(false);
  const list = state.resumes;
  const current = list.find((r) => r.id === selected) || list[0];
  async function create(r) {
    try {
      const base = r.name;
      let n = 2;
      while (list.some((other) => other.name === r.name))
        r.name = base + " (" + n++ + ")";
      await mutate((s) => upsert(s, "resumes", r));
      select(r.id);
      return true;
    } catch (e) {
      notify(e.message, true);
    }
  }
  const group = (r) => (r.captured_at ? 2 : r.job_id || r.tailored ? 1 : 0);
  return (
    <div className="rs">
      {upload && (
        <ResumeUpload create={create} close={() => setUpload(false)} />
      )}
      <div className="rs-header">
        <h1>简历工作室</h1>
        <button className="rs-import" onClick={() => setUpload(true)}>
          <Upload size={16} />
          上传简历
        </button>
        <button
          onClick={() =>
            create({ ...newResume(), name: "新简历 " + (list.length + 1) })
          }
        >
          <Plus size={16} />
          新建简历
        </button>
      </div>
      <div className="rs-grid">
        <nav aria-label="简历目录">
          <section>
            <h3>从模板新建</h3>
            {Object.entries(resumeTemplates).map(([name, resume_draft]) => (
              <button
                key={name}
                onClick={() => create({ ...newResume(), name, resume_draft })}
              >
                <Plus size={15} />
                {name}
              </button>
            ))}
          </section>
          {["基础简历", "岗位定制", "投递快照"].map((label, i) => {
            const items = list.filter((r) => group(r) === i);
            if (i === 2) items.reverse();
            return (
              <section key={label}>
                <h3>
                  {label} <span>{items.length}</span>
                </h3>
                {items.map((r) => (
                  <button
                    aria-current={current?.id === r.id ? "page" : undefined}
                    key={r.id}
                    onClick={() => select(r.id)}
                  >
                    {i === 2 ? <History size={15} /> : <FileText size={15} />}
                    <span>
                      {r.name}
                      {r.original && (
                        <small>
                          {r.original.ext.toUpperCase()} · 已保留原件
                        </small>
                      )}
                      {i === 2 && (
                        <small>
                          {new Date(r.captured_at).toLocaleTimeString()}
                        </small>
                      )}
                    </span>
                  </button>
                ))}
              </section>
            );
          })}
          {list.some((r) => r.pdf_snapshot) && (
            <details>
              <summary>历史原件</summary>
              {list
                .filter((r) => r.pdf_snapshot)
                .map((r) => (
                  <a
                    key={r.id}
                    download={r.name + "-original.pdf"}
                    href={"data:application/pdf;base64," + r.pdf_snapshot}
                  >
                    {r.name} ↓
                  </a>
                ))}
            </details>
          )}
        </nav>
        {current ? (
          <Document
            key={current.id}
            item={current}
            {...{ state, mutate, notify, create, deleteItem }}
          />
        ) : (
          <p>上传 Word 或 PDF，或新建一份简历。</p>
        )}
      </div>
    </div>
  );
}
