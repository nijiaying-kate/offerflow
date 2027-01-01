import { useState, useEffect, useDeferredValue, useMemo } from "react";
import { Search } from "lucide-react";
import { Modal } from "./components";
import { isFact, titleOf, languages } from "./facts";
import { MailEditor } from "./Mailbox";
const normalize = (s) => s.normalize("NFKC").toLowerCase();
function search(state, query, kind, limit) {
  const words = normalize(query.trim()).split(/\s+/);
  const hits = [];
  if (!words[0]) return hits;
  const sources = [
    [
      "岗位",
      state.jobs,
      (j) => [
        j.company + " · " + j.role,
        j.source,
        j.location,
        j.job_link,
        j.notes,
        j.role_category,
        j.next_action,
        j.journey?.jd,
        j.linkedin_jd,
        j.r_agent?.description,
      ],
    ],
    [
      "简历",
      state.resumes,
      (r) => [
        r.name,
        r.target_company,
        r.target_role,
        r.resume_draft,
        r.revision_notes,
      ],
    ],
    ["邮件", state.mail, (m) => [m.subject, m.from, m.body]],
    [
      "素材",
      state.materials,
      (m) => [
        m.title,
        m.body,
        m.tags,
        m.quantified_results,
        m.resume_phrasing,
        m.interview_phrasing,
      ],
    ],
    [
      "事实",
      state.library,
      (r) =>
        isFact(r)
          ? [titleOf(r) + " · " + languages[r.lang], r.value, r.source]
          : [],
    ],
    [
      "面试",
      state.interviewNotes,
      (n) => [
        n.role || n.round || "面试记录",
        n.round,
        n.questions,
        n.feedback,
        n.improve,
        n.intro,
        n.example,
      ],
    ],
  ];
  for (const [group, list, fields] of sources) {
    if (kind && group !== kind) continue;
    for (const row of list || []) {
      const parts = fields(row);
      if (!parts.length) continue;
      const raw = parts.filter(Boolean).join(" · ");
      const text = normalize(raw);
      if (!words.every((w) => text.includes(w))) continue;
      const pos = Math.max(0, text.indexOf(words[0]) - 25);
      hits.push({
        group,
        row,
        title: parts[0],
        excerpt: raw.slice(pos, pos + 110),
      });
      if (hits.length > limit) return hits;
    }
  }
  return hits;
}
function Results({ state, visit, close }) {
  const [text, type] = useState(""),
    [kind, choose] = useState(""),
    [limit, more] = useState(15);
  const q = useDeferredValue(text);
  const hits = useMemo(
    () => search(state, q, kind, limit),
    [state, q, kind, limit],
  );
  return (
    <Modal title="全局搜索" onClose={close} wide>
      <div className="p2 findPanel">
        <div className="p2row">
          <input
            type="search"
            autoFocus
            aria-label="全局关键词"
            value={text}
            onChange={(e) => {
              type(e.target.value);
              more(15);
            }}
            placeholder="搜索公司、岗位、简历、邮件或素材"
          />
          <select
            aria-label="搜索范围"
            value={kind}
            onChange={(e) => {
              choose(e.target.value);
              more(15);
            }}
          >
            <option value="">全部类型</option>
            {["岗位", "简历", "邮件", "素材", "事实", "面试"].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        {!text.trim() ? (
          <p>仅检索本机保存的正文。用空格组合多个关键词。</p>
        ) : q !== text ? (
          <p>搜索中…</p>
        ) : !hits.length ? (
          <p>未找到匹配记录</p>
        ) : (
          <div className="p2list">
            {hits.slice(0, limit).map(({ group, row, title, excerpt }, i) => (
              <button key={i} onClick={() => visit(group, row)}>
                <strong>
                  {group} · {title}
                </strong>
                {row.is_archived && "（已归档）"}
                {row.captured_at && "（快照）"}
                <small>{excerpt}</small>
              </button>
            ))}
            {hits.length > limit && (
              <button onClick={() => more(limit + 20)}>更多结果</button>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
export default function GlobalSearch(props) {
  const { state, setResumeId, navigate, openJob } = props;
  const [open, show] = useState(false),
    [mail, edit] = useState(null);
  useEffect(() => {
    function key(e) {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        show(true);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  function visit(group, row) {
    show(false);
    const id = encodeURIComponent(row.id || "");
    if (group === "岗位") openJob(row);
    if (group === "简历") {
      setResumeId(row.id);
      navigate("resumes");
      window.dispatchEvent(new Event("hashchange"));
    }
    if (group === "邮件") edit(row);
    if (group === "面试")
      navigate("interview/" + encodeURIComponent(row.jobId) + "/" + id);
    if (group === "素材" || group === "事实") {
      navigate(group === "素材" ? "materials" : "materials/facts");
      if (group === "事实") window.dispatchEvent(new Event("findFact"));
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const el = document.getElementById(
            group === "素材" ? "material-" + row.id : "fact-" + row.key,
          );
          el?.scrollIntoView({ block: "center" });
          el?.focus({ preventScroll: true });
        }),
      );
    }
  }
  return (
    <>
      <button
        type="button"
        className="findTrigger"
        onClick={() => show(true)}
        aria-label="全局搜索"
        title="全局搜索 ⌘ / Ctrl + K"
      >
        <Search size={16} />
        <span>全局搜索</span><kbd>⌘ K</kbd>
      </button>
      {open && (
        <Results state={state} visit={visit} close={() => show(false)} />
      )}
      {mail && (
        <MailEditor {...props} initial={mail} onClose={() => edit(null)} />
      )}
    </>
  );
}
