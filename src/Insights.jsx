import { useMemo, useState } from "react";
import { sampleRows, dimensions, patterns } from "./strategy";
import { aggregate, grouped } from "./outcomes";
import { offset } from "./daily";
const pct = (n, d) => (d ? Math.round((1000 * n) / d) / 10 + "%" : "—");
function Rate({ n, total }) {
  return (
    <td>
      <b>{pct(n, total)}</b>
      <small>
        {n} / {total}
      </small>
      <span className="rateTrack">
        <span style={{ width: total ? (100 * n) / total + "%" : 0 }} />
      </span>
    </td>
  );
}
function summary(rows, older, week, end, backlog) {
  const current = aggregate(rows),
    prior = aggregate(older);
  const delta = current.total - prior.total;
  const advice = [];
  if (backlog)
    advice.push(
      "优先跟进 " + backlog + " 个已等待两周的岗位，核对邮箱后再联系。",
    );
  if (current.interviews)
    advice.push("按已进入面试的岗位整理高频问题，复盘项目证据。");
  const best = grouped([...older, ...rows], "source")
    .filter((g) => g.total >= 5 && g.interviews)
    .sort((a, b) => b.interviews / b.total - a.interviews / a.total)[0];
  if (best)
    advice.push(
      "近两周 " +
        best.title +
        " 的 " +
        best.total +
        " 个独立岗位中有 " +
        best.interviews +
        " 个进入面试。优先复查这个渠道的新岗位。",
    );
  if (!current.total)
    advice.push("从优先投递队列选出符合条件的岗位，先核实截止日期。");
  else if (!current.replies)
    advice.push(
      "本周投递还没有记录到回复。先核对邮件关联，给新投递留出反馈时间。",
    );
  if (rows.some((r) => !r.version))
    advice.push("下次投递时保留实际简历版本，方便比较效果。");
  if (!advice.length)
    advice.push("对照已有回复的岗位要求，调整下一批简历中的项目顺序。");
  return [
    week +
      " 至 " +
      end +
      " 首次投递了 " +
      current.total +
      " 个独立岗位，与上周相比" +
      (delta
        ? (delta > 0 ? "增加 " : "减少 ") + Math.abs(delta) + " 个"
        : "持平") +
      "。这些岗位目前有 " +
      current.replies +
      " 个收到回复、" +
      current.interviews +
      " 个进入面试、" +
      current.offers +
      " 个获得 Offer。",
    ...advice.slice(0, 3),
  ];
}
export default function Insights({ state, reminders, week, openJob, weekly }) {
  const [field, choose] = useState("source"),
    [period, range] = useState("all"),
    [selected, select] = useState(null);
  const [unique, setUnique] = useState(true);
  const [windowDays, windowSize] = useState(0);
  const { history: rows, day, overdue } = reminders;
  const end = offset(week, 6),
    start = offset(week, -7);
  const distinct = useMemo(
    () => sampleRows(rows, state.sameJobPairs, true),
    [rows, state.sameJobPairs],
  );
  const training = useMemo(
    () => sampleRows(rows, state.sameJobPairs, true, 30, day),
    [rows, state.sameJobPairs, day],
  );
  const comparable = useMemo(
    () =>
      !windowDays && unique
        ? distinct
        : windowDays === 30 && unique ? training : sampleRows(rows, state.sameJobPairs, unique, windowDays, day),
    [rows, state.sameJobPairs, unique, windowDays, day, distinct, training],
  );
  const signals = useMemo(() => patterns(training), [training]);
  const [report, ...advice] = useMemo(() => summary(
    distinct.filter(r => r.day >= week && r.day <= end),
    distinct.filter(r => r.day >= start && r.day < week),
    week,
    end,
    overdue.length,
  ), [distinct, week, start, end, overdue.length]);
  const sample = useMemo(() => {
    if (period === "all") return comparable;
    const from = period === "week" ? week : offset(end, -27);
    return comparable.filter(r => r.day >= from && r.day <= end);
  }, [period, comparable, week, end]);
  const groups = useMemo(() => grouped(sample, field), [sample, field]);
  const [limit, more] = useState(10);
  const selectedGroup = groups.find((g) => g.key === selected);
  const total = useMemo(() => aggregate(sample), [sample]);
  return (
    <div className="p2 analysisPanel">
      {weekly && (
        <article className="p2note">
          <strong>本周自动小结</strong>
          <p>{report}</p>
          <b>下周建议</b>
          <ul>
            {advice.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
          <small>
            按独立岗位首次投递周统计结果，跨周重复投递只计入首次所在周，跟进提醒按今天计算。仅在本机生成，保留手写周报。
          </small>
        </article>
      )}
      <details>
        <summary>投递效果分析 · 平台、方向与简历版本</summary>
        <p>
          累计投递 {rows.length} 次 · 去重后 {distinct.length}{" "}
          个岗位。独立岗位数只合并已确认的同岗记录。可在岗位详情的「同公司与关联岗位」中关联后标记。
        </p>
        <div className="p2row">
          <label>
            <input
              type="checkbox"
              checked={unique}
              onChange={(e) => {
                setUnique(e.target.checked);
                select(null);
              }}
            />
            按岗位去重
          </label>
          <select
            aria-label="结果观察期"
            value={windowDays}
            onChange={(e) => {
              windowSize(Number(e.target.value));
              select(null);
            }}
          >
            <option value={0}>截至目前</option>
            {[7, 14, 30].map((n) => (
              <option value={n} key={n}>
                投递后前 {n} 天
              </option>
            ))}
          </select>
          <select
            aria-label="分析维度"
            value={field}
            onChange={(e) => {
              choose(e.target.value);
              select(null);
              more(10);
            }}
          >
            <option value="source">招聘平台</option>
            <option value="direction">岗位方向</option>
            <option value="employer">企业类型</option>
            <option value="version">简历版本</option>
          </select>
          <select
            aria-label="投递时间范围"
            value={period}
            onChange={(e) => {
              range(e.target.value);
              select(null);
            }}
          >
            <option value="all">全部投递</option>
            <option value="week">所选周</option>
            <option value="month">截至所选周末的 28 天</option>
          </select>
        </div>
        {!!windowDays && (
          <p>
            只比较已满 {windowDays}{" "}
            天的岗位，按投递当天起算。无日期的结果不计入，跨平台关联使用最早已知投递日。
          </p>
        )}
        <div className="insightTable">
          <table>
            <thead>
              <tr>
                <th>分组</th>
                <th>投递</th>
                <th>回复率</th>
                <th>面试率</th>
                <th>Offer 率</th>
              </tr>
            </thead>
            <tbody>
              {[
                { ...total, key: null, title: "合计" },
                ...groups.slice(0, limit),
              ].map((g) => (
                <tr key={g.key === null ? "overall" : "g" + g.key}>
                  <td>
                    {g.key === null ? (
                      g.title
                    ) : (
                      <button
                        aria-pressed={g.key === selected}
                        onClick={() =>
                          select(g.key === selected ? null : g.key)
                        }
                      >
                        {g.title}
                        {g.updated && (
                          <small>{new Date(g.updated).toLocaleString()}</small>
                        )}
                      </button>
                    )}
                  </td>
                  <td>{g.total}</td>
                  <Rate n={g.replies} total={g.total} />
                  <Rate n={g.interviews} total={g.total} />
                  <Rate n={g.offers} total={g.total} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {groups.length > limit && (
          <button onClick={() => more(limit + 20)}>展开更多分组</button>
        )}
        {selectedGroup && (
          <div className="p2list">
            {selectedGroup.items
              .flatMap((x) => x.members)
              .map(({ job, day, reply, interview, offer }) => (
                <button key={job.id} onClick={() => openJob(job)}>
                  {job.company} · {job.role}
                  <small>
                    {job.source || "手动添加"} · {day || "日期未知"} ·{" "}
                    {[reply && "已回复", interview && "面试", offer && "Offer"]
                      .filter(Boolean)
                      .join(" / ") || "暂无回复记录"}
                  </small>
                </button>
              ))}
          </div>
        )}
        <article className="p2note">
          <strong>下一批投递参考 · 前 30 天表现</strong>
          {Object.entries(dimensions).map(([key, label]) => {
            const best = [...signals[key].values()].sort(
              (a, b) => b.boost - a.boost || b.interviews - a.interviews,
            )[0];
            return (
              <p key={key}>
                {label} ·{" "}
                {best
                  ? best.title +
                    "，" +
                    best.total +
                    " 次投递、" +
                    best.interviews +
                    " 次面试、" +
                    best.offers +
                    " 个 Offer。" +
                    (best.boost > 0
                      ? "优先检查同类新岗位。"
                      : "先复查要求和简历证据。")
                  : "同类成熟样本不足 5 条，暂不调整。"}{" "}
              </p>
            );
          })}
          <small>
            此建议独立于上方筛选，基于已满 30
            天的去重记录。企业类型可在编辑岗位中填写。
          </small>
        </article>
        <p>
          按有投递依据的岗位计数，含归档记录。每项比率的分母均为该组投递数。日期未知的岗位仅计入全部投递。点击分组查看依据。
        </p>
        <small>
          回复依据为已关联的面试、测评、回复请求、明确结果邮件或流程状态，自动回执不计入。面试和
          Offer
          按实际记录的阶段计算。简历只按投递台留档或手动确认的快照归类。样本少或反馈尚未到齐时，请谨慎比较。
        </small>
      </details>
    </div>
  );
}
