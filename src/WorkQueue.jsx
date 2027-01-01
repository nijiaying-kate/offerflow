import {createPortal} from "react-dom";
import Copilot from "./Copilot";
import { PlatformActions } from "./PlatformActions";
import { patterns, rankQueue, sampleRows } from "./strategy";
import {FocusList} from "./DecisionTools";
import {relationships} from "./relations";
import { adviceLabels } from "./jobPacket";
import { useEffect, useMemo, useRef, useState } from "react";
import { buckets, workQueue } from "./queueRules";
import { safeUrl } from "./model";
import { officialLink } from "./directChannels";
import "./workQueue.css";
export default function WorkQueue({
  state,focus,
  queue,
  observed,
  clock,
  navigate,
  openJob,
  start,
  mutate,
  notify,
  children,
}) {
  const root = useRef(null);
  const hash = window.location.hash;
  const target = hash.startsWith("#plan/queue/");
  const scope = hash.split("/")[2];
  const [country, region] = useState(
    target && ["JP", "CN"].includes(scope) ? scope : "all",
  );
  const [briefing,share]=useState(null);
  const [favorites, star] = useState(false);
  const [platform, choose] = useState("");
  const [bucket, filter] = useState("");
  const [query, search] = useState("");
  const [limit, more] = useState(5);
  const { history, facts } = focus;
  const day = clock.slice(0, 10);
  const related = useMemo(
    () => relationships(state, observed, facts),
    [state.jobs, state.jobPairs, state.sameJobPairs, observed, facts],
  );
  const [personal,usePersonal]=useState(true);
  const base = useMemo(
    () => workQueue(state, queue, observed, clock, facts),
    [state.jobs, state.guopinExclusions, queue, observed, clock, facts],
  );
  const signals = useMemo(
    () => personal ? patterns(sampleRows(history, state.sameJobPairs, true, 30, day)) : null,
    [personal, history, state.sameJobPairs, day],
  );
  const all = useMemo(() => rankQueue(base, signals, day, state.memory), [base, signals, day, state.memory]);
  useEffect(() => {
    if (target) {
      const drawer = root.current.closest("details");
      if (drawer) drawer.open = true;
      root.current.scrollIntoView({ block: "start" });
    }
  }, [target, hash]);
  const sources = useMemo(() => [...new Set(all.map(r => r.source).concat(platform || []))], [all, platform]);
  const { counts, shown, active } = useMemo(() => {
    const term = query.trim().toLowerCase();
    const counts = new Map(buckets.map(k => [k, 0]));
    const shown = [];
    let active = 0;
    for (const row of all) {
      const { job, source, region, bucket: key } = row;
      if (favorites && !job.local_favorite && !job.direct_favorite) continue;
      if (country !== "all" && region !== country) continue;
      if (platform && source !== platform) continue;
      if (term && ![job.company, job.role, job.location, source].join(" ").toLowerCase().includes(term)) continue;
      counts.set(key, counts.get(key) + 1);
      const pending = key !== "暂缓" && key !== "不考虑";
      if (pending) active++;
      if (bucket ? key === bucket : pending) shown.push(row);
    }
    return { counts, shown, active };
  }, [all, favorites, country, platform, query, bucket]);
  return (
    <section
      id="work-queue"
      className="wb-box workQueue"
      aria-label="统一投递队列"
      ref={root}
    >
      {focus?.assistant&&createPortal(<Copilot {...{focus,ranked:all,state,observed,clock,navigate,openJob,mutate,related,notify,briefing}}/>,focus.assistant)}
      {focus&&<FocusList {...{focus,clock,openJob,state,observed,mutate,notify,share}} ranked={all}/>}
      <div className="wb-line">
        <h2>投递队列</h2>
        <label><input type="checkbox" checked={favorites} onChange={e=>star(e.target.checked)}/>仅本地收藏</label>
        <label><input type="checkbox" checked={personal} onChange={e=>usePersonal(e.target.checked)}/>个性化排序</label>
      </div>
      <details className="p3 rankingNote"><summary>排序依据</summary><p>先保留投递阶段、平台限制与紧急截止顺序。同阶段结合匹配、准备工作量、历史表现和已启用的求职偏好排序。偏好最多加 10 分，避开词减 12 分，仍保留所有岗位。历史依据为已满 30 天的去重岗位在前 30 天的面试和 Offer 记录。同类至少 5 个岗位才参与，最多调整 10 分，分数仅用于排序。关闭可按原截止日期排序。</p></details>
      <div className="wqFilters" onChange={() => more(5)}>
        <input
          type="search"
          aria-label="搜索投递队列"
          placeholder="搜索公司、岗位或地点"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="投递地区"
          value={country}
          onChange={(e) => region(e.target.value)}
        >
          <option value="all">全部地区</option>
          <option value="JP">日本</option>
          <option value="CN">中国</option>
        </select>
        <select
          aria-label="投递来源"
          value={platform}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">全部来源</option>
          {sources.map(
            (name) => (
              <option key={name}>{name}</option>
            ),
          )}
        </select>
      </div>
      <div className="wb-tabs">
        {["", ...buckets].map((k) => (
          <button
            key={k}
            aria-pressed={bucket === k}
            onClick={() => {
              filter(k);
              more(5);
            }}
          >
            {k || "待处理"} {k ? counts.get(k) : active}
          </button>
        ))}
      </div>
      {shown
        .slice(0, limit)
        .map(({ job, source, page, bucket, reason, end, desk,signals,effort,history,match,preference }) => {
          const duplicate=related.warning(job);
          const link = safeUrl(officialLink(job) || job.job_link);
          const useDesk =
            desk &&
            page !== "jp-direct" &&
            bucket !== "不考虑" &&
            (!facts.get(job).receipt || job.desk?.uncertain);
          return (
            <article key={job.id} className="wqItem">
              <div>
                <strong>
                  {job.company} · {job.role}
                </strong>
                <small>
                  {source} ·{" "}
                  {end ? end.replace("T", " ") + " 截止" : "截止时间未注明"}
                </small>
              </div>
              <div>
                <b>{bucket}</b>
                <small>{reason}</small>
                {!!preference?.reasons.length && <small>偏好 {preference.points > 0 ? "+" : ""}{preference.points} · {preference.reasons.join(" / ")}</small>}
                {effort&&<small>{effort} · 匹配加权 {match} · 历史加权 {history}</small>}
                {signals?.map((x,i)=><small key={i}>{x.key} · {x.total} 投递 / {x.interviews} 面试 / {x.offers} Offer</small>)}
                {duplicate&&<small className="p2warn">{duplicate} · 请核对岗位详情</small>}
                {job.journey?.ai?.recommendation && !["暂缓","不考虑"].includes(bucket) && (
                  <small>AI · {adviceLabels[job.journey.ai.recommendation]}</small>
                )}
              </div>
              <div className="wqActions">
                {link && (
                  <a href={link} target="_blank" rel="noreferrer">
                    原文 ↗
                  </a>
                )}
                <PlatformActions {...{job, bucket, mutate, notify, openJob}} />
                {useDesk ? (
                  <button onClick={() => start(desk)}>进入处理</button>
                ) : (
                  page && (
                    <button
                      onClick={() =>
                        navigate(page + "/queue/" + encodeURIComponent(job.id))
                      }
                    >
                      打开{source}
                    </button>
                  )
                )}
              </div>
            </article>
          );
        })}
      {!shown.length && (
        <p>
          当前条件下没有岗位。
          {all.length
            ? "可切换阶段或清除筛选。"
            : "从招聘平台添加岗位后，会在这里按阶段整理。"}
        </p>
      )}
      <div className="wb-line wqMore">
        {shown.length > limit && (
          <button onClick={() => more(limit + 15)}>
            再看 {Math.min(15, shown.length - limit)} 个
          </button>
        )}
        {(favorites || query || platform || country !== "all" || bucket) && (
          <button
            onClick={() => {
              star(false);
              search("");
              choose("");
              region("all");
              filter("");
              more(5);
            }}
          >
            清除筛选
          </button>
        )}
        <button onClick={() => navigate("applications")}>前往招聘平台 →</button>
      </div>
      {children}
    </section>
  );
}
