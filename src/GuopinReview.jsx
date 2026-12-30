import React, { useState } from "react";
import { options, rank } from "./guopinRank";
import { upsert } from "./model";
export default function Review({ job, day, mutate, notify, select }) {
  const [r, set] = useState(job.guopin || {});
  const a = rank({ ...job, guopin: r }, day);
  const field = (k) => ({
    value: r[k] || "",
    onChange: (e) => set({ ...r, [k]: e.target.value }),
  });
  async function save(e) {
    e.preventDefault();
    try {
      await mutate((s) => {
        const current = s.jobs.find((x) => x.id === job.id);
        if (!current || current.updated_at !== job.updated_at)
          throw Error("职位已变化，请重新核对");
        return upsert(s, "jobs", { ...current, guopin: r });
      });
      select(a.bucket);
      notify(job.guopin?.decision ? "已保存签约与评分依据" : "已保存核实结果 · " + a.bucket);
    } catch (err) {
      notify(err.message, true);
    }
  }
  return (
    <details className="gp-review">
      <summary>核实签约与评分依据</summary>
      <form onSubmit={save}>
        <div>{job.notes?.slice(0, 450) || "暂无职位描述，点击职位补充。"} </div>
        <label>
          实际签约单位
          <input {...field("signer")} />
        </label>
        {Object.entries(options).map(([k, [title, ...choices]]) => (
          <label key={k}>
            {title}
            <select {...field(k)}>
              <option value="">待核实</option>
              {choices.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        ))}
        <label>
          核实依据（公告、合同条款或招聘方答复）
          <input {...field("proof")} />
        </label>
        <label>
          <span>
            <input
              type="checkbox"
              checked={!!r.checked}
              onChange={(e) => set({ ...r, checked: e.target.checked })}
            />{" "}
            已确认文中风险词与本岗用工无关
          </span>
        </label>
        <div>
          <b>
            {a.grade} · {a.score}/100
          </b>{" "}
          {a.reason}
          <p>
            {Object.entries(a.parts)
              .map(([k, v]) => k + " " + v)
              .join(" ｜ ")}
          </p>
          {a.missing && "未计分或待确认项：" + a.missing}
          <p>{a.tip}</p>
        </div>
        <div>
          <button className="gp-main">保存核实结果</button>
        </div>
      </form>
    </details>
  );
}
