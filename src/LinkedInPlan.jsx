import { useState } from "react";
export default function LinkedInPlan({ plan, change, disabled }) {
  const [term, setTerm] = useState("");
  const edit = (changes) => change({ ...plan, ...changes });
  function select(label, key, options) {
    return (
      <label>
        {label}
        <select
          value={plan[key]}
          onChange={(e) =>
            edit({
              [key]:
                typeof plan[key] === "number"
                  ? Number(e.target.value)
                  : e.target.value,
            })
          }
        >
          {options.map(([v, title]) => (
            <option key={v} value={v}>
              {title}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <fieldset className="li-plan" disabled={disabled}>
      <div className="li-bar">
        <b>{plan.country === "JP" ? "日本" : "中国"} · 关键词组</b>
        <span>每组单独搜索，修改后保存在本浏览器</span>
      </div>
      <div className="li-chips">
        {plan.groups.map(({ term, enabled }, i) => (
          <span key={term}>
            <button
              aria-pressed={enabled}
              onClick={() =>
                edit({
                  groups: plan.groups.map((g, k) =>
                    i === k ? { ...g, enabled: !enabled } : g,
                  ),
                })
              }
            >
              {enabled ? "✓ " : ""}
              {term}
            </button>
            <button
              aria-label={"移除 " + term}
              onClick={() =>
                edit({ groups: plan.groups.filter((_, k) => i !== k) })
              }
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (term.trim() && !plan.groups.some((g) => g.term === term.trim())) {
            edit({
              groups: [...plan.groups, { term: term.trim(), enabled: true }],
            });
            setTerm("");
          }
        }}
      >
        <input
          placeholder="新增关键词"
          maxLength={120}
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
        <button disabled={!term.trim() || plan.groups.length >= 30}>
          ＋ 添加
        </button>
      </form>
      <div className="li-options">
        {select("发布时间", "days", [
          [1, "24 小时"],
          [3, "3 天"],
          [7, "7 天"],
          [30, "30 天"],
        ])}
        {select("每组上限", "limit", [
          [25, 25],
          [50, 50],
          [100, 100],
        ])}
        {select("职位类型", "type", [
          ["", "不限"],
          ["F", "全职"],
          ["I", "实习"],
          ["C", "合同"],
        ])}
        {select("工作形式", "work", [
          ["", "不限"],
          ["1", "现场"],
          ["2", "远程"],
          ["3", "混合"],
        ])}
        {select("经验", "level", [
          ["", "不限"],
          ["1", "实习"],
          ["2", "初级"],
          ["3", "助理"],
          ["4", "中高级"],
        ])}
        <label>
          <input
            type="checkbox"
            checked={plan.easy}
            onChange={(e) => edit({ easy: e.target.checked })}
          />{" "}
          仅 Easy Apply
        </label>
      </div>
      <div className="li-options">
        {[
          ["exclude", "排除职位词"],
          ["companies", "排除公司"],
        ].map(([key, label]) => (
          <label key={key}>
            {label}{" "}
            <input
              placeholder="逗号分隔"
              value={plan[key]}
              onChange={(e) => edit({ [key]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <small>
        搜索新岗位按发布时间筛选，完整搜索不限日期。两者均按 ID
        去重，跳过已保存完整资料的职位。仅向 LinkedIn 发送搜索条件。
      </small>
    </fieldset>
  );
}
