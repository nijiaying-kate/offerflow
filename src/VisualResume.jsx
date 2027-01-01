import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Download,
  Redo2,
  Undo2,
  Minus,
  Plus,
  Maximize2,
  Minimize2,
  X,
  Check,
  PenLine,
} from "lucide-react";
import { download, upsert } from "./model";
import { downloadOriginal } from "./resumeImport";
import {
  composeLayout,
  validateLayout,
  downloadPdfBytes,
} from "./visualLayout";
import "./visualResume.css";

const box = (rect, s) => ({
  left: rect.x * s,
  top: rect.y * s,
  width: rect.width * s,
  height: rect.height * s,
});
const suffix = (s) => s.replace(/[\\/:*?"<>|]/g, "-").replace(/\.docx$/i, "");

function Editor({ field, scale, page, value, setValue, save, cancel, busy }) {
  const ref = useRef();
  const area = field.rects;
  const x = Math.min(...area.map((r) => r.x)),
    y = area[0].y;
  const h = area.at(-1).y + area.at(-1).height - y;
  const w = Math.max(...area.map((r) => r.x + r.width)) - x;
  const size = area[0].fontSize;
  const next = page.fields
    .filter((f) => f.id !== field.id)
    .flatMap((f) => f.rects)
    .filter((r) => r.y <= y + h - 1 && r.y + r.height > y + 1 && r.x > x);
  const right = Math.min(page.width - 28, ...next.map((r) => r.x - 6));
  const wide =
    field.slot && !field.text
      ? w
      : Math.max(
          w + 1,
          Math.min(
            right - x,
            area.length > 1
              ? w + 6
              : Math.max(
                  45,
                  w +
                    Math.max(5, value.length - field.text.trim().length + 1) *
                      size,
                ),
          ),
        );
  const line = area.length > 1 ? area[1].y - y : Math.max(h, size * 1.15);
  const left = Math.max(2, Math.min(page.width - wide - 4, x));
  useLayoutEffect(() => {
    const el = ref.current;
    el.focus({ preventScroll: true });
    el.select();
  }, [field.id]);
  useLayoutEffect(() => {
    const el = ref.current;
    el.style.height = "auto";
    el.style.height =
      Math.max(Math.ceil(h * scale + 4), el.scrollHeight + 2) + "px";
  }, [value, scale]);
  return (
    <div
      className="wl-field"
      style={{
        left: left * scale - 2,
        top: y * scale - 2,
        width: wide * scale + 7,
        minHeight: h * scale + 4,
        fontSize: size * scale,
        lineHeight: line * scale + "px",
        fontWeight: field.bold ? 700 : 400,
        fontFamily: field.family,
      }}
    >
      <textarea
        ref={ref}
        aria-label="原位编辑文字"
        wrap={field.fixed && area.length === 1 ? "off" : "soft"}
        value={value}
        rows={1}
        spellCheck={false}
        readOnly={busy}
        maxLength={4000}
        onChange={(e) => setValue(e.target.value)}
        onBlur={(e) => {
          if (!e.currentTarget.parentElement.contains(e.relatedTarget)) save();
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || busy) return;
          if (e.key === "Escape") {
            e.preventDefault();
            cancel();
          }
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            save();
          }
        }}
      />
      <div
        className="wl-choice"
        style={left > page.width * 0.62 ? { right: 0 } : { left: 0 }}
        onMouseDown={(e) => e.preventDefault()}
      >
        <button type="button" onClick={save} disabled={busy}>
          <Check size={13} />
          {busy ? "正在排版…" : "应用"}
        </button>
        <button type="button" onClick={cancel} disabled={busy}>
          <X size={13} />
          取消
        </button>
      </div>
    </div>
  );
}

