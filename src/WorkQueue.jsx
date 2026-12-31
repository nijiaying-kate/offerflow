import { candidate, needsReceipt } from "./lifecycle";
import { useEffect, useMemo, useRef, useState } from "react";
import { buckets, workQueue } from "./queueRules";
import { safeUrl, upsert } from "./model";
import { officialLink } from "./directChannels";
import "./workQueue.css";
export default function WorkQueue({
  state,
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
  async function defer(job, later) {
    try {
      await mutate((s) => {
        const current = s.jobs.find((j) => j.id === job.id);
        if (
          !current ||
          current.updated_at !== job.updated_at ||
          !candidate(current) ||
          needsReceipt(current)
        )
          throw Error("岗位已更新，请重新核对");
        return upsert(s, "jobs", {
          ...current,
          desk: { ...current.desk, later },
        });
      });
      notify(
        later ? "已移至暂缓，截止提醒仍保留" : "已恢复，按当前条件重新归类",
      );
    } catch (e) {
      notify(e.message, true);
    }
  }
  const hash = window.location.hash;
  const target = hash.startsWith("#plan/queue/");
  const scope = hash.split("/")[2];
  const [country, region] = useState(
    target && ["JP", "CN"].includes(scope) ? scope : "all",
  );
  const [platform, choose] = useState("");
  const [bucket, filter] = useState("");
  const [query, search] = useState("");
  const [limit, more] = useState(5);
  const all = useMemo(
    () => workQueue(state, queue, observed, clock),
    [state.jobs, state.guopinExclusions, queue, observed, clock],
  );
  useEffect(() => {
    if (target) root.current.scrollIntoView({ block: "start" });
  }, [target, hash]);
  const rows = all.filter(
    (r) =>
      (country === "all" || r.region === country) &&
      (!platform || r.source === platform) &&
      [r.job.company, r.job.role, r.job.location, r.source]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const active = rows.filter((r) => !["暂缓", "不考虑"].includes(r.bucket));
  const shown = bucket ? rows.filter((r) => r.bucket === bucket) : active;
  const counts = new Map(
    buckets.map((k) => [k, rows.filter((r) => r.bucket === k).length]),
  );
  return (
    <section
      id="work-queue"
      className="wb-box workQueue"
      aria-label="统一投递队列"
      ref={root}
    >
      <div className="wb-line">
        <h2>投递队列</h2>
        <small>按处理阶段和截止时间排序 · 本机时间</small>
      </div>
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
          {[...new Set(all.map((r) => r.source).concat(platform || []))].map(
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
            {k || "待处理"} {k ? counts.get(k) : active.length}
          </button>
        ))}
      </div>
      {shown
        .slice(0, limit)
        .map(({ job, source, page, bucket, reason, end, desk }) => {
          const link = safeUrl(officialLink(job) || job.job_link);
          const useDesk =
            desk &&
            page !== "jp-direct" &&
            bucket !== "不考虑" &&
            (!needsReceipt(job) || job.desk?.uncertain);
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
              </div>
              <div className="wqActions">
                {link && (
                  <a href={link} target="_blank" rel="noreferrer">
                    原文 ↗
                  </a>
                )}
                {!needsReceipt(job) && bucket !== "不考虑" && (
                  <button onClick={() => defer(job, bucket !== "暂缓")}>
                    {bucket === "暂缓" ? "恢复处理" : "暂缓处理"}
                  </button>
                )}
                <button onClick={() => openJob(job)}>岗位详情</button>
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
        {(query || platform || country !== "all" || bucket) && (
          <button
            onClick={() => {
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
