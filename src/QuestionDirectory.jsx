import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileText,
  Search,
} from "lucide-react";
import { openDocx, openPdf } from "./resumeImport";
import { documentOutline } from "./wordEdits";
import { indexScript, questionRange, searchScript } from "./questionIndex";
import "./questionDirectory.css";

async function readScript(doc) {
  if (doc.original?.ext === "docx") {
    try {
      const bytes = Uint8Array.from(atob(doc.original.data), (c) =>
        c.charCodeAt(0),
      );
      const { document } = await openDocx(bytes);
      return indexScript(doc, documentOutline(document));
    } catch {
      // Text indexing still works if the original file is unavailable.
    }
  }
  return indexScript(doc);
}

function shortName(doc) {
  return doc.name.replace(/^(\d+)\s*想定問答\s+/, "$1  ");
}

// Render the matching lines locally. The browser PDF viewer may reset to page 1.
function ReadingPreview({ current }) {
  const canvas = useRef(null);
  const [status, setStatus] = useState("正在显示假名原稿…");
  useEffect(() => {
    let stopped = false,
      task,
      render;
    async function draw() {
      const bytes = Uint8Array.from(atob(current.doc.original_preview), (c) =>
        c.charCodeAt(0),
      );
      const loading = await openPdf(bytes);
      if (stopped) return loading.destroy();
      task = loading;
      const doc = await task.promise;
      const page = await doc.getPage(current.page);
      const { items } = await page.getTextContent();
      if (stopped) return;
      const base = page.getViewport({ scale: 1 });
      const [top, bottom] = questionRange(items, base, current.code);
      const scale = Math.min(2.8, 2400 / Math.max(base.width, base.height));
      const viewport = page.getViewport({ scale });
      const el = canvas.current;
      el.width = Math.ceil(viewport.width);
      el.height = Math.ceil((bottom - top) * scale);
      render = page.render({
        canvasContext: el.getContext("2d"),
        viewport,
        transform: [1, 0, 0, 1, 0, -top * scale],
      });
      await render.promise;
      if (!stopped) setStatus("");
    }
    draw().catch(() => {
      if (!stopped)
        setStatus("假名预览暂时无法显示，请切回回答或查看整篇原稿。");
    });
    return () => {
      stopped = true;
      render?.cancel();
      task?.destroy();
    };
  }, [current]);
  return (
    <>
      {status && (
        <p role="status" lang="zh">
          {status}
        </p>
      )}
      <canvas
        hidden={!!status}
        ref={canvas}
        role="img"
        aria-label={current.code + " " + current.title}
      />
    </>
  );
}

