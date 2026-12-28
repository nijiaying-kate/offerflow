import Review from "./GuopinReview";
import { active, rank, screeningNote } from "./guopinRank";
import React, { useEffect, useState } from "react";
import { newJob, upsert, validDate, safeUrl } from "./model";
import { stages, urgency } from "./channels";
import "./guopin.css";
const empty = {
  role: "",
  company: "",
  location: "",
  deadline: "",
  job_link: "",
  notes: "",
};
const valid = (url) =>
  /^https:\/\/(?:[\w-]+\.)*iguopin\.com\//.test(safeUrl(url));
const pending = (j) =>
  ["to_review", "to_apply", "registering", "resume_in_progress"].includes(
    j.status,
  );
const filters = {
  推荐: () => true,
  待核实: () => true,
  已排除: () => true,
  事业单位: () => true,
  全部: () => true,
  待评估: (j) => j.status === "to_review",
  "7 天内截止": (j) =>
    pending(j) && ["urgent", "soon"].includes(urgency(j.deadline)),
  跟进中: (j) =>
    ["applied", "waiting_for_response", "assessment", "interviewing"].includes(
      j.status,
    ),
  已归档: (j) => j.is_archived,
};
export default function Guopin({ jobs, open, mutate, notify }) {
  const [queue, setQueue] = useState([]),
    [message, setMessage] = useState(""),
    [filter, select] = useState("推荐"),
    [query, search] = useState(""),
    [busy, setBusy] = useState(false);
  const draft = queue[0];
  const ready = document.documentElement.dataset.guopin === "ready";
  useEffect(() => {
    function receive({ detail }) {
      setBusy(false);
      if (!detail?.rows)
        return setMessage("连接失败，请重新加载扩展并刷新页面。");
      const seen = new Set(jobs.map((j) => j.job_link));
      const rows = detail.rows.filter((j) => {
        if (!valid(j.job_link) || seen.has(j.job_link)) return false;
        seen.add(j.job_link);
        if (!validDate(j.deadline)) j.deadline = "";
        return true;
      });
      setQueue(rows);
      setMessage(
        "新增待核对 " +
          rows.length +
          " · 重复 " +
          (detail.rows.length - rows.length) +
          " · 未识别 " +
          detail.failed +
          (rows.length ? "" : "。请打开职位详情页，或手动录入。"),
      );
    }
    window.addEventListener("guopin-result", receive);
    return () => window.removeEventListener("guopin-result", receive);
  }, [jobs]);
  useEffect(() => {
    if (busy) {
      const id = setTimeout(() => {
        setBusy(false);
        setMessage("读取超时，请重新加载扩展后刷新。");
      }, 20000);
      return () => clearTimeout(id);
    }
  }, [busy]);
  const day = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
  }).format(new Date());
  const list = jobs.filter((j) => j.source === "国聘网");
  const ratings = new Map(list.map((j) => [j.id, rank(j, day)]));
  const reviews = new Map(list.map((j) => [j.id, screeningNote(j.notes)]));
  const group = (k) =>
    list
      .filter(
        (j) =>
          j.is_archived === (k === "已归档") &&
          (["推荐", "待核实", "已排除", "事业单位"].includes(k)
            ? active(j) && ratings.get(j.id).bucket === k
            : filters[k](j)),
      )
      .sort(
        (a, b) =>
          (k === "待核实"
            ? reviews.get(a.id).order - reviews.get(b.id).order
            : 0) ||
          (k === "推荐" || k === "待核实"
            ? ratings.get(b.id).score - ratings.get(a.id).score
            : 0) ||
          (a.deadline || "9999").localeCompare(b.deadline || "9999"),
      );
  const visible = group(filter).filter((j) =>
    [j.company, j.role, j.location, reviews.get(j.id).heading]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  function skip() {
    setQueue((q) => q.slice(1));
    setMessage("");
  }
  async function save(e) {
    e.preventDefault();
    if (draft.job_link && !valid(draft.job_link))
      return notify("请填写国聘官网 HTTPS 链接", true);
    const job = newJob({
      ...draft,
      company: draft.company.trim(),
      role: draft.role.trim(),
      job_link: safeUrl(draft.job_link),
      source: "国聘网",
      status: "to_review",
    });
    try {
      await mutate((s) => {
        if (job.job_link && s.jobs.some((j) => j.job_link === job.job_link))
          throw Error("该链接已保存，请检查已有记录");
        return upsert(s, "jobs", job);
      });
      skip();
      select(rank(job, day).bucket);
      search("");
      notify("已加入待评估");
    } catch (err) {
      notify(err.message, true);
    }
  }
  return (
    <section className="gp">
      <header>
        <div>
          <small>中国 · 招聘渠道</small>
          <h2>国聘网 · 国央企优先筛选</h2>
          只推荐已核实国资控股、直接签约且符合申请条件的岗位。打开官网职位详情后读取，数据仅保存在本机。
        </div>
        <a href="https://www.iguopin.com/" target="_blank" rel="noreferrer">
          打开国聘网 ↗
        </a>
      </header>
      <div className="gp-actions">
        <button
          className="gp-main"
          data-guopin=""
          disabled={!ready || busy || !!draft}
          onClick={() => setBusy(true)}
        >
          {busy ? "读取中…" : "读取已打开的职位"}
        </button>
        <button disabled={!!draft || busy} onClick={() => setQueue([empty])}>
          ＋ 手动录入
        </button>
        <small>
          {ready
            ? "扩展已连接"
            : "请在 Chrome 扩展管理中加载或更新 extension 文件夹，再刷新本页（127.0.0.1 端口 5173 或 5174）。"}
        </small>
      </div>
      <details className="gp-rules">
        <summary>稳定优先 · 评分规则与核实方法</summary>
        <p>
          用工稳定 35　层级与经营 20　履历匹配 20　工作强度 10　发展 10　待遇 5
        </p>
        <p>
          打开「待核实」，对照招聘公告，确认实际签约公司的国资属性、劳动合同与应届资格。集团名称和平台标签只作线索。三级及以下、项目制及经营风险高的岗位留待复核。
        </p>
        <p>
          履历按时序预测、风险分析、机器学习、数据分析、金融科技、模型解释等关键词匹配。未知项按
          0 分，S ≥ 85，A ≥ 70，其余 B。分数用于排序，不代表录用概率或就业保障。
        </p>
      </details>
      <div role="status">{message}</div>
      {draft && (
        <form onSubmit={save}>
          <strong>核对职位 · 剩余 {queue.length} 条</strong>
          {Object.entries({
            company: "招聘单位 *",
            role: "职位名称 *",
            location: "工作地点",
            deadline: "报名截止",
            job_link: "官网链接",
            notes: "职位要求与备注",
          }).map(([k, label]) => {
            const Field = k === "notes" ? "textarea" : "input";
            return (
              <label key={k}>
                {label}
                <Field
                  type={
                    k === "deadline"
                      ? "date"
                      : k === "job_link"
                        ? "url"
                        : "text"
                  }
                  required={["company", "role"].includes(k)}
                  value={draft[k]}
                  onChange={(e) =>
                    setQueue([
                      { ...draft, [k]: e.target.value },
                      ...queue.slice(1),
                    ])
                  }
                />
              </label>
            );
          })}
          <div>
            <button className="gp-main">保存到待评估</button>{" "}
            <button type="button" onClick={skip}>
              跳过
            </button>
          </div>
        </form>
      )}
      <div className="gp-actions">
        {Object.keys(filters).map((k) => (
          <button key={k} aria-pressed={filter === k} onClick={() => select(k)}>
            {k} {group(k).length}
          </button>
        ))}
        <input
          placeholder="搜索单位、职位、地点或简历"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      {filter === "待核实" &&
        visible.some((j) => reviews.get(j.id).heading) && (
          <p>
            按核实优先级 S → A → B
            排列。仅表示履历匹配程度，尚未确认直签或录用资格。
          </p>
        )}
      {filter === "推荐" &&
        !group("推荐").length &&
        group("待核实").length > 0 && (
          <button className="gp-main" onClick={() => select("待核实")}>
            查看待核实岗位与适用简历（{group("待核实").length}）
          </button>
        )}
      {!visible.length && (
        <article>
          {list.length
            ? "当前条件下没有职位，可切换到「待核实」或「全部」查看。"
            : "还没有职位。保存后核实用工信息，点击职位可更新投递进度。"}
        </article>
      )}
      {visible.map((j) => (
        <article key={j.id}>
          {active(j) && !j.is_archived && (
            <div className="gp-rating" data-kind={ratings.get(j.id).bucket}>
              <b>
                {ratings.get(j.id).grade}{" "}
                {ratings.get(j.id).bucket === "推荐" &&
                  ratings.get(j.id).score + " 分"}
              </b>{" "}
              {ratings.get(j.id).match}　{ratings.get(j.id).reason}
            </div>
          )}
          {reviews.get(j.id).heading &&
            ratings.get(j.id).bucket === "待核实" &&
            active(j) &&
            !j.is_archived && (
              <div style={{ flexBasis: "100%", lineHeight: 1.65 }}>
                <strong>{reviews.get(j.id).heading}</strong>
                <div>{reviews.get(j.id).match}</div>
                <div className="muted">{reviews.get(j.id).risk}</div>
              </div>
            )}
          <button onClick={() => open("jobs", j)}>
            <strong>{j.role}</strong>
            <br />
            {j.company} · {j.location || "地点待补充"}
          </button>
          <span>{stages[j.status]}</span>
          <span className={pending(j) && urgency(j.deadline) ? "gp-due" : ""}>
            {j.deadline
              ? (pending(j) && urgency(j.deadline) === "past"
                  ? "已截止 "
                  : "截止 ") + j.deadline
              : "截止日期待确认"}
          </span>
          {safeUrl(j.job_link) && (
            <a href={safeUrl(j.job_link)} target="_blank" rel="noreferrer">
              原文 ↗
            </a>
          )}
          {active(j) && !j.is_archived && (
            <Review
              key={j.updated_at}
              job={j}
              day={day}
              mutate={mutate}
              notify={notify}
              select={select}
            />
          )}
        </article>
      ))}
    </section>
  );
}
