import {Impact} from "./ImpactPanel";
import { FlightCheck } from "./DecisionTools";
import ResumeCompare from "./ResumeCompare";
import { resumeTemplates } from "./resumeTemplates";
import {needsReview} from "./facts";
import {postingOf} from "./jobPacket";
import {languageOf} from "./positioning";
import {Compare} from "./ReviewCenter";
import ParagraphStudio from "./ParagraphStudio";
import {FactPicker} from "./FactLibrary";
import ResumeSkills from "./ResumeSkills.jsx";
import ResumeUpload from "./ResumeUpload";
import QuestionDirectory from "./QuestionDirectory";
import VisualResume from "./VisualResume";
import { findLayout } from "./visualLayout";
import { downloadOriginal, downloadEditedWord } from "./resumeImport";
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
import { newResume, upsert, saveEdit } from "./model";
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
                job_description:
                  postingOf(j) || j.notes || "",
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
function OriginalPreview({ data }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const link = URL.createObjectURL(
      new Blob([bytes], { type: "application/pdf" }),
    );
    setUrl(link);
    return () => URL.revokeObjectURL(link);
  }, [data]);
  return (
    url && (
      <iframe
        className="rs-original"
        title="原件版式预览"
        src={url + "#view=FitH&navpanes=0"}
      />
    )
  );
}

function Template({ item, deleteItem }) {
  return (
    <div className="rs-doc">
      <div className="rs-name">
        <strong>{item.name}</strong>
        <button
          aria-label="删除模板"
          onClick={() => deleteItem("resumes", item, "resume")}
        >
          <Trash2 size={15} />
        </button>
      </div>
      <div className="rs-tools">
        <button onClick={() => downloadOriginal(item.original)}>
          <Download size={14} />
          下载原件 · {item.original.ext.toUpperCase()}
        </button>
        <small>只读模板 · 下载后另存副本填写</small>
      </div>
      {item.original_preview && (
        <OriginalPreview data={item.original_preview} />
      )}
    </div>
  );
}
const rolePDF = (r) =>
  r.is_role_resume &&
  r.original?.ext === "pdf" &&
  !r.is_template &&
  !r.captured_at &&
  !r.job_id &&
  !r.tailored;

