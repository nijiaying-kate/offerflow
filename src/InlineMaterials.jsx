import { useState, useRef, useLayoutEffect } from "react";
import { newMaterial, upsert } from "./model";
import { Copy, Trash2, Plus } from "lucide-react";
import "./inline.css";

function Line({ item, mutate, remove, notify, fresh }) {
  const [draft, set] = useState(item),
    [status, msg] = useState("");
  const timer = useRef(),
    box = useRef(),
    seq = useRef(0);
  useLayoutEffect(() => {
    const el = box.current;
    function resize() {
      el.style.height = "auto";
      el.style.height = el.scrollHeight + "px";
    }
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [draft.body]);
  useLayoutEffect(() => {
    if (!timer.current) set(item);
  }, [item]);
  function change(field, value) {
    const next = { ...draft, [field]: value };
    set(next);
    clearTimeout(timer.current);
    const version = ++seq.current;
    if (!next.title.trim() || !next.body.trim()) {
      timer.current = -1;
      msg("标题和正文均需填写，尚未保存");
      return;
    }
    msg("编辑中");
    timer.current = setTimeout(async () => {
      try {
        await mutate((s) => {
          const old = s.materials.find((x) => x.id === item.id);
          if (!old && !fresh) throw Error("记录已删除");
          return upsert(s, "materials", {
            ...(old || next),
            title: next.title,
            body: next.body,
          });
        });
        if (version === seq.current) {
          timer.current = null;
          msg("");
        }
      } catch (e) {
        msg("保存失败，请重试");
        notify(e.message, true);
      }
    }, 450);
  }
  return (
    <section className="sheet-line">
      <div>
        <input
          aria-label="材料标题"
          placeholder="标题"
          autoFocus={fresh}
          value={draft.title}
          onChange={(e) => change("title", e.target.value)}
        />
        <small>{status}</small>
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(draft.body);
              notify("已复制正文");
            } catch {
              box.current.select();
              notify("请按 ⌘C 复制");
            }
          }}
        >
          <Copy size={14} />
          复制
        </button>
        <button
          aria-label="删除此段"
          onClick={() => {
            clearTimeout(timer.current);
            remove();
          }}
        >
          <Trash2 size={14} />
        </button>
      </div>
      <textarea
        ref={box}
        aria-label={draft.title + " 正文"}
        placeholder="在这里输入或粘贴内容"
        rows={1}
        value={draft.body}
        onChange={(e) => change("body", e.target.value)}
      />
    </section>
  );
}
export default function InlineMaterials({ items, mutate, deleteItem, notify }) {
  const [added, add] = useState(null);
  const pending = added && !items.some((x) => x.id === added.id);
  useLayoutEffect(() => {
    if (added && !pending) add(null);
  }, [items, added]);
  const rows = [...items].sort((a, b) =>
    a.title.localeCompare(b.title, "zh", { numeric: true }),
  );
  if (pending) rows.unshift(added);
  return (
    <div className="profile-sheet">
      <div className="page-heading">
        <div>
          <h1>Personal materials</h1>
          <span>直接编辑 · 自动保存</span>
        </div>
        <button disabled={!!pending} onClick={() => add(newMaterial())}>
          <Plus size={15} />
          新增一段
        </button>
      </div>
      {rows.map((item) => (
        <Line
          key={item.id}
          item={item}
          fresh={item === added}
          mutate={mutate}
          notify={notify}
          remove={() =>
            item === added
              ? add(null)
              : deleteItem("materials", item, "material")
          }
        />
      ))}
    </div>
  );
}