export default function QuestionDirectory({
  items,
  select,
  notify,
  locked,
  children,
}) {
  const [entries, setEntries] = useState(null);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState("");
  const [chosen, choose] = useState("");
  const [full, setFull] = useState(false);
  const [preview, setPreview] = useState(false);
  const list = useRef(null);
  const reader = useRef(null);
  const count = useRef(items.length);
  useEffect(() => {
    let ignore = false;
    if (items.length > count.current) setFull(true);
    count.current = items.length;
    Promise.all(items.map(readScript)).then((rows) => {
      if (!ignore) setEntries(rows.flat());
    });
    return () => {
      ignore = true;
    };
  }, [items]);
  const group =
    scope === "speech" || items.some((item) => item.id === scope) ? scope : "";
  const results = useMemo(
    () => searchScript(entries || [], query, group),
    [entries, query, group],
  );
  const pos = Math.max(
    0,
    results.findIndex((item) => item.key === chosen),
  );
  const current = results[pos];
  useEffect(() => {
    const panel = list.current;
    const active = panel?.querySelector('[aria-current="true"]');
    if (!panel || !active) return;
    const { top, bottom } = active.getBoundingClientRect(),
      box = panel.getBoundingClientRect();
    if (top < box.top) panel.scrollTop -= box.top - top;
    if (bottom > box.bottom) panel.scrollTop += bottom - box.bottom;
  }, [current?.key, full, query, group]);
  useEffect(() => {
    if (reader.current) reader.current.scrollTop = 0;
  }, [current?.key, preview]);
  function filter(value, nextScope) {
    setQuery(value);
    setScope(nextScope);
    choose("");
    setPreview(false);
    if (list.current) list.current.scrollTop = 0;
  }
  function openDocument() {
    if (current) select(current.doc.id);
    setFull(true);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        [
          current.title,
          ...current.answer.filter((a) => a.type !== "note").map((a) => a.text),
        ].join("\n"),
      );
      notify("已复制问答");
    } catch {
      notify("请选中文字后复制", true);
    }
  }
  if (!entries) return <p role="status">正在整理题目…</p>;
  if (!entries.length) return children;
  if (full)
    return (
      <>
        <button
          className="iq-back"
          disabled={locked}
          onClick={() => setFull(false)}
        >
          <ArrowLeft size={15} />
          返回题目目录
        </button>
        {children}
      </>
    );
  const showOriginal = preview && current?.doc.original_preview && current.page;
  const speeches = entries.filter((e) => e.speech).length;
  return (
    <div className="iq" inert={locked}>
      <div className="iq-heading">
        <h2>题目目录</h2>
        <span>
          {entries.length - speeches} 道题
          {speeches > 0 && " · " + speeches + " 篇口述稿"}
        </span>
        <button onClick={openDocument}>
          <FileText size={15} />
          整篇查看与编辑
        </button>
      </div>
      <div className="iq-layout">
        <div className="iq-browse">
          <div className="iq-controls">
            <label>
              <Search size={16} />
              <input
                type="search"
                aria-label="搜索面试题和回答"
                placeholder="搜题号或关键词，如 A01、年薪"
                value={query}
                onChange={(e) => filter(e.target.value, group)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  if (e.key === "Escape") filter("", group);
                  if (e.key === "Enter") reader.current?.focus();
                }}
              />
            </label>
            <select
              aria-label="按面试稿筛选"
              value={group}
              onChange={(e) => filter(query, e.target.value)}
            >
              <option value="">全部文稿</option>
              {items.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {shortName(doc)}
                </option>
              ))}
              {!!speeches && <option value="speech">只看口述稿</option>}
            </select>
            <span role="status">{results.length} 项</span>
          </div>
          <div
            ref={list}
            role="navigation"
            aria-label="面试题目录"
            className="iq-results"
          >
            {results.map((item, i) => (
              <div key={item.key}>
                {!query.trim() && item.doc.id !== results[i - 1]?.doc.id && (
                  <h3>{shortName(item.doc)}</h3>
                )}
                <button
                  aria-current={item.key === current.key ? "true" : undefined}
                  onClick={() => choose(item.key)}
                >
                  <b>{item.code}</b>
                  <span lang="ja">{item.title}</span>
                </button>
              </div>
            ))}
            {!results.length && (
              <button className="iq-reset" onClick={() => filter("", "")}>
                清除搜索和筛选
              </button>
            )}
          </div>
        </div>
        {current ? (
          <div className="iq-reading">
            <div className="iq-bar">
              <span>
                {shortName(current.doc)}
                {current.page && "　原稿第 " + current.page + " 页"}
              </span>
              <button
                aria-label="上一题"
                disabled={pos === 0}
                onClick={() => choose(results[pos - 1].key)}
              >
                <ChevronLeft size={17} />
              </button>
              <small>
                {pos + 1} / {results.length}
              </small>
              <button
                aria-label="下一题"
                disabled={pos === results.length - 1}
                onClick={() => choose(results[pos + 1].key)}
              >
                <ChevronRight size={17} />
              </button>
            </div>
            <div
              ref={reader}
              className={showOriginal ? "iq-text iq-preview" : "iq-text"}
              role="region"
              aria-label="面试题与回答"
              lang="ja"
              tabIndex={-1}
            >
              {showOriginal ? (
                <ReadingPreview key={current.key} current={current} />
              ) : (
                <>
                  <h3>
                    <b>{current.code}</b>
                    {current.title}
                  </h3>
                  {current.answer.map((line, i) =>
                    line.type === "prompt" ? (
                      <h4 key={i}>{line.text}</h4>
                    ) : (
                      <p
                        key={i}
                        className={line.type === "note" ? "iq-note" : undefined}
                      >
                        {line.text}
                      </p>
                    ),
                  )}
                </>
              )}
            </div>
            <div className="iq-actions">
              {!!(current.doc.original_preview && current.page) && (
                <button
                  aria-pressed={preview}
                  onClick={() => setPreview(!preview)}
                >
                  <BookOpen size={16} />
                  {preview ? "返回回答" : "假名原稿"}
                </button>
              )}
              <button onClick={copy}>
                <Copy size={15} />
                复制问答
              </button>
            </div>
          </div>
        ) : (
          <div className="iq-empty">
            没有匹配的题目。可以换个关键词，或清除筛选。
          </div>
        )}
      </div>
    </div>
  );
}
