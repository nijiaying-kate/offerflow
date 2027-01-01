import { useState } from "react";
import { policyKeys, policyFor, policies } from "./planRules";
import { sameData } from "./model";
import { changePlanning } from "./PlanningTools";

export function PolicyEditor({ job, ...props }) {
  const p = props.state.planning;
  const active = policyFor(p, job);
  const [scope, choose] = useState("job");
  const [batch, write] = useState(active.batch || "");
  const keys = policyKeys(job, batch.trim());
  const key = keys[scope];
  const rule = p?.policies?.[key];
  const options = {
    job: "仅此岗位记录",
    batch: "同企业同批次",
    role: "同企业同名岗位",
    company: "整个企业",
  };
  async function save(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const type = form.get("type");
    const ok = await changePlanning(props, (current) => {
      if (
        !sameData(current.policies, p?.policies) ||
        !sameData(current.batches, p?.batches)
      )
        throw Error("策略已更新，请刷新核对");
      const policies = { ...current.policies },
        batches = { ...current.batches };
      if (type || form.has("hold"))
        policies[key] = { type: type || "priority", hold: form.has("hold") };
      else delete policies[key];
      if (scope === "batch") batches[job.id] = batch.trim();
      return { ...current, policies, batches };
    });
    if (ok) props.notify("已更新求职策略");
  }
  return (
    <details>
      <summary>
        求职策略 · {active.type ? policies[active.type][0] : "默认"}
        {active.hold ? " · 暂停交审" : ""}
      </summary>
      <form onSubmit={save} className="assistContent">
        <small>
          {job.company} · {job.role}
          {active.batch ? " · " + active.batch : ""}
        </small>
        <label>
          生效范围
          <select value={scope} onChange={(e) => choose(e.target.value)}>
            {Object.entries(options).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        {scope === "batch" && (
          <label>
            招聘批次
            <input
              maxLength={80}
              required
              value={batch}
              onChange={(e) => write(e.target.value)}
              placeholder="例如 2027 春招第一批"
            />
          </label>
        )}
        <div key={JSON.stringify([key, rule])} className="assistContent">
          <label>
            策略类型
            <select name="type" defaultValue={rule?.type || ""}>
              <option value="">清除此层策略，沿用上层</option>
              {Object.entries(policies).map(([k, [name, desc]]) => (
                <option key={k} value={k}>
                  {name} · {desc}
                </option>
              ))}
            </select>
          </label>
          <label>
            <input type="checkbox" name="hold" defaultChecked={rule?.hold} />
            等简历修订后再交审（未选策略时按重点企业）
          </label>
        </div>
        <small>
          优先采用单条岗位、批次、同名岗位、企业中最具体的一层。批次按官网届次或在各岗位填写的同一批次名匹配。暂缓始终暂停交审，仍可准备材料。全局等待需在求职计划中解除。
        </small>
        <button type="submit" disabled={!key}>
          保存策略
        </button>
      </form>
    </details>
  );
}

export function DeadlineList({ groups, open }) {
  return (
    <div className="assistContent">
      {["48 小时内", "随后至 7 天内", "第 8 至 14 天"].map((title, i) => {
        const entries = groups.filter((g) => g.band === i);
        return (
          <section key={title}>
            <b>
              {title} · {entries.length} 组
            </b>
            {entries.map(({ key, rows, at }) => (
              <div key={key} className="limitLine">
                <strong>
                  {rows[0].job ? rows[0].title : rows[0].mail.subject}
                </strong>
                <small>
                  {rows.every((r) => r.at.length === 10)
                    ? at.slice(0, 10) + " · 时间未注明"
                    : at.replace("T", " ")}
                </small>
                <div className="assistRow">
                  {rows.map((r) => (
                    <button type="button" key={r.id} onClick={() => open(r)}>
                      {r.mail ? "邮件" : r.job.source || "岗位"} · {r.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </section>
        );
      })}
      <small>
        同一岗位、同一时刻合为一组，未关联的邮件分开统计。预约、待核对和已逾期事项见近期安排。
      </small>
    </div>
  );
}
