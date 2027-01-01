import { LongGoals } from "./PlanningTools";
import ProjectStories from "./ProjectStories";
import { AnswerBank } from "./FormDesk";
import { MemoryDesk } from "./MemoryDesk";
import WorkStyle from "./WorkStyle.jsx";
import FactLibrary from "./FactLibrary";
import PersonalLibrary from "./PersonalLibrary.jsx";
import { useState, useRef, useLayoutEffect } from "react";
import { newMaterial, saveEdit } from "./model";
import { Copy, Trash2, Plus } from "lucide-react";
import "./inline.css";

const prefix = "offerflow.material-draft.";
function recoverable(items) {
  const rows = [];
  try {
    for (const key of Object.keys(localStorage).filter((k) =>
      k.startsWith(prefix),
    )) {
      const raw = localStorage.getItem(key);
      const { id, title, body } = JSON.parse(raw);
      if (typeof title !== "string" || typeof body !== "string") continue;
      const item = items.find((x) => x.id === id);
      if (item && item.title === title.trim() && item.body === body.trim())
        continue;
      rows.push({ key, raw, title, body });
    }
  } catch {}
  return rows;
}

function Line({ item, mutate, remove, notify, fresh }) {
  const [draft, set] = useState(item),
    [status, msg] = useState("");
  const timer = useRef(),
    box = useRef(),
    pending = useRef(null),
    writing = useRef(false),
    base = useRef(fresh ? null : item),
    key = useRef();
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
    if (!pending.current && !writing.current) {
      base.current = fresh ? null : item;
      set(item);
    }
  }, [item, fresh]);
  function discard() {
    clearTimeout(timer.current);
    pending.current = null;
    if (key.current) localStorage.removeItem(key.current);
  }
  async function flush() {
    clearTimeout(timer.current);
    const next = pending.current;
    if (writing.current || !next?.title.trim() || !next.body.trim()) return;
    writing.current = true;
    try {
      const saved = await mutate((s) =>
        saveEdit(s, "materials", base.current, next),
      );
      const record = saved.materials.find((x) => x.id === next.id);
      if (pending.current === next) {
        discard();
        set({
          ...record,
          title: record.title === next.title.trim() ? next.title : record.title,
          body: record.body === next.body.trim() ? next.body : record.body,
        });
        msg("");
      } else if (pending.current) {
        // Keep edits typed during the transaction, including any fields merged from another tab.
        const newer = pending.current;
        pending.current = {
          ...record,
          title: newer.title === next.title ? record.title : newer.title,
          body: newer.body === next.body ? record.body : newer.body,
        };
        set(pending.current);
      }
      base.current = record;
    } catch (e) {
      msg("保存失败，请保留草稿");
      notify(e.message, true);
      return;
    } finally {
      writing.current = false;
    }
    if (pending.current) flush();
  }
  useLayoutEffect(() => {
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);
  function change(field, value) {
    const next = { ...draft, [field]: value };
    set(next);
    pending.current = next;
    clearTimeout(timer.current);
    try {
      key.current ??= prefix + crypto.randomUUID();
      localStorage.setItem(
        key.current,
        JSON.stringify({ id: next.id, title: next.title, body: next.body }),
      );
    } catch {
      notify("无法暂存草稿，请确认保存成功后再关闭页面。", true);
    }
    if (!next.title.trim() || !next.body.trim()) {
      msg("标题和正文均需填写，尚未保存");
      return;
    }
    msg("编辑中");
    timer.current = setTimeout(flush, 450);
  }
  return (
    <section tabIndex={-1} id={"material-" + item.id} className="sheet-line">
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
            if (fresh) discard();
            remove(discard);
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
  ["事实库", "#materials/facts"],
  ["个人资料", "#materials/profile"],
  ["申请答案", "#materials/answers"],
  ["集中确认", "#materials/verify"],
  ["求职记忆", "#materials/memory"],
  ["性格分析", "#materials/style"],
];
const currentTab = () =>
  tabs.find(([, hash]) => hash === window.location.hash)?.[0] || "素材";

export default function InlineMaterials({
  state,
  deskResumes,
  openResume,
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
  const [recovery, updateRecovery] = useState(() => recoverable(items));
  function forget(row) {
    if (localStorage.getItem(row.key) === row.raw)
      localStorage.removeItem(row.key);
    updateRecovery((list) => list.filter((r) => r !== row));
  }
  async function restoreDraft(row) {
    try {
      const copy = {
        ...newMaterial(),
        title: row.title.trim() || "恢复的素材",
        body: row.body,
      };
      await mutate((s) => {
        if (localStorage.getItem(row.key) !== row.raw)
          throw Error("草稿已更新或保存，请刷新核对。");
        return saveEdit(s, "materials", null, copy);
      });
      forget(row);
      notify("已另存为新素材，原记录未改动");
    } catch (e) {
      notify(e.message, true);
    }
  }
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
      <PersonalLibrary
        tab={["事实库","求职记忆"].includes(tab) ? "素材" : tab}
        {...{items, resumes, library, mutate, notify}}
        navigation={count => (
          <div role="group" className="libraryGroups" aria-label="个人资料管理">
            {[
              ["我的资料", ["个人资料", "事实库", "集中确认"]],
              ["求职素材", ["素材", "申请答案"]],
              ["自我分析", ["性格分析","求职记忆"]],
            ].map(([title, names]) => (
              <div key={title} className="personal-tabs" role="group" aria-label={title}>
                <span>{title}</span>
                {names.map(name => (
                  <button key={name} aria-label={name} aria-pressed={tab === name} onClick={() => switchTab(name)}>
                    {name === "素材" ? "经历素材" : name}
                    {name === "集中确认" && count > 0 && <b>{count}</b>}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      />
      {tab === "申请答案" && <AnswerBank {...{state,mutate,notify}}/>}
      {tab === "求职记忆" && <MemoryDesk {...{state, mutate, notify}}/>}
      <div hidden={tab !== "事实库"}>
        <FactLibrary
          {...{
            library,
            resumes,
            deskResumes,
            items,
            mutate,
            notify,
            openResume,
          }}
        />
      </div>
      <div hidden={tab !== "性格分析"}>
        <WorkStyle library={library} mutate={mutate} notify={notify} />
      </div>
      {tab==="素材"&&<LongGoals {...{state,mutate,notify}}/>}
      {tab==="素材"&&<ProjectStories {...{state,mutate,notify}}/>}
      <div hidden={tab !== "素材"}>
        {recovery.map((row) => (
          <details className="personal-card" key={row.key}>
            <summary>未保存的素材草稿 · {row.title || "未命名"}</summary>
            <textarea readOnly aria-label="暂存正文" value={row.body} />
            <button
              disabled={!row.body.trim()}
              onClick={() => restoreDraft(row)}
            >
              另存为新素材
            </button>
            <button
              onClick={() => {
                if (window.confirm("丢弃这份未保存的素材草稿？")) forget(row);
              }}
            >
              丢弃草稿
            </button>
          </details>
        ))}
        {rows.map((item) => (
          <Line
            key={item.id}
            item={item}
            fresh={item === added}
            mutate={mutate}
            notify={notify}
            remove={(discard) =>
              item === added
                ? add(null)
                : deleteItem("materials", item, "素材", discard)
            }
          />
        ))}
      </div>
    </div>
  );
}
