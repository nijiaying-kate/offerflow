import WorkStyle from "./WorkStyle.jsx";
import PersonalLibrary from "./PersonalLibrary.jsx";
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
const tabs = [
  ["素材", "#materials"],
  ["个人资料", "#materials/profile"],
  ["申请答案", "#materials/answers"],
  ["集中确认", "#materials/verify"],
  ["性格分析", "#materials/style"],
];
const currentTab = () =>
  tabs.find(([, hash]) => hash === window.location.hash)?.[0] || "素材";

export default function InlineMaterials({
  resumes,
  library,
  items,
  mutate,
  deleteItem,
  notify,
}) {
  const [tab, setTab] = useState(currentTab);
  useLayoutEffect(() => {
    const sync = () => setTab(currentTab());
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const switchTab = (title) => {
    window.location.hash = tabs.find(([t]) => t === title)[1];
    setTab(title);
  };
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
          <h1>个人资料库</h1>
          <span>
            {tab === "素材"
              ? "直接编辑 · 自动保存"
              : "仅在本机处理 · 完整导出包含个人资料和答案"}
          </span>
        </div>
        <button
          disabled={!!pending}
          onClick={() => {
            switchTab("素材");
            add(newMaterial());
          }}
        >
          <Plus size={15} />
          新增一段
        </button>
      </div>
      <div role="group" className="personal-tabs" aria-label="个人资料管理">
        {tabs.map(([t]) => (
          <button key={t} aria-pressed={tab === t} onClick={() => switchTab(t)}>
            {t}
          </button>
        ))}
      </div>
      <PersonalLibrary
        tab={tab}
        items={items}
        resumes={resumes}
        library={library}
        mutate={mutate}
        notify={notify}
      />
      <div hidden={tab !== "性格分析"}>
        <WorkStyle library={library} mutate={mutate} notify={notify} />
      </div>
      <div hidden={tab !== "素材"}>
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
    </div>
  );
}