function Sheet({
  info,
  index,
  scale,
  readonly,
  active,
  begin,
  setValue,
  save,
  cancel,
  busy,
}) {
  const canvas = useRef(null);
  const [error, fail] = useState(false);
  useEffect(() => {
    const el = canvas.current;
    const vp = info.page.getViewport({
      scale: Math.max(2.25, Math.min(3.5, scale * window.devicePixelRatio)),
    });
    const target = document.createElement("canvas");
    target.width = Math.ceil(vp.width);
    target.height = Math.ceil(vp.height);
    const task = info.page.render({
      canvasContext: target.getContext("2d"),
      viewport: vp,
    });
    let stopped = false;
    task.promise
      .then(() => {
        if (stopped) return;
        el.width = target.width;
        el.height = target.height;
        el.getContext("2d").drawImage(target, 0, 0);
        fail(false);
      })
      .catch(() => {
        if (!stopped) fail(true);
      });
    return () => {
      stopped = true;
      task.cancel();
    };
  }, [info, scale]);
  return (
    <section
      className="wl-page"
      aria-label={"第 " + (index + 1) + " 页"}
      style={{ width: info.width * scale, height: info.height * scale }}
    >
      <canvas ref={canvas} aria-label={"文档页面 " + (index + 1)} />
      {error && <p role="alert">页面渲染失败，请重新打开简历。</p>}
      {!readonly &&
        info.fields.map((field) =>
          active?.field.id === field.id ? (
            <Editor
              key={field.id}
              field={field}
              value={active.value}
              setValue={setValue}
              page={info}
              scale={scale}
              save={save}
              cancel={cancel}
              busy={busy}
            />
          ) : (
            <div key={field.id} className="wl-target">
              {field.rects.map((r, n) => (
                <button
                  key={n}
                  type="button"
                  data-word-id={field.id}
                  style={box(r, scale)}
                  title={field.text || field.slot?.label}
                  disabled={busy}
                  tabIndex={n === 0 ? 0 : -1}
                  aria-label={
                    "编辑 " +
                    (field.text.trim().slice(0, 90) || field.slot?.label) +
                    (n ? " · 续行 " + (n + 1) : "")
                  }
                  onClick={() => begin(field)}
                />
              ))}
            </div>
          ),
        )}
    </section>
  );
}

