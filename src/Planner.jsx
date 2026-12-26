import React, { useState } from "react";
import { ArrowUpRight, Check, Trash2, Pencil } from "lucide-react";
import { meta, upsert, removeEntry } from "./model";
import { jobTodos } from "./todoLink";
import { setDone, planKey } from "./bloomSync";
import "./planner.css";

export default function Planner({ state, mutate, notify, openJob, bloomLink }) {
  const [title, type] = useState(""),
    [editing, edit] = useState("");
  const plan = (key) => state.bloomPlans?.[key];
  const scheduled = (key) =>
    [plan(key)?.d, plan(key)?.time].filter(Boolean).join(" ");
  const linked = jobTodos(state);
  const jobs = linked.filter((j) => !plan(planKey(j))?.done);
  const finished = linked.filter((j) => plan(planKey(j))?.done);
  const active = state.tasks.filter((t) => t.status !== "done");
  const done = state.tasks.filter((t) => t.status === "done");
  async function write(fn) {
    try {
      await mutate(fn);
      return true;
    } catch (e) {
      notify(e.message, true);
      return false;
    }
  }
  async function save(e) {
    e.preventDefault();
    if (!title.trim()) return;
    if (
      await write((s) => {
        const old = s.tasks.find((x) => x.id === editing);
        if (editing && !old) throw Error("任务已移除");
        return upsert(s, "tasks", {
          ...(old || {
            ...meta(),
            project: "",
            notes: "",
            deadline: "",
            horizon: "auto",
            priority: false,
            status: "todo",
            completed: null,
          }),
          title: title.trim(),
        });
      })
    ) {
      edit("");
      type("");
    }
  }
  function jobRow(j) {
    const key = planKey(j),
      checked = plan(key)?.done;
    return (
      <div key={key} className={"todoRow " + (checked ? "isDone" : "")}>
        <button
          className="todoCheck"
          aria-label={(checked ? "重新打开 " : "完成 ") + j.title}
          onClick={() => write((s) => setDone(s, key, !checked))}
        >
          {checked && <Check size={14} />}
        </button>
        <button className="todoJob" onClick={() => openJob(j.id)}>
          <ArrowUpRight size={18} />
          <span>
            {j.title}
            <small>
              {[
                scheduled(key) && "计划 " + scheduled(key),
                j.deadline && "申请截止 " + j.deadline,
                j.when && "岗位日程 " + j.when.replace("T", " "),
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </span>
        </button>
      </div>
    );
  }
  function row(item) {
    const checked = item.status === "done";
    return (
      <div className={"todoRow " + (checked ? "isDone" : "")} key={item.id}>
        <button
          className="todoCheck"
          aria-label={(checked ? "重新打开 " : "完成 ") + item.title}
          onClick={() => write((s) => setDone(s, "task:" + item.id, !checked))}
        >
          {checked && <Check size={14} />}
        </button>
        <div className="todoText">
          {item.title}
          {scheduled("task:" + item.id) && (
            <small>计划 {scheduled("task:" + item.id)}</small>
          )}
          {(item.notes || item.project || item.deadline) && (
            <small>
              {[item.project, item.deadline, item.notes]
                .filter(Boolean)
                .join(" · ")}
            </small>
          )}
        </div>

        <button
          aria-label={"编辑 " + item.title}
          onClick={() => {
            edit(item.id);
            type(item.title);
            document.getElementById("todoTitle").focus();
          }}
        >
          <Pencil size={15} />
        </button>
        <button
          aria-label={"删除 " + item.title}
          onClick={async () => {
            if (
              confirm("删除「" + item.title + "」？") &&
              (await write((s) => removeEntry(s, "tasks", item.id))) &&
              editing === item.id
            ) {
              edit("");
              type("");
            }
          }}
        >
          <Trash2 size={15} />
        </button>
      </div>
    );
  }
  return (
    <div className="todoPage">
      <div className="todoHeading">
        <h1>
          求职待办 <small>{jobs.length + active.length}</small>
        </h1>
        {(bloomLink.available || bloomLink.connected) && (
          <button type="button" className="toBloom" onClick={bloomLink.toggle}>
            {bloomLink.connected ? "断开好好生活" : "连接好好生活"}
          </button>
        )}
      </div>
      {bloomLink.available && (
        <p>
          开启后，待办标题、截止日期、安排和完成状态在此浏览器的本地版间同步。断开后两边保留记录。
        </p>
      )}
      {bloomLink.connected && bloomLink.available && (
        <a href="/bloom/" target="offerflow-bloom">
          打开本地好好生活 <ArrowUpRight size={15} />
        </a>
      )}
      {bloomLink.connected && !bloomLink.available && (
        <p>本地好好生活不可用，同步已暂停。</p>
      )}
      {bloomLink.error && <p role="status">请检查浏览器存储权限或可用空间。</p>}
      <form onSubmit={save}>
        <input
          id="todoTitle"
          aria-label="求职待办内容"
          placeholder="添加一件求职待办，如准备英文自我介绍"
          value={title}
          onChange={(e) => type(e.target.value)}
        />
        <button disabled={!title.trim()}>{editing ? "保存" : "＋ 添加"}</button>
        {editing && (
          <button
            type="button"
            onClick={() => {
              edit("");
              type("");
            }}
          >
            取消
          </button>
        )}
      </form>
      <div className="todoBox">
        {active.map(row)}
        {jobs.map(jobRow)}
        {!active.length && !jobs.length && <p>暂时没有需要处理的求职事项。</p>}
      </div>
      {jobs.length > 0 && (
        <p>带箭头的事项来自岗位记录。点击进入岗位，更新投递或面试状态。</p>
      )}
      {done.length + finished.length > 0 && (
        <details>
          <summary>已完成 · {done.length + finished.length}</summary>
          {done.map(row)}
          {finished.map(jobRow)}
        </details>
      )}
    </div>
  );
}