function Document({ item, state,observed, mutate, notify, create, deleteItem, lock }) {
  const [r, set] = useState(item),
    [previewOnly, setPreviewOnly] = useState(false),
    [status, say] = useState("已保存");
  const pending = useRef({}),
    saved = useRef(item),
    saving = useRef(false),
    timer = useRef(),
    version = useRef(0),
    latest = useRef(item);
  const frozen = !!r.captured_at;
  const previous=state.resumes.find(x=>x.id===r.previousId);
  const isWord = r.original?.ext === "docx";
  const [showOriginal, setShowOriginal] = useState(
    !!rolePDF(item) || !!(item.resume_tab && item.original_preview),
  );
  const previewData =
    r.original_preview || (r.original?.ext === "pdf" && r.original.data);
  const [source, setSource] = useState(
    isWord && item.original_preview ? undefined : null,
  );
  useEffect(() => {
    if (!isWord || !item.original_preview) return;
    let cancelled = false;
    findLayout(item)
      .then((value) => {
        if (!cancelled) setSource(value);
      })
      .catch((e) => {
        if (!cancelled) setSource({ error: e.message });
      });
    return () => {
      cancelled = true;
    };
  }, [item.id]);
  const rows = useMemo(() => paragraphs(r.resume_draft), [r.resume_draft]);
  async function flush() {
    clearTimeout(timer.current);
    const patch = pending.current;
    if (saving.current || !Object.keys(patch).length) return;
    saving.current = true;
    pending.current = {};
    const id = version.current;
    try {
      const base = saved.current;
      if ("name" in patch) patch.name=patch.name.trim() || base.name;
      const result = await mutate(s => saveEdit(s, "resumes", base, {...base,...patch}));
      const record = result.resumes.find(x=>x.id===item.id);
      saved.current = record;
      latest.current = {...record,...pending.current};
      set(latest.current);
      if (id === version.current) say("已保存");
    } catch (e) {
      pending.current = { ...patch, ...pending.current };
      say("保存失败，点击重试");
      notify(e.message, true);
      return;
    } finally {
      saving.current=false;
    }
    if (Object.keys(pending.current).length) flush();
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
    setShowOriginal(false);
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
  const header = (<>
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
    {previous && <Impact {...{state,previous,observed}} next={item}/>}
    </>
  );
  const actions = (
    <div className="rs-meta">
      <ResumeCompare record={r} state={state}/>
      {(isWord || rolePDF(r) || r.is_template) && r.resume_draft.trim() && (
        <button onClick={()=>create({
          ...newResume(), name:r.name+" · 文字副本", resume_draft:r.resume_draft,
          fact_links:r.fact_links, job_id:r.job_id, job_description:r.job_description,
          target_company:r.target_company, target_role:r.target_role, job_link:r.job_link, tailored:true,
        })}>创建文字副本引用事实</button>
      )}
      {!frozen && <JobLink jobs={state.jobs} record={r} change={change} />}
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
            ...(isWord && {
              original: r.original,
              original_preview: r.original_preview,
              word_layout: r.word_layout,
            }),
            resume_draft: r.resume_draft,
            fact_links: r.fact_links,
            job_description: r.job_description,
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
              fact_links: r.fact_links,
              job_description: r.job_description,
              job_id: r.job_id,
              target_company: r.target_company,
              target_role: r.target_role,
              job_link: r.job_link,
              ...(isWord && {
                original: r.original,
                original_preview: r.original_preview,
                word_layout: r.word_layout,
              }),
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
  );
  const linkedJob = state.jobs.find(j => j.id === r.job_id);
  const studio = <ParagraphStudio job={linkedJob} {...{r,change,create}}/>;
  const tools = (
    <>
      {actions}
      {!frozen && !r.is_template && !isWord && !rolePDF(r) &&
        <FactPicker record={r} library={state.library} change={change} />}
      {linkedJob && <FlightCheck job={linkedJob} state={state} resume={r} />}
      <ResumeSkills key={r.job_id} r={r} jobs={state.jobs} copy={copy} create={create} />
    </>
  );
  if (source === undefined)
    return (
      <div className="rs-doc">
        {header}
        <p className="wl-wait">正在检查文档版式…</p>
      </div>
    );
  if (source?.error)
    return (
      <div className="rs-doc">
        {header}
        <div role="alert" className="wl-error">
          {source.error}
          <button onClick={() => downloadOriginal(item.original)}>
            下载原件
          </button>
        </div>
        <OriginalPreview data={item.original_preview} />
      </div>
    );
  if (source)
    return (
      <VisualResume
        record={r}
        source={source}
        {...{ header, copy, mutate, notify, lock }}
        actions={
          <>
            {studio}
            {tools}
            {r.revision_notes && (
              <details className="rs-notes">
                <summary>核对备注 · 不参与导出</summary>
                {r.revision_notes}
              </details>
            )}
          </>
        }
        updated={(patch) => {
          saved.current = { ...saved.current, ...patch };
          latest.current = { ...latest.current, ...patch };
          set(latest.current);
          say("已保存");
        }}
      />
    );
  return (
    <div className="rs-doc">
      {header}
      <div className="rs-tools">
        <button
          aria-pressed={!showOriginal && !previewOnly}
          onClick={() => {
            setShowOriginal(false);
            setPreviewOnly(false);
          }}
        >
          {frozen ? "正文" : "编辑"}
        </button>
        {previewData && (
          <button
            aria-pressed={showOriginal}
            title="上传时的 PDF，不含后续修改"
            onClick={() => setShowOriginal(true)}
          >
            原件预览
          </button>
        )}
        <button
          aria-pressed={!showOriginal && previewOnly}
          onClick={() => {
            setShowOriginal(false);
            setPreviewOnly(true);
          }}
        >
          {isWord ? "文字预览" : "A4 预览"}
        </button>
        {isWord && (
          <button
            className="rs-export-layout"
            onClick={() =>
              downloadEditedWord(r.original, r.resume_draft).catch((e) =>
                notify(e.message, true),
              )
            }
          >
            <Download size={14} />
            保留版式导出 Word
          </button>
        )}
        <button onClick={() => copy(r.resume_draft)}>
          <Copy size={14} />
          复制全文
        </button>
        <button
          onClick={() =>
            word(r.name, rows).catch((e) => notify(e.message, true))
          }
        >
          <Download size={14} />
          {isWord ? "重排 Word" : "Word"}
        </button>
        <button title="在打印窗口中选择另存为 PDF" onClick={print}>
          <Printer size={14} />
          {isWord || rolePDF(r) ? "重排 PDF" : "PDF"}
        </button>
      </div>
      {studio}
      <Compare resumes={state.resumes} current={r}/>
      <details className="rs-notes rs-more">
        <summary>版本、核对与更多工具{needsReview(r, state.library) && " · 事实待复核"}</summary>
        <div className="rs-tools">
        {r.original && (
          <button
            className={rolePDF(r) ? "rs-export-layout" : undefined}
            title={r.original.name}
            onClick={() => downloadOriginal(r.original)}
          >
            <Download size={14} />
            下载原件 · {r.original.ext.toUpperCase()}
          </button>
        )}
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
        </div>
        {tools}
      </details>
      {showOriginal ? (
        <>
          <div className="rs-layout-note">
            {rolePDF(r)
              ? "直接投递可下载 PDF 原件。编辑正文不会改变原件，单独定制请创建岗位版。"
              : "此处显示上传时的 PDF。查看当前文字请切回编辑。"}
          </div>
          <OriginalPreview data={previewData} />
        </>
      ) : (
        <>
          {isWord && (
            <div className="rs-layout-note">
              保留版式导出时请保留原换行。调整表格或增删段落，请在 Word
              中编辑原件副本。
            </div>
          )}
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
        </>
      )}
      {r.revision_notes && (
        <details className="rs-notes">
          <summary>核对备注 · 不参与导出</summary>
          {r.revision_notes}
        </details>
      )}
    </div>
  );
}
const PlainDirectory = ({ children }) => children;
const tabHash = (name) =>
  name ? "#resumes/" + encodeURIComponent(name) : "#resumes";

export default function ResumeStudio({
  observed,
  state,
  mutate,
  notify,
  deleteItem,
  selected,
  select,
}) {
  const [upload, setUpload] = useState(false);
  const [locked, lock] = useState(false);
  const list = state.resumes;
  const [languageChoice,filter]=useState("");
  const versionLanguages=useMemo(()=>new Map(list.map(r=>[r.id,r.draftLanguage||languageOf(r.resume_draft.slice(0,1600))])),[list]);
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const sync = () => setHash(window.location.hash);
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, []);
  const counts = new Map();
  for (const { resume_tab: name } of list) {
    if (name) counts.set(name, (counts.get(name) || 0) + 1);
  }
  const tabs = [...counts.keys()];
  const activeTab = tabs.find((name) => tabHash(name) === hash) || "";
  useEffect(()=>filter(""),[activeTab]);
  const visible = useMemo(
    () => activeTab ? list.filter((r) => r.resume_tab === activeTab) : list,
    [activeTab, list],
  );
  const languageOptions = [...new Set(visible.map(r=>versionLanguages.get(r.id)))];
  const filterLanguage = languageOptions.length>1 && languageOptions.includes(languageChoice) ? languageChoice : "";
  const interviews = !!activeTab && (
    /面试稿|面接|想定問答|interview/i.test(activeTab) ||
    visible.some((r) => /想定問答|面试稿/.test(r.name))
  );
  const current =
    visible.find((r) => r.id === selected) ||
    visible.find(rolePDF) ||
    visible.find((r) => !r.is_template) ||
    visible[0];
  async function create(r) {
    try {
      const base = r.name;
      let n = 2;
      while (list.some((other) => other.name === r.name))
        r.name = base + " (" + n++ + ")";
      await mutate((s) => upsert(s, "resumes", r));
      if ((r.resume_tab || "") !== activeTab)
        window.location.hash = tabHash(r.resume_tab);
      filter("");
      select(r.id);
      return true;
    } catch (e) {
      notify(e.message, true);
    }
  }
  const [refreshIndex, remount] = useState(0);
  async function refreshRole(previous, record) {
    try {
      await mutate((s) => {
        const current = s.resumes.find((r) => r.id === previous.id);
        if (
          !current ||
          !rolePDF(current) ||
          current.is_final_version ||
          current.updated_at !== previous.updated_at ||
          current.original.data !== previous.original.data ||
          current.resume_draft !== previous.resume_draft ||
          current.original.name !== record.original?.name ||
          record.original.ext !== "pdf" ||
          !record.resume_draft?.trim()
        )
          throw Error("简历已变化或 PDF 未能读取，请核对后重试。");
        return upsert(s, "resumes", {
          ...current,
          original: record.original,
          resume_draft: record.resume_draft,
        });
      });
      remount((x) => x + 1);
      if (activeTab) window.location.hash = tabHash("");
      select(previous.id);
      notify("岗位方向简历的 PDF 和正文已更新");
      return true;
    } catch (e) {
      notify(e.message, true);
      return false;
    }
  }
  const group = (r) => {
    if (r.is_template) return 3;
    if (r.captured_at) return 2;
    if (r.resume_tab) return r.resume_tab;
    if (r.job_id || r.tailored) return 1;
    return rolePDF(r) ? 4 : 0;
  };
  const groups = activeTab
    ? [[activeTab, activeTab]]
    : [
        ["岗位方向简历", 4],
        ["基础简历", 0],
        ...tabs.map((name) => [name, name]),
        ["我的原模板", 3],
        ["岗位定制", 1],
        ["投递快照", 2],
      ];
  const Directory = interviews ? QuestionDirectory : PlainDirectory;
  return (
    <div className="rs">
      {upload && (
        <ResumeUpload {...{state,observed}}
          create={create}
          tabs={tabs}
          activeTab={activeTab}
          close={() => setUpload(false)}
          directions={list.filter((r) => rolePDF(r) && !r.is_final_version)}
          refreshRole={refreshRole}
        />
      )}
      <div className="rs-header" inert={locked}>
        <h1>简历工作室</h1>
        <button className="rs-import" onClick={() => setUpload(true)}>
          <Upload size={16} />
          上传简历
        </button>
        <button
          onClick={() =>
            create({
              ...newResume(),
              name: "新简历 " + (list.length + 1),
              ...(activeTab && { resume_tab: activeTab }),
            })
          }
        >
          <Plus size={16} />
          新建简历
        </button>
      </div>
      {tabs.length > 0 && (
        <div
          className="rs-tabs"
          role="group"
          aria-label="简历分页"
          inert={locked}
        >
          {["", ...tabs].map((name) => (
            <a
              key={name}
              href={tabHash(name)}
              aria-current={name === activeTab ? "page" : undefined}
            >
              {name || "全部简历"}
              <span>{counts.get(name) ?? list.length}</span>
            </a>
          ))}
        </div>
      )}
      <Directory
        key={interviews ? activeTab : undefined}
        items={visible}
        select={select}
        notify={notify}
        locked={locked}
      >
      <div className="rs-grid">
        <nav aria-label="简历目录" inert={locked}>
          {languageOptions.length>1&&<select aria-label="按语言查找简历" value={filterLanguage} onChange={e=>filter(e.target.value)}>
            <option value="">全部语言</option>
            {languageOptions.map(l=><option value={l} key={l}>{l==="跟随岗位"?"语言未标记":l}</option>)}
          </select>}
          {groups.map(([label, i]) => {
            const items = visible.filter((r) => group(r) === i&&(!filterLanguage||versionLanguages.get(r.id)===filterLanguage));
            if(filterLanguage&&!items.length)return null;
            if ((i === 3 || i === 4) && !items.length) return null;
            if (i === 2) items.reverse();
            return (
              <section key={typeof i + ":" + i}>
                <h3>
                  {label} <span>{items.length}</span>
                </h3>
                {items.map((r) => (
                  <div
                    key={r.id}
                    className={
                      (i === 4 || r.resume_tab) && r.original
                        ? "rs-direction"
                        : undefined
                    }
                  >
                    <button
                      aria-current={current?.id === r.id ? "page" : undefined}
                      onClick={() => select(r.id)}
                    >
                      {i === 2 ? <History size={15} /> : <FileText size={15} />}
                      <span>
                        {r.name}
                        {r.draftLanguage && !r.name.includes(r.draftLanguage) && <small>{r.draftLanguage}</small>}
                        {needsReview(r,state.library) && <small>事实待复核</small>}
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
                    {(i === 4 || r.resume_tab) && r.original && (
                      <button
                        className="rs-download"
                        title={"下载 " + r.name + " 原件"}
                        aria-label={"下载 " + r.name + " 原件"}
                        onClick={() => downloadOriginal(r.original)}
                      >
                        <Download size={16} />
                      </button>
                    )}
                  </div>
                ))}
              </section>
            );
          })}
          {!activeTab && (
            <section>
              <h3>从示例新建</h3>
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
          )}
          {!activeTab && list.some((r) => r.pdf_snapshot) && (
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
        {current?.is_template && current.original ? (
          <Template key={current.id} item={current} deleteItem={deleteItem} />
        ) : current ? (
          <Document
            key={current.id + ":" + refreshIndex}
            item={current} observed={observed}
            {...{ state, mutate, notify, create, deleteItem, lock }}
          />
        ) : (
          <p>上传 Word 或 PDF，或新建一份简历。</p>
        )}
      </div>
      </Directory>
    </div>
  );
}
