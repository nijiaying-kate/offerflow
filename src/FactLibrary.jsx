import { useState, useEffect } from "react";
import {
  categories,
  category,
  languages,
  same,
  titleOf,
  isFact,
  usages,
  attachFact,
  refreshFact,
  factStatus,
} from "./facts";
import { saveLibrary } from "./personalLibrary";
import "./facts.css";

function digits(value) {
  return (value.normalize("NFKC").match(/\d+(?:\.\d+)?%?/g) || [])
    .sort()
    .join(",");
}
function Editor({ original, related, lang, items, onSave, cancel }) {
  const [kind, setKind] = useState(related ? category(related) : "projects");
  const [title, setTitle] = useState(related ? titleOf(related) : "");
  const [value, setValue] = useState(original?.value || "");
  const [source, setSource] = useState(
    original?.source || related?.source || "",
  );
  const [verified, verify] = useState(original?.verified || false);
  const [busy, lock] = useState(false);
  function importItem(id) {
    const item = items.find((m) => m.id === id);
    if (!item) return;
    setTitle(item.title);
    setSource("素材 · " + item.title);
    setValue(
      [item.resume_phrasing || item.body, item.quantified_results]
        .filter(Boolean)
        .join("\n"),
    );
    verify(false);
  }
  return (
    <div className="factPanel">
      <b>
        {original ? "编辑事实" : "新增事实"} · {languages[lang]}
      </b>
      {!related && items.length > 0 && (
        <label>
          从个人素材带入
          <select
            aria-label="带入素材"
            value=""
            onChange={(e) => importItem(e.target.value)}
          >
            <option value="">选择素材</option>
            {items.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        事实类别
        <select
          disabled={!!related}
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          {categories.map(([k, t]) => (
            <option value={k} key={k}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <label>
        事实标题
        <input
          value={title}
          disabled={!!related}
          placeholder="例如 推荐系统延迟优化"
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      {related && lang !== related.lang && (
        <p>
          {languages[related.lang]} · {related.value}
        </p>
      )}
      <label>
        事实表述
        <textarea
          rows={4}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            verify(false);
          }}
        />
      </label>
      <label>
        事实来源
        <input
          value={source}
          placeholder="例如 项目验收报告第 3 页"
          onChange={(e) => {
            setSource(e.target.value);
            verify(false);
          }}
        />
      </label>
      <label>
        <input
          type="checkbox"
          checked={verified}
          onChange={(e) => verify(e.target.checked)}
        />
        我已核实表述及数字
      </label>
      <div className="factActions">
        <button
          disabled={busy || !value.trim() || !source.trim() || !title.trim()}
          onClick={async () => {
            lock(true);
            await onSave({
              key: related?.key || "fact:" + kind + ":" + crypto.randomUUID(),
              lang,
              title: title.trim(),
              source: source.trim(),
              value: value.trim(),
              verified,
            });
            lock(false);
          }}
        >
          保存事实
        </button>
        <button disabled={busy} onClick={cancel}>
          取消
        </button>
      </div>
    </div>
  );
}
export default function FactLibrary({
  library = [],
  resumes,
  deskResumes,
  items,
  mutate,
  notify,
  openResume,
}) {
  const [edit, setEdit] = useState(null);
  const [filter, setFilter] = useState("");
  useEffect(()=>{
    const clear=()=>setFilter("");
    window.addEventListener("findFact",clear);
    return ()=>window.removeEventListener("findFact",clear);
  },[]);
  const groups = new Map();
  for (const f of library.filter(isFact)) {
    if (!groups.has(f.key)) groups.set(f.key, []);
    groups.get(f.key).push(f);
  }
  const start = (lang, rows = []) =>
    setEdit({
      lang,
      related: rows[0],
      original: rows.find((f) => f.lang === lang),
      before: library,
    });
  async function save(row) {
    try {
      await mutate((s) => saveLibrary(s, [row], edit.before));
      setEdit(null);
      notify("事实已保存，简历正文保持原样");
    } catch (e) {
      notify(e.message, true);
    }
  }
  return (
    <section className="factHome">
      <h2>个人事实库</h2>
      <p>
        教育、实习、研究与项目成果可分别维护中英日表述。已核实的内容可在简历编辑器中引用。
      </p>
      <div className="factActions">
        <select
          aria-label="筛选事实类别"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="">全部类别</option>
          {categories.map(([key, title]) => (
            <option key={key} value={key}>
              {title}
            </option>
          ))}
        </select>
        {Object.entries(languages).map(([k, t]) => (
          <button
            key={k}
            disabled={!!edit}
            onClick={() => {
              setFilter("");
              start(k);
            }}
          >
            新增{t}事实
          </button>
        ))}
      </div>
      {edit && (
        <Editor
          {...edit}
          items={items}
          onSave={save}
          cancel={() => setEdit(null)}
        />
      )}
      {[...groups]
        .filter(([, rows]) => !filter || category(rows[0]) === filter)
        .map(([key, rows]) => (
          <article tabIndex={-1} id={"fact-"+key} className="factPanel" key={key}>
            <strong>{titleOf(rows[0])}</strong> ·{" "}
            {categories.find(([k]) => k === category(rows[0]))?.[1]}
            {new Set(rows.map((r) => digits(r.value))).size > 1 && (
              <p role="status">各语言版本的数字不同，请核对单位和统计口径。</p>
            )}
            {Object.entries(languages).map(([k, t]) => {
              const row = rows.find((r) => r.lang === k);
              return (
                <div key={k} className="factVersion">
                  <button
                    disabled={!!edit}
                    onClick={() => {
                      start(k, rows);
                      document.querySelector(".factHome")?.scrollIntoView();
                    }}
                  >
                    {row ? "编辑" : "补充"}
                    {t}
                  </button>
                  {row && (
                    <div>
                      <small>
                        {row.verified ? "已核实" : "待核实"} ·{" "}
                        {row.source || "来源待补充"} ·{" "}
                        {new Date(row.updated).toLocaleString()}
                      </small>
                      <p>{row.value}</p>
                      <div className="factActions">
                        {usages(row, resumes, deskResumes).map(
                          ({ r, editable }, i) => {
                            const link = r.fact_links.find((f) => same(row, f));
                            return editable ? (
                              <button
                                key={r.id}
                                disabled={!!edit}
                                onClick={() => openResume(r.id)}
                              >
                                {r.name} ·{" "}
                                {factStatus(link, library) === "一致" &&
                                r.resume_draft.includes(link.value)
                                  ? "已引用"
                                  : "待复核"}
                              </button>
                            ) : (
                              <small key={i}>留档 · {r.name}（只读）</small>
                            );
                          },
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </article>
        ))}
    </section>
  );
}
export function FactPicker({ record: r, library = [], change }) {
  const [lang, choose] = useState("zh");
  const links = r.fact_links || [];
  const rows = library.filter(
    (f) =>
      f.lang === lang &&
      isFact(f) &&
      f.verified &&
      !links.some((l) => same(l, f)),
  );
  const count = links.filter(
    (f) =>
      factStatus(f, library) !== "一致" || !r.resume_draft.includes(f.value),
  ).length;
  return (
    <details className="factPanel">
      <summary>
        引用已核实事实 · 已关联 {links.length}
        {count > 0 && " · " + count + " 项待复核"}
      </summary>
      {links.map((link) => {
        const row = library.find((f) => same(f, link));
        const status = factStatus(link, library);
        const patch = refreshFact(r, row);
        return (
          <div className="factVersion" key={link.key + link.lang}>
            <div>
              <b>
                {titleOf(link)} · {languages[link.lang]}
              </b>
              <p>
                {status} · 引用自 {link.source}
                <br />
                {link.value}
              </p>
              {row && status !== "一致" && (
                <p>
                  当前来源 · {row.source}
                  <br />
                  {row.value}
                </p>
              )}
              {!patch && row?.verified && (
                <p>原文已修改或出现多次，请手动核对。</p>
              )}
              <div className="factActions">
                {library
                  .filter(
                    (f) =>
                      f.key === link.key && f.lang !== link.lang && f.verified,
                  )
                  .map((f) => {
                    const replacement = refreshFact(r, f, link);
                    if (!replacement) return null;
                    return (
                      <details key={f.lang}>
                        <summary>切换为{languages[f.lang]}</summary>
                        <p>{f.value}</p>
                        <small>{f.source}</small>
                        <button onClick={() => change(replacement)}>
                          确认替换为{languages[f.lang]}
                        </button>
                      </details>
                    );
                  })}
                {patch && status === "已更新" && (
                  <button onClick={() => change(patch)}>确认更新此处</button>
                )}
                <button
                  onClick={() =>
                    change({ fact_links: links.filter((f) => !same(f, link)) })
                  }
                >
                  解除关联并保留正文
                </button>
              </div>
            </div>
          </div>
        );
      })}
      <select
        aria-label="引用语言"
        value={lang}
        onChange={(e) => choose(e.target.value)}
      >
        {Object.entries(languages).map(([k, t]) => (
          <option key={k} value={k}>
            {t}
          </option>
        ))}
      </select>
      {!rows.length && <p>此语言没有更多已核实事实。</p>}
      {rows.map((f) => (
        <div className="factVersion" key={f.key}>
          <button onClick={() => change(attachFact(r, f))}>
            {r.resume_draft.includes(f.value) ? "关联已有正文" : "引用到文末"}
          </button>
          <div>
            <b>{titleOf(f)}</b>
            <p>{f.value}</p>
            <small>{f.source}</small>
          </div>
        </div>
      ))}
      <a href="#materials/facts">管理个人事实库</a>
    </details>
  );
}
