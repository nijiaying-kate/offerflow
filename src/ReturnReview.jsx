import { useEffect, useState } from "react";
import { liveQuery } from "dexie";
import { readPlatformUsage } from "./storage";
import { allocation, attribution } from "./allocation";
import { duration, offset } from "./daily";

function Performance({ state, history, day, week, plan }) {
  const [usage, change] = useState({});
  useEffect(() => {
    const sub = liveQuery(readPlatformUsage).subscribe({
      next: change,
      error: () => change(null),
    });
    return () => sub.unsubscribe();
  }, []);
  const { trends, channels } = attribution(
    state,
    history,
    day,
    week,
    usage || {},
  );
  return (
    <>
      <strong>最近四周 · 每周新增投递及当周事件</strong>
      {trends.map((t) => (
        <div key={t.start}>
          {t.start} · 投递 {t.total} · 回复 {t.reply} · 面试 {t.interview} ·
          Offer {t.offer}
        </div>
      ))}
      <small>
        各周按事件日期统计，同一岗位同类事件每周只计一次。回复可能来自更早的投递。
      </small>
      <strong>近 28 天投递 · 平台耗时与截至今天的反馈</strong>
      {!usage && <p>未能读取本机计时</p>}
      {channels.map((g) => (
        <div key={g.key}>
          {g.title} · {duration(g.ms)} · 投递 {g.total} · 回复 {g.replies} ·
          面试 {g.interviews} · Offer {g.offers}
        </div>
      ))}
      <small>
        只累计升级后在 OfferBloom
        内可归属平台的前台活跃时间，排除外部网站和空闲时段。—
        表示没有计时数据。近期样本仍在等待反馈。
      </small>
      <strong>
        成熟样本 · 投递 {plan.total.total} · 回复 {plan.total.replies} · 面试{" "}
        {plan.total.interviews} · Offer {plan.total.offers}
      </strong>
      <div>
        明确未通过 {plan.rejected} · 其中已有面试记录 {plan.after} · 无面试记录{" "}
        {plan.rejected - plan.after}
      </div>
    </>
  );
}
export default function ReturnReview(props) {
  const { state, week, mutate, notify, plan } = props;
  const { split, lead, reason } = allocation(plan);
  const [show, set] = useState(false);
  const next = offset(week, 7);
  const prior = state.planReview?.find((r) => r.week === week);
  const last = state.planReview?.find((r) => r.week === offset(week, -7));
  const scheduled = state.planReview?.find((r) => r.week === next);
  async function accept() {
    try {
      await mutate((s) => {
        if (s.planReview?.some((r) => r.week === next))
          throw Error("已有下周安排，请重新打开");
        return {
          ...s,
          planReview: [
            { week: next, titles: plan.actions.map(([t]) => t) },
            ...(s.planReview || []),
          ],
        };
      });
      notify("已保留下周安排");
    } catch (e) {
      notify(e.message, true);
    }
  }
  async function mark(w, title, done) {
    try {
      await mutate((s) => {
        const list = (s.weeklyActions || []).filter(
          (r) => r.week !== w || r.title !== title,
        );
        return {
          ...s,
          weeklyActions: done ? [...list, { week: w, title }] : list,
        };
      });
    } catch (e) {
      notify(e.message, true);
    }
  }
  return (
    <>
      <small>
        {reason}。建议下周将 {split[0]}% 时间用于筛选与投递，{split[1]}%
        用于材料，{split[2]}% 用于面试。
        {lead && "可优先验证 " + lead.title + " 的同类岗位。"}{" "}
        仅为时间分配建议。
      </small>
      {scheduled ? (
        <details>
          <summary>已采纳的下周安排</summary>
          {scheduled.titles.map((t) => (
            <p key={t}>{t}</p>
          ))}
        </details>
      ) : (
        <button type="button" onClick={accept}>
          保留这份下周计划
        </button>
      )}
      {[prior, last].filter(Boolean).map((p) => {
        const done = new Set(
          state.weeklyActions
            ?.filter((x) => x.week === p.week)
            .map((x) => x.title),
        );
        return (
          <details key={p.week}>
            <summary>
              {p === prior ? "本周执行" : "上周回看"} · 已完成{" "}
              {p.titles.filter((t) => done.has(t)).length}/{p.titles.length}
            </summary>
            {p.titles.map((t) => (
              <label key={t}>
                <input
                  type="checkbox"
                  checked={done.has(t)}
                  onChange={(e) => mark(p.week, t, e.target.checked)}
                />
                {t}
              </label>
            ))}
          </details>
        );
      })}
      <details onToggle={(e) => set(e.currentTarget.open)}>
        <summary>四周趋势与平台投入</summary>
        {show && (
          <div className="assistContent">
            <Performance {...props} />
          </div>
        )}
      </details>
    </>
  );
}