export default function VisualResume({
  record,
  source,
  mutate,
  updated,
  copy,
  header,
  actions,
  notify,
  lock,
}) {
  const [current, setCurrent] = useState(null),
    [active, edit] = useState(null),
    [busy, working] = useState(false),
    [error, fail] = useState(""),
    [original, showOriginal] = useState(false),
    [expand, enlarge] = useState(false),
    [zoom, setZoom] = useState(1),
    [width, setWidth] = useState(0),
    [page, pageNo] = useState(1),
    [revision, refresh] = useState(0);
  const stage = useRef(),
    base = useRef(),
    pending = useRef(false),
    undo = useRef([]),
    redo = useRef([]),
    live = useRef(true);
  const readonly = !!record.captured_at || !source.writable;
  const currentView = original ? base.current : current;
  const pages = currentView?.view.pages;
  const scale = pages
    ? Math.min(1.55, Math.max(0.32, (width - 38) / pages[0].width)) * zoom
    : 1;
  const dirty = !!active && active.value !== active.field.text.trim();
  const locked = dirty || busy;
  useEffect(() => {
    lock(locked);
    if (!locked) return;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      lock(false);
      window.removeEventListener("beforeunload", warn);
    };
  }, [locked, lock]);

  useLayoutEffect(() => {
    const el = stage.current;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    let ignore = false;
    live.current = true;
    let first, loaded;
    (async () => {
      try {
        first = await composeLayout(record, source, {});
        if (ignore) {
          first.view.close();
          return;
        }
        base.current = first;
        const changes = source.changes;
        let latest = first;
        if (Object.keys(changes).length) {
          latest = loaded = await composeLayout(
            record,
            source,
            changes,
            record.word_layout?.pdf,
          );
          if (ignore) {
            latest.view.close();
            return;
          }
          validateLayout(first.view.pages, latest.view.pages);
        }
        if (latest.draft !== record.resume_draft)
          throw Error("检测到其他编辑器保存了不同的正文，请核对版本。");
        setCurrent(latest);
      } catch (e) {
        if (loaded) loaded.view.close();
        if (!ignore) fail(e.message);
      }
    })();
    return () => {
      ignore = true;
      live.current = false;
      first?.view.close();
    };
  }, [revision]);
  useEffect(
    () => () => {
      if (current && current !== base.current) current.view.close();
    },
    [current],
  );

  function cancel() {
    if (!pending.current) {
      edit(null);
      fail("");
    }
  }
  function begin(field) {
    if (readonly || pending.current || dirty) return;
    fail("");
    edit({ field, value: field.text.trim() });
  }
  async function commit(changes, dir = 0, cached = null) {
    if (pending.current || readonly || !current) return;
    pending.current = true;
    working(true);
    fail("");
    let result;
    try {
      result = Object.keys(changes).length
        ? await composeLayout(record, source, changes, cached)
        : base.current;
      validateLayout(base.current.view.pages, result.view.pages);
      const patch = {
        resume_draft: result.draft,
        word_layout: Object.keys(changes).length
          ? { changes, pdf: result.pdf }
          : undefined,
      };
      await mutate((s) => {
        const row = s.resumes.find((v) => v.id === record.id);
        if (
          !row ||
          row.captured_at ||
          row.is_template ||
          row.original?.data !== record.original.data ||
          row.resume_draft !== current.draft
        )
          throw Error("简历已在其他页面更新，请重新打开后核对。");
        const next = { ...row, ...patch };
        if (!patch.word_layout) delete next.word_layout;
        return upsert(s, "resumes", next);
      });
      if (!live.current) {
        if (result !== base.current) result.view.close();
        return;
      }
      if (dir === -1) undo.current.pop();
      if (dir === 1) redo.current.pop();
      if (!dir) redo.current = [];
      const stack = dir === -1 ? redo.current : undo.current;
      stack.push({ changes: current.changes, pdf: current.pdf });
      if (stack.length > 16) stack.shift();
      updated(patch);
      setCurrent(result);
      edit(null);
    } catch (e) {
      if (result && result !== base.current) result.view.close();
      const message = e.message || "保存失败，原件未改动。";
      if (live.current) fail(message);
      else notify(message, true);
    } finally {
      pending.current = false;
      working(false);
    }
  }
  function save() {
    if (!active || pending.current) return;
    const { field } = active;
    const value = active.value.trim();
    if (value === field.text.trim()) return cancel();
    if (!value && !field.slot) {
      fail("请填写文字，或按 Esc 保留这个栏位。");
      return;
    }
    const sourceText = source.fields.find((f) => f.id === field.id).text;
    const complete =
      sourceText.match(/^\s*/)[0] + value + sourceText.match(/\s*$/)[0];
    const changes = { ...current.changes };
    if (complete === sourceText) delete changes[field.id];
    else changes[field.id] = complete;
    commit(changes);
  }
  function history(stack, dir) {
    const prev = stack.current.at(-1);
    if (prev && !locked) commit(prev.changes, dir, prev.pdf);
  }
  function jump(n) {
    const el = stage.current;
    const target = el.children[n - 1];
    if (target) {
      el.scrollTop = target.offsetTop - 12;
      pageNo(n);
    }
  }
  function scroll() {
    const el = stage.current;
    const middle = el.scrollTop + el.clientHeight / 2;
    const active = Array.from(el.children).findIndex(
      (child) => child.offsetTop + child.offsetHeight >= middle,
    );
    if (active >= 0) pageNo(active + 1);
  }
  const docName = suffix(record.original.name);
  const disabled = !current || locked;
  return (
    <div
      className={"rs-doc wl" + (expand ? " wl-expand" : "")}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !active) enlarge(false);
        if (
          (e.metaKey || e.ctrlKey) &&
          e.key.toLowerCase() === "z" &&
          !active &&
          e.target.tagName !== "INPUT" &&
          !readonly &&
          !original
        ) {
          e.preventDefault();
          e.shiftKey ? history(redo, 1) : history(undo, -1);
        }
      }}
    >
      <div className="wl-head" inert={locked}>
        {header}
        {locked && (
          <span className="wl-state">{busy ? "排版中…" : "待应用"}</span>
        )}
      </div>
      <div className="rs-tools wl-tools">
        <button
          aria-pressed={!original}
          onClick={() => showOriginal(false)}
          disabled={locked}
        >
          <PenLine size={14} />
          {readonly ? "当前版本" : "编辑"}
        </button>
        <button
          aria-pressed={original}
          onClick={() => showOriginal(true)}
          disabled={disabled}
        >
          原件预览
        </button>
        {!readonly && !original && (
          <>
            <button
              aria-label="撤销"
              title="撤销"
              disabled={locked || !undo.current.length}
              onClick={() => history(undo, -1)}
            >
              <Undo2 size={16} />
            </button>
            <button
              aria-label="重做"
              title="重做"
              disabled={locked || !redo.current.length}
              onClick={() => history(redo, 1)}
            >
              <Redo2 size={16} />
            </button>
          </>
        )}
        <button
          aria-label="缩小"
          disabled={zoom <= 0.6 || locked}
          onClick={() => setZoom((v) => v - 0.2)}
        >
          <Minus size={14} />
        </button>
        <button
          title="恢复适合宽度"
          onClick={() => setZoom(1)}
          disabled={locked}
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          aria-label="放大"
          disabled={zoom >= 2 || locked}
          onClick={() => setZoom((v) => v + 0.2)}
        >
          <Plus size={14} />
        </button>
        <button
          title={expand ? "退出大图" : "展开编辑区"}
          aria-label={expand ? "退出大图" : "展开编辑区"}
          onClick={() => enlarge((v) => !v)}
        >
          {expand ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>
        <span className="wl-space" />
        {original ? (
          <button onClick={() => downloadOriginal(record.original)}>
            <Download size={14} />
            下载原件 · DOCX
          </button>
        ) : (
          <button
            className="rs-export-layout"
            disabled={disabled}
            onClick={() =>
              download(
                current.word,
                docName + ".docx",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
              )
            }
          >
            <Download size={14} />
            导出 Word
          </button>
        )}
        <button
          className="wl-pdf"
          disabled={disabled}
          onClick={() =>
            download(
              downloadPdfBytes(currentView.pdf),
              docName + ".pdf",
              "application/pdf",
            )
          }
        >
          <Download size={14} />
          {original ? "原件 PDF" : "导出 PDF"}
        </button>
      </div>
      <div className="wl-info">
        <div className="wl-pages">
          {pages && (
            <strong>
              {pages[0].width > 605 ? "Letter" : "A4"} · {pages.length} 页
            </strong>
          )}
          {pages?.length > 1 &&
            pages.map((p, i) => (
              <button
                key={i}
                disabled={locked}
                aria-label={"转到第 " + (i + 1) + " 页"}
                aria-pressed={page === i + 1}
                onClick={() => jump(i + 1)}
              >
                {i + 1}
              </button>
            ))}
        </div>
        <span role="status">
          {busy
            ? "本机正在核对分页和文字…"
            : original
              ? "上传时的原件 · 只读"
              : readonly
                ? "只读"
                : active
                  ? "回车应用 · Shift + 回车换行 · Esc 取消"
                  : "点击页面上的文字即可编辑"}
        </span>
      </div>
      {error && (
        <div role="alert" className="wl-error">
          {error}
          {!current ? (
            <button
              onClick={() => {
                fail("");
                refresh((n) => n + 1);
              }}
            >
              重试
            </button>
          ) : (
            <button onMouseDown={(e) => e.preventDefault()} onClick={cancel}>
              放弃本次修改
            </button>
          )}
          <button onClick={() => downloadOriginal(record.original)}>
            下载原件
          </button>
        </div>
      )}
      <div
        ref={stage}
        onScroll={scroll}
        className="wl-stage"
        aria-label="简历页面"
        aria-busy={busy}
      >
        {!pages && !error && <div className="wl-wait">正在载入原版页面…</div>}
        {width > 0 &&
          pages?.map((p, i) => (
            <Sheet
              key={i}
              info={p}
              index={i}
              scale={scale}
              active={original ? null : active}
              begin={begin}
              setValue={(value) => {
                fail("");
                edit({ ...active, value });
              }}
              busy={busy}
              save={save}
              cancel={cancel}
              readonly={original || readonly}
            />
          ))}
      </div>
      {!expand && (
        <details className="wl-options">
          <summary>更多工具 · 岗位版、关联岗位、快照与简历优化</summary>
          <fieldset disabled={locked}>
            <div className="rs-tools">
              <button onClick={() => copy(record.resume_draft)}>
                复制全文
              </button>
              <button onClick={() => downloadOriginal(record.original)}>
                下载原件 · DOCX
              </button>
            </div>
            {actions}
          </fieldset>
        </details>
      )}
    </div>
  );
}
