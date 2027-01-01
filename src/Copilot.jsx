import { useEffect, useMemo, useRef, useState } from "react";
import { Sparkles, ArrowUp } from "lucide-react";
import {
  blocked,
  constraints,
  dailyDigest,
  intentOf,
  matchingRows,
  prompts,
  safeIntent,
  saveBatchFit,
} from "./planner";
import { TaskCenter } from "./TaskCenter";
import { contextFor } from "./knowledge";
import { dispatchAgent, handoff } from "./agentWork";
import { adviceLabels, postingOf } from "./jobPacket";
import { jobFacts, localTime, pastCutoff } from "./lifecycle";
import { stamp, goals } from "./conductor";
import { sameData } from "./model";
import { recordReuse } from "./taskMeter";
import { GoalEditor } from "./PlanningTools";
import { readGoal } from "./advance";

const openRow = (r, focus, openJob) =>
  r.mail ? focus.show(r.mail) : openJob(r.job);
function Briefing({ focus, briefing, openJob, report }) {
  const actions = briefing||[];
  return (
    <>
      {report.conflicts.map(([a, b], i) => (
        <p key={i}>
          日程冲突 · {a.title} {a.at} / {b.title} {b.at}
        </p>
      ))}
      {actions.slice(0, 5).map(({ row, label, title }, i) => (
        <button
          className="ofAction"
          key={i}
          onClick={() => openRow(row, focus, openJob)}
        >
          <strong>
            {row.at?.replace("T", " ") ||
              ["优先", "接着", "随后", "稍后", "最后"][i]}{" "}
            · {label}
          </strong>{" "}
          {title} ›
        </button>
      ))}
      {!actions.length && <p>暂无待处理事项，可以去招聘平台看看。</p>}
      {actions.length > 0 && (
        <button
          className="ofPrimary"
          onClick={() => openRow(actions[0].row, focus, openJob)}
        >
          开始今天的计划
        </button>
      )}
    </>
  );
}
export default function Copilot({
  focus,
  ranked,
  state,
  observed,
  clock,
  navigate,
  openJob,
  mutate,
  related,notify,briefing,
}) {
  const [proposal,propose]=useState(null)
  const [text, write] = useState(""),
    [plan, set] = useState(null),
    [selected, pick] = useState([]),
    [busy, wait] = useState(false),
    [msg, say] = useState(""),
    [limit, more] = useState(6);
  const active = useRef(null),
    live = useRef();
  live.current = { state, ranked, observed };
  useEffect(() => () => active.current?.abort(), []);
  const report = useMemo(
    () => dailyDigest(focus.rows, ranked, clock, focus.upcoming),
    [focus.rows, ranked, clock, focus.upcoming],
  );
  const base = localStorage.getItem("journeyBase") || "";
  function present(p) {
    propose(null);
    set(safeIntent(p));
    say("");
    more(6);
    pick([]);
  }
  function ask(q) {
    const suggested=readGoal(q,clock.slice(0,10))
    if(suggested){set(null); propose(suggested);return}
    const p = intentOf(q, state.jobs);
    if (/这些|这三|其中|刚才/.test(q) && plan) {
      p.query = p.query || plan.query;
      p.market = p.market || plan.market;
    }
    present(p);
  }
  function go(job, goal) {
    openJob(job);
    window.dispatchEvent(
      new CustomEvent("offerflow-plan", {
        detail: { goal, language: plan.language, focus: plan.focus },
      }),
    );
  }
  async function run(fn) {
    if (active.current) return;
    const c = new AbortController();
    active.current = c;
    wait(true);
    say("");
    try {
      await fn(c.signal);
    } catch (e) {
      say(e.name === "AbortError" ? "已停止，完成的评估已保留。" : e.message);
    } finally {
      wait(false);
      active.current = null;
    }
  }
  const rows = useMemo(() => {
    if (
      !plan ||
      !["compare", "apply", "resume", "research", "practice"].includes(
        plan.intent,
      )
    )
      return [];
    let pool = ranked;
    if (plan.intent === "practice" || plan.intent === "research") {
      const ids = new Set(pool.map((r) => r.job.id));
      const invites = new Set(
        focus.rows
          .filter((r) => r.kind === "interview" && r.job)
          .map((r) => r.job.id),
      );
      pool = [
        ...state.jobs
          .filter(
            (j) =>
              !ids.has(j.id) &&
              !j.is_archived &&
              !["offer", "abandoned", "rejected"].includes(j.status),
          )
          .map((job) => ({
            job,
            source: job.source,
            region:
              job.direct_country ||
              job.linkedin_country ||
              (job.r_agent ? "JP" : ""),
            bucket: "已有记录",
            reason: "使用投递记录",
          })),
        ...pool,
      ].sort(
        (a, b) => Number(invites.has(b.job.id)) - Number(invites.has(a.job.id)),
      );
    }
    return matchingRows(pool, plan, state.sameJobPairs);
  }, [ranked, plan, state, focus.rows]);
  const compared = useMemo(
    () =>
      rows.slice(0, limit).map((row) => {
        const j = row.job;
        const { profile, refs } = contextFor(state, base, j);
        const terms = [...new Set(refs.flatMap((x) => x.hits))].slice(0, 6);
        const info = jobFacts(j, observed.get(j.r_agent?.platform_id));
        const warning = related.warning(j);
        const unavailable =
          blocked(row) ||
          !info.pending ||
          !postingOf(j).trim() ||
          !profile ||
          warning === "相似岗位已有投递记录";
        return {
          ...row,
          profile,
          terms,
          warning,
          unavailable,
          requirements: constraints(row),
        };
      }),
    [rows, limit, state, observed, related, base],
  );
  const recommended = compared
    .filter(
      (r) =>
        !r.unavailable &&
        r.terms.length &&
        r.bucket !== "需要核实" &&
        r.job.journey?.ai?.recommendation !== "pass",
    )
    .slice(0, 6);
  const chosen = compared.filter(
    (r) => selected.includes(r.job.id) && !r.unavailable,
  );
  async function batch(signal) {
    let count = 0,
      reused = 0;
    for (const row of chosen) {
      const j = row.job;
      const check = (s) => {
        signal.throwIfAborted();
        const current = s.jobs.find((x) => x.id === j.id);
        const obs = live.current.observed.get(j.r_agent?.platform_id);
        const info = current && jobFacts(current, obs);
        if (
          !current ||
          !sameData(current, j) ||
          !info.pending ||
          pastCutoff(info.end, localTime(Date.now())) ||
          !live.current.ranked.some((r) => r.job.id === j.id && !blocked(r)) ||
          row.profile !== contextFor(s, base, current).profile
        )
          throw Error("岗位或授权资料已更新，批量分析已暂停。");
        return obs;
      };
      check(live.current.state);
      const ai = j.journey?.ai || {};
      const input = handoff("fit", {
        post: {
          company: j.company,
          role: j.role,
          jd: postingOf(j).slice(0, 18000),
        },
        ai,
        profile: row.profile,
      });
      const key = await stamp(["fit", input, null]);
      if (ai.inputs?.fit === key && ai.evidence && ai.decision) {
        reused++;
        await recordReuse("fit");
        continue;
      }
      say(
        "正在评估 " +
          j.company +
          " · " +
          (count + reused + 1) +
          "/" +
          chosen.length,
      );
      const patch = await dispatchAgent("fit", input, signal);
      await mutate((s) => saveBatchFit(s, j, patch, key, check(s)));
      count++;
    }
    say("完成 " + count + " 个新评估，复用 " + reused + " 个。");
  }
  return (
    <section className="ofPilot" aria-label="主控助手">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) ask(text.trim() || prompts.today);
        }}
      >
        <Sparkles size={18} />
        <input
          aria-label="告诉主控你的求职目标"
          maxLength={380}
          placeholder="试试「筛选日本的数据分析岗位」"
          value={text}
          disabled={busy}
          onChange={(e) => write(e.target.value)}
        />
        <button className="ofPrimary" aria-label="规划任务" disabled={busy}>
          <ArrowUp size={17} />
        </button>
      </form>
      <div className="ofBar">
        <button disabled={busy} onClick={() => ask(prompts.today)}>
          今日简报 · 48 小时内 {report.due.length} 个截止 ·{" "}
          {report.interviews.length} 场面试 · {report.replies} 封待回复 ·
          今日新增 {report.recent.length}
        </button>
        {report.conflicts.length > 0 && (
          <strong>{report.conflicts.length} 处冲突</strong>
        )}
        <button disabled={busy} onClick={() => present({ intent: "compare" })}>
          比较岗位
        </button>
        <button disabled={busy} onClick={() => present({ intent: "resume" })}>
          定制材料
        </button>
        <button disabled={busy} onClick={() => present({ intent: "practice" })}>
          面试练习
        </button>
        <button disabled={busy} onClick={() => navigate("materials/memory")}>
          求职记忆
        </button>
      </div>
      {proposal&&<GoalEditor key={JSON.stringify(proposal)} {...{proposal,state,mutate,notify}} close={()=>propose(null)}/>}
      {plan && (
        <div className="ofResponse">
          <div className="ofBar">
            <strong>{prompts[plan.intent] || "暂未识别任务"}</strong>
            <button
              disabled={busy}
              onClick={() => {
                set(null);
                say("");
              }}
            >
              收起建议
            </button>
          </div>
          {plan.intent === "today" && (
            <Briefing {...{ focus, briefing, openJob, report }} />
          )}
          {plan.intent === "unknown" && (
            <p>
              可以让我筛选职位、定制简历、调研企业、准备面试或安排今天的任务。不会代替你提交申请或发信。
            </p>
          )}
          {plan.intent === "memory" && (
            <button onClick={() => navigate("materials/memory")}>
              查看待确认记忆
            </button>
          )}
          {plan.intent === "review" && (
            <button onClick={() => navigate("daily")}>打开投递与复盘</button>
          )}
          {["compare", "resume", "practice", "apply", "research"].includes(
            plan.intent,
          ) && (
            <>
              <div className="ofBar">
                <input
                  aria-label="比较关键词"
                  value={plan.query}
                  disabled={busy}
                  placeholder="岗位、城市或公司"
                  onChange={(e) => {
                    set({ ...plan, query: e.target.value });
                    pick([]);
                  }}
                />
                <select
                  aria-label="比较地区"
                  value={plan.market}
                  disabled={busy}
                  onChange={(e) => {
                    set({ ...plan, market: e.target.value });
                    pick([]);
                  }}
                >
                  <option value="">所有地区</option>
                  <option value="JP">日本</option>
                  <option value="CN">中国</option>
                </select>
                <small>
                  {rows.length} 个岗位 {plan.language} {plan.focus}
                </small>
              </div>
              <p>
                按队列优先级展示，保留平台限制和截止日。关键词仅表示命中个人资料，硬性条件请核实原文。
              </p>
              {!compared.length && (
                <p>没有符合条件的岗位，请调整关键词或地区。</p>
              )}
              {plan.intent === "compare" && recommended.length > 0 && (
                <button
                  disabled={busy}
                  onClick={() => pick(recommended.map((r) => r.job.id))}
                >
                  勾选有证据且无需先核实的岗位 · {recommended.length}
                </button>
              )}
              {compared.map((r) => {
                const j = r.job,
                  ai = j.journey?.ai;
                return (
                  <article className="ofCompare" key={j.id}>
                    <div>
                      {plan.intent === "compare" && (
                        <input
                          type="checkbox"
                          aria-label={"选择对比 " + j.company + " " + j.role}
                          checked={selected.includes(j.id)}
                          disabled={
                            busy ||
                            r.unavailable ||
                            (!selected.includes(j.id) && chosen.length >= 6)
                          }
                          onChange={(e) =>
                            pick(
                              e.target.checked
                                ? [...selected, j.id]
                                : selected.filter((id) => id !== j.id),
                            )
                          }
                        />
                      )}
                      <b>
                        {j.company} · {j.role}
                      </b>
                      <p>
                        {r.source} · {r.end || "未标截止"} · {r.bucket}
                      </p>
                      <small>
                        {r.reason} {r.warning}
                      </small>
                    </div>
                    <div>
                      <b>{adviceLabels[ai?.recommendation] || "本地匹配"}</b> ·{" "}
                      {r.terms.join(" / ") || "暂无直接关键词"}
                      <p>
                        {ai?.strength || ai?.evidence?.slice(0, 200) || ""}{" "}
                        {ai?.risk}
                      </p>
                      {r.requirements.map((x, i) => (
                        <p key={i}>要求 · {x}</p>
                      ))}
                      {!postingOf(j).trim()
                        ? "需补充岗位原文"
                        : !r.profile
                          ? "需补充个人资料"
                          : null}
                    </div>
                    <button
                      disabled={busy}
                      onClick={() =>
                        go(j, plan.intent === "compare" ? "fit" : plan.intent)
                      }
                    >
                      {!j.journey
                        ? "打开并核对原文"
                        : goals[plan.intent] || "查看匹配"}{" "}
                      ›
                    </button>
                  </article>
                );
              })}
              {rows.length > limit && (
                <button onClick={() => more(limit + 6)}>更多岗位</button>
              )}
              {plan.intent === "compare" && (
                <>
                  <p>
                    勾选最多 6 个岗位。仅在人岗匹配时发送所选
                    JD、已有岗位摘要与对应个人资料。新评估会保存到岗位并启用对应流程。
                  </p>
                  {chosen.length > 0 && (
                    <details>
                      <summary>核对本次发送内容</summary>
                      {chosen.map(({ job: j, profile }) => (
                        <details key={j.id}>
                          <summary>
                            {j.company} · {j.role}
                          </summary>
                          <pre>
                            {[
                              postingOf(j).slice(0, 18000),
                              j.journey?.ai?.brief?.slice(0, 4000),
                              profile,
                            ].join("\n")}
                          </pre>
                        </details>
                      ))}
                    </details>
                  )}
                  <button
                    className="ofPrimary"
                    disabled={busy || !chosen.length}
                    onClick={() => run(batch)}
                  >
                    批量评估 · 最多 {chosen.length} 次调用
                  </button>
                </>
              )}
            </>
          )}
        </div>
      )}
      <div className="ofBar">
        {text.trim() && (
          <button
            disabled={busy}
            onClick={() =>
              run(async (signal) =>
                present(await dispatchAgent("intent", { text }, signal)),
              )
            }
          >
            仅发送输入给 Codex 理解 · 1 次
          </button>
        )}
        {busy && (
          <button onClick={() => active.current?.abort()}>停止任务</button>
        )}
        <span role="status">{msg}</span>
      </div>
      <TaskCenter />
    </section>
  );
}
