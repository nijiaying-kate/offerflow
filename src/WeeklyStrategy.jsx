import ReturnReview from "./ReturnReview";
import { expression } from "./allocation";
import { useState } from "react";
import { dateKey } from "./model";
import { Panel } from "./Assist";
import { grouped, aggregate } from "./outcomes";
import { sampleRows } from "./strategy";
import { offset } from "./daily";
import { skillsIn } from "./positioning";
import { postingOf } from "./jobPacket";
import { records } from "./knowledge";
const dimensions = {
  source: "平台",
  direction: "岗位方向",
  version: "简历版本",
  expression: "材料表达重点",
};
export function weeklyPlan(state, history, day, week) {
  const start = offset(day, -119);
  const sample = sampleRows(history, state.sameJobPairs, true, 30, day).filter(
    (r) => r.day >= start,
  );
  const current = sampleRows(history, state.sameJobPairs, true).filter(
    (r) => r.day >= week && r.day <= day,
  );
  for (const r of sample) r.expression = expression(state, r);
  const total = aggregate(sample);
  const groups = Object.keys(dimensions).map((field) => {
    const all = grouped(sample, field);
    const eligible = all
      .filter(
        (g) =>
          g.total >= 5 &&
          g.key &&
          ![
            "未分类",
            "多方向",
            "跨平台",
            "multi-version",
            "未标记",
            "多种表达",
          ].includes(g.key),
      )
      .sort((a, b) => b.interviews / b.total - a.interviews / a.total);
    const [a, b] = eligible;
    return {
      field,
      all,
      lead: b && a.interviews / a.total > b.interviews / b.total ? a : null,
    };
  });
  const counts = new Map();
  for (const r of current)
    for (const k of skillsIn(postingOf(r.job)))
      counts.set(k, (counts.get(k) || 0) + 1);
  const known = new Set(
    skillsIn(
      records(state, { local: true })
        .filter((r) => ["简历", "素材", "事实"].includes(r.kind))
        .map((r) => r.body)
        .join("\n"),
    ),
  );
  const gaps = [...counts]
    .filter(([k, n]) => n >= 2 && !known.has(k))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);
  const rejected = sample.filter((r) =>
    r.members.some((m) =>
      m.job.events.some(
        (e) =>
          e.status === "rejected" &&
          dateKey(new Date(e.at)) >= m.day &&
          dateKey(new Date(e.at)) < offset(r.day, 30),
      ),
    ),
  );
  const after = rejected.filter((r) => r.interview).length;
  const actions = [];
  if (gaps.length)
    actions.push([
      "核对 " + gaps[0][0] + " 经历，补充可验证的项目证据",
      "materials",
    ]);
  if (after > 0)
    actions.push([
      "复盘面试后未通过的 " + after + " 个岗位，练一次贡献追问",
      "interview",
    ]);
  if (rejected.length > after)
    actions.push([
      "对照 " +
        (rejected.length - after) +
        " 个未记录面试即被拒的岗位，检查资格与简历开头",
      "resumes",
    ]);
  for (const { field, lead } of groups)
    if (lead)
      actions.push([
        "复查" +
          dimensions[field] +
          "「" +
          lead.title +
          "」的面试案例，再选一组相似岗位验证",
        ["expression", "version"].includes(field) ? "resumes" : "tracker",
      ]);
  if (!actions.length)
    actions.push([
      current.length
        ? "核对本周投递的简历版本与回信记录"
        : "选出三条目标岗位，逐项核对资格和截止日",
      "tracker",
    ]);
  if (actions.length < 3)
    actions.push(["用目标 JD 检查一版简历的关键词和成果证据", "resumes"]);
  return {
    current,
    total,
    groups,
    gaps,
    after,
    rejected: rejected.length,
    actions,
  };
}
function Review({ state, history, day, week, mutate, notify, navigate }) {
  const plan = weeklyPlan(state, history, day, week);
  const { current, total, groups, gaps, rejected, after, actions } = plan;
  const next = offset(week, 7);
  const [pending, mark] = useState(null);
  async function check(title, on) {
    mark({ title, on });
    try {
      await mutate((s) => {
        const list = (s.weeklyActions || []).filter(
          (r) => r.week !== next || r.title !== title,
        );
        return {
          ...s,
          weeklyActions: on ? [...list, { title, week: next }] : list,
        };
      });
    } catch (e) {
      notify(e.message, true);
    } finally {
      mark(null);
    }
  }
  return (
    <>
      <strong>
        本周新增 {current.length} 个独立投递 · 下周从 {next} 开始
      </strong>
      {actions.map(([title, to]) => (
        <div key={title} className="assistRow">
          <label>
            <input
              type="checkbox"
              disabled={!!pending}
              checked={
                pending?.title === title
                  ? pending.on
                  : !!state.weeklyActions?.some(
                      (r) => r.week === next && r.title === title,
                    )
              }
              onChange={(e) => check(title, e.target.checked)}
            />{" "}
            {title}
          </label>
          <button type="button" onClick={() => navigate(to)}>
            前往
          </button>
        </div>
      ))}
      <small>
        勾选只记录完成情况。以下汇总按已确认的同岗关系去重，不改变偏好、岗位状态和排序。
      </small>
      <ReturnReview {...{ state, history, day, week, mutate, notify, plan }} />
      {!!gaps.length && (
        <div>
          本周 JD 多次提及，个人资料暂未检出 ·{" "}
          {gaps.map(([w, n]) => w + " × " + n).join("、")}
        </div>
      )}
      <details>
        <summary>
          依据 · 满 30 天的样本 {total.total} 个，面试 {total.interviews} 个
        </summary>
        <p>
          统计距今 30 至 119 天的投递，观察首次投递起 30 天内的记录。回复{" "}
          {total.replies} · 面试 {total.interviews} · Offer {total.offers} ·
          明确拒绝 {rejected}（其中有面试记录 {after}）。无记录不视作拒绝。
        </p>
        <small>
          同维度至少两组各满 5 个才比较面试比例。仅供回看，无法据此判断因果。
        </small>
        {groups.map(({ field, all, lead }) => (
          <details key={field}>
            <summary>
              {dimensions[field]} ·{" "}
              {lead ? "可复查 " + lead.title : "暂无明确差异或样本不足"}
            </summary>
            {all.map((g) => (
              <p key={g.key}>
                {g.title} · 投递 {g.total} · 回复 {g.replies} · 面试{" "}
                {g.interviews}（{Math.round((g.interviews * 100) / g.total)}%）
                · Offer {g.offers}
              </p>
            ))}
          </details>
        ))}
      </details>
    </>
  );
}
export default function WeeklyStrategy(props) {
  return (
    <Panel label="本周复盘与下周建议">
      <Review {...props} />
    </Panel>
  );
}
