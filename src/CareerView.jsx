import React, { useEffect, useState } from "react";
import "./careerView.css";

export default function CareerView() {
  const [data, set] = useState(null),
    [error, fail] = useState(false),
    [q, query] = useState(""),
    [sort, order] = useState(["due", 1]),
    [verify, filter] = useState(false);
  const local = ["http://127.0.0.1:5174", "http://127.0.0.1:5173"].includes(location.origin);
  useEffect(() => {
    if (!local) return;
    let closed = false,
      busy = false;
    async function load() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const res = await fetch("/__bloom_career", {
          method: "POST",
          cache: "no-store",
        });
        if (!res.ok) throw Error();
        const next = await res.json();
        if (!closed) {
          set((old) => (old?.updated === next.updated ? old : next));
          fail(false);
        }
      } catch {
        if (!closed) fail(true);
      } finally {
        busy = false;
      }
    }
    load();
    const timer = setInterval(load, 30000);
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", load);
    return () => {
      closed = true;
      clearInterval(timer);
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [local]);
  if (!local)
    return (
      <p>
        请在本机启动 OfferBloom 并使用 127.0.0.1 的 5174 或 5173
        端口查看好好生活求职清单。
      </p>
    );
  if (!data)
    return (
      <p role="status">
        {error
          ? "未能读取好好生活桌面备份。请检查本机 BLOOM_CAREER_FILE 配置，将自动重试。"
          : "正在读取好好生活…"}
      </p>
    );
  const [field, dir] = sort;
  const rows = data.rows
    .filter(
      (r) =>
        (!verify || r.verify) &&
        [
          r.title,
          r.when,
          r.next,
          r.plan,
          r.due,
          r.status,
          r.evidence,
          r.mail,
          ...r.links,
        ]
          .join(" ")
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(b.pinned) - Number(a.pinned) ||
        Number(!a[field]) - Number(!b[field]) ||
        a[field].localeCompare(b[field], "zh") * dir,
    );
  const today = new Date().toLocaleDateString("sv-SE");
  return (
    <section className="careerMirror">
      <header>
        <h2>
          求职待办 <small>{data.rows.length}</small>
        </h2>
        <span>好好生活 · 一览 / 求职</span>
      </header>
      <p>
        {error ? "刷新失败，显示上次读取结果 · " : ""}桌面备份{" "}
        {new Date(data.updated).toLocaleString("zh-CN", { hour12: false })} ·
        在好好生活中修改或完成，备份更新后自动刷新
      </p>
      <header>
        <input
          type="search"
          aria-label="搜索求职事项"
          placeholder="搜索事项、日期或来源"
          value={q}
          onChange={(e) => query(e.target.value)}
        />
        <button aria-pressed={!verify} onClick={() => filter(false)}>
          全部 {data.rows.length}
        </button>
        <button aria-pressed={verify} onClick={() => filter(true)}>
          待核实 {data.rows.filter((x) => x.verify).length}
        </button>
      </header>
      <div className="careerScroll">
        <table>
          <thead>
            <tr>
              {[
                ["title", "事项"],
                ["planned", "计划日期"],
                ["due", "截止日期"],
                ["status", "状态"],
                ["", "关联信息"],
              ].map(([key, name]) => (
                <th key={name}>
                  {key ? (
                    <button
                      onClick={() => order([key, key === field ? -dir : 1])}
                    >
                      {name}
                      {field === key ? (dir === 1 ? " ↑" : " ↓") : ""}
                    </button>
                  ) : (
                    name
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={JSON.stringify([r.title, r.plan, r.due, i])}>
                <td>
                  <details>
                    <summary>
                      {r.pinned && <b aria-label="重点">★ </b>}
                      {r.title}
                    </summary>
                    {[r.when, r.next, r.evidence].map(
                      (s, j) =>
                        s && (
                          <p key={j}>
                            {["时间", "下一步", "依据"][j]} · {s}
                          </p>
                        ),
                    )}
                  </details>
                </td>
                <td>{r.plan || "—"}</td>
                <td className={r.due && r.due <= today ? "urgent" : ""}>
                  {r.due || "—"}
                </td>
                <td>
                  {r.status}
                  {r.pending && <small>待整理</small>}
                </td>
                <td>
                  {r.mail && <div>邮件 {r.mail}</div>}
                  {r.links.map((u) => (
                    <a key={u} href={u} target="_blank" rel="noreferrer">
                      {new URL(u).hostname} ↗
                    </a>
                  ))}
                  {!r.mail && !r.links.length && "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <p>没有匹配的未完成事项。</p>}
    </section>
  );
}
