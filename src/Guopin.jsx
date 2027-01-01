import { PlatformActions } from "./PlatformActions";
import {QueueFocus,useQueueTarget} from "./QueueFocus";
import { pendingApplication } from "./lifecycle";
import GuopinCities from "./GuopinCities.jsx";
import { cityList } from "./guopinCities";
import GuopinShortlist, { QueueLink } from "./GuopinShortlist.jsx";
import { selectedJobs, toggleShortlist } from "./guopinShortlist";
import { CalendarDays } from "lucide-react";
import { monthlyDeadlines } from "./guopinMonth.js";
import GuopinMonth from "./GuopinMonth.jsx";
import { exclusionReason } from "./guopinExclusions";
import ApplyDesk from "./ApplyDesk.jsx";
import GuopinBatch from "./GuopinBatch";
import Review from "./GuopinReview";
import { active, rank, screeningNote, priorityCompanies } from "./guopinRank";
import { ExclusionList, ArchiveButtons, DecisionDetails, DecisionImport } from "./GuopinDecisions.jsx";
import { decisionOf, decisionGroup, decisionGroups, setArchived, excludeJobs, liftExclusion, reviewable } from "./guopinDecisions.js";
import { priorityDeadline } from "./guopinRank";
import { PriorityButton, PriorityList } from "./GuopinPriority";
import React, { useEffect, useRef, useState } from "react";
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
const pending = pendingApplication;
const routes = {
  三城: "#guopin/cities",
  筛选后待投递: "#guopin/shortlist",
  一月截止: "#guopin/2027-01",
  能投: "#guopin/ready", 暂缓: "#guopin/hold", 备选: "#guopin/backup",
  必投: "#guopin/priority", 已归档: "#guopin/archived",
};
const initialFilter = () => Object.keys(routes).find((k) => window.location.hash === routes[k]) ?? null;
const filters = {
  推荐: () => true,
  待核实: () => true,
  已排除: () => true,
  事业单位: () => true,
  全部: () => true,
  待评估: (j) => j.status === "to_review" && pending(j),
  "7 天内截止": (j) =>
    pending(j) && ["urgent", "soon"].includes(urgency(j.deadline)),
  跟进中: (j) =>
    ["applied", "waiting_for_response", "assessment", "interviewing"].includes(
      j.status,
    ),
  已归档: (j) => j.is_archived,
};
export default function Guopin({ openJob, state,jobs, open, mutate, notify }) {
  const target=useQueueTarget(state.jobs);
  const rules = state.guopinExclusions;
  const [queue, setQueue] = useState([]),
    [message, setMessage] = useState(""),
    [selectedFilter, setFilter] = useState(()=>target?"全部":initialFilter()),
    [undoId, setUndo] = useState(""),
    [saving, lock] = useState(false),
    [query, search] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const sync = () => {
      setFilter(initialFilter());
      search("");
    };
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  function select(name) {
    history.replaceState(history.state, "", routes[name] || "#guopin");
    search("");
    setFilter(name);
  }
  const undo = rules?.find((r) => r.id === undoId);
  async function change(targets, archived, scopeOrId) {
    if (saving) return;
    lock(true);
    try {
      if (archived) {
        const id = crypto.randomUUID();
        await mutate((s) => excludeJobs(s, targets, scopeOrId, id));
        setUndo(id);
      } else {
        await mutate((s) => scopeOrId ? liftExclusion(s, scopeOrId) : setArchived(s, targets, false));
        setUndo("");
        notify(scopeOrId ? "已解除排除，后续搜岗将重新考虑" : "已恢复岗位");
      }
    } catch (err) {
      notify(err.message, true);
    } finally {
      lock(false);
    }
  }
  const draft = queue[0];
  const ready = document.documentElement.dataset.guopin === "ready";
  useEffect(() => {
    function receive({ detail }) {
      setBusy(false);
      if (!detail?.rows)
        return setMessage("连接失败，请重新加载扩展并刷新页面。");
      const seen = new Set(jobs.map((j) => j.job_link));
      let blocked = 0, invalid = 0;
      const rows = detail.rows.filter((j) => {
        if (exclusionReason({...j, source:"国聘网"}, rules)) {
          blocked++;
          return false;
        }
        if (!valid(j.job_link)) { invalid++; return false; }
        if (seen.has(j.job_link)) return false;
        seen.add(j.job_link);
        if (!validDate(j.deadline)) j.deadline = "";
        return true;
      });
      setQueue(rows);
      setMessage(
        "新增待核对 " +
          rows.length +
          " · 重复 " +
          (detail.rows.length - rows.length - blocked - invalid) +
          (blocked ? " · 按个人选择跳过 " + blocked : "") +
          " · 未识别 " +
          ((detail.failed || 0) + invalid) +
          (rows.length || blocked ? "" : "。请打开职位详情页，或手动录入。"),
      );
    }
    window.addEventListener("guopin-result", receive);
    return () => window.removeEventListener("guopin-result", receive);
  }, [jobs, rules]);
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
  const list = jobs.filter((j) => j.source === "国聘网" &&
    (j.is_archived || !reviewable(j) || !exclusionReason(j, rules)));
  const ratings = new Map(list.map((j) => [j.id, rank(j, day)]));
  const reviews = new Map(list.map((j) => [j.id, screeningNote(j.notes)]));
  const decisions = new Map(list.map((j) => [j.id, decisionOf(j, ratings.get(j.id))]));
  const decided = (j) => decisions.get(j.id);
  async function toggle(job) {
    if (saving) return;
    lock(true);
    try {
      await mutate(s => toggleShortlist(s, job));
      notify(job.gpSelected ? "已移出待投递，保留原岗位" : "已加入筛选后待投递");
    } catch (e) {
      notify(e.message, true);
    } finally {
      lock(false);
    }
  }
  const archiveProps = { jobs: list, saving, change, rules, toggle };
  const group = (k) =>
    list
      .filter(
        (j) =>
          j.is_archived === (k === "已归档") &&
          (decisionGroups.includes(k)
            ? decisionGroup(decided(j)) === k
            : ["推荐", "待核实", "已排除", "事业单位"].includes(k)
              ? !decided(j) && active(j) && ratings.get(j.id).bucket === k
              : (k !== "待评估" || !decided(j)) && filters[k](j)),
      )
      .sort(
        (a, b) =>
          (decisionGroups.includes(k)
            ? Number(decided(a).label === "条件投") - Number(decided(b).label === "条件投") ||
              decided(a).order - decided(b).order
            : 0) ||
          (k === "待核实"
            ? reviews.get(a.id).order - reviews.get(b.id).order
            : 0) ||
          (k === "推荐" || k === "待核实"
            ? ratings.get(b.id).score - ratings.get(a.id).score
            : 0) ||
          (a.deadline || "9999").localeCompare(b.deadline || "9999"),
      );
  const counts = Object.fromEntries([...decisionGroups, ...Object.keys(filters)].map((k) => [k, group(k).length]));
  const reviewed = decisionGroups.reduce((sum,k) => sum + counts[k], 0);
  const conditional = list.filter((j) => decided(j)?.label === "条件投").length;
  const tabs = reviewed ? [
    ...decisionGroups, ...Object.keys(filters).filter((k) =>
      counts[k] || ["全部", "跟进中", "已归档", selectedFilter].includes(k)),
  ] : Object.keys(filters);
  const companies = priorityCompanies(list);
  const pinned = selectedFilter === "必投" && companies.size > 0;
  const toolbar = useRef(null);
  useEffect(() => {
    if (pinned) toolbar.current?.scrollIntoView({ block: "start" });
  }, [pinned]);
  const month = "2027-01";
  const summary = monthlyDeadlines(list, month);
  const filter = selectedFilter && (decisionGroups.includes(selectedFilter) || Object.hasOwn(filters, selectedFilter))
    ? selectedFilter
    : decisionGroups.find((k) => counts[k]) || (counts.推荐 ? "推荐" : "全部");
  const filtered = pinned
    ? Array.from(companies.values()).flatMap((item) => item.jobs)
    : group(filter);
  const visible = filtered.filter((j) => (!target||target.id===j.id) &&
    [j.company, j.role, j.location, j.role_category, reviews.get(j.id).heading, companies.get(j.company)?.name]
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
  const undoNode = undo && (
        <div className="gp-undo" role="status">
          已归档 · {undo.company} · {undo.scope === "company"
            ? undo.targets.length + " 岗，以后不再推荐此公司"
            : undo.role + "，只排除此岗位"}
          <button disabled={saving} onClick={() => change([], false, undo.id)}>撤销归档</button>
        </div>
      );
  if (selectedFilter === "三城") return <GuopinCities {...{state,mutate,open,openJob,archiveProps,notify,decided,undoNode}} back={() => select(null)} />;
  if (selectedFilter === "筛选后待投递") {
    return <GuopinShortlist {...{ state, open, openJob, mutate, saving, toggle }} back={() => select(null)} />;
  }
  if (selectedFilter === "一月截止") {
    return <GuopinMonth {...{month, summary, open, openJob, decided, ratings, toggle, saving}} back={() => select(null)} />;
  }
  return (
    <section className="gp">
      <header>
        <div>
          <small>中国 · 招聘渠道</small>
          <h2>国聘网 · 国央企优先筛选</h2>
          {reviewed
            ? "按岗位匹配度和单位限报规则排序。能投表示建议报名，签约条件和录用资格以企业最终审核为准。"
            : "只推荐已核实国资控股、直接签约且符合申请条件的岗位。打开官网职位详情后读取，数据仅保存在本机。"}
        </div>
        <a href="https://www.iguopin.com/" target="_blank" rel="noreferrer">
          打开国聘网 ↗
        </a>
      </header>
      <QueueFocus target={target}/>
      <div className="gp-actions">
        <ApplyDesk {...{state,mutate,notify}} platform="国聘网"/>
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
        <button type="button" className="gm-link" onClick={() => select("一月截止")}>
          <CalendarDays size={16} aria-hidden="true" />1 月截止 {summary.entries.length}
        </button>
        <button type="button" className="gm-link" onClick={() => select("三城")}>上海 · 杭州 · 成都 {cityList(jobs, rules, decided).length}</button>
        <QueueLink count={selectedJobs(state).length} onClick={() => select("筛选后待投递")} />
        <PriorityButton companies={companies} selected={pinned} onClick={() => select("必投")} />
      </div>
      <GuopinBatch {...{rules,jobs,queue,setQueue,mutate,select,search,notify}}/>
      <details className="gp-rules">
        <summary>稳定优先 · 评分规则与核实方法</summary>
        <p>「不投递此公司」会排除本单位后续发布的岗位。「不投递此岗位」只排除当前职位。可在「已归档」中解除。</p>
        <DecisionImport {...{ jobs: list, mutate, select, notify }} />
        <p>
          用工稳定 35　层级与经营 20　履历匹配 20　工作强度 10　发展 10　待遇 5
        </p>
        <p>
          投递建议与签约证据分开记录。对照招聘公告，确认实际签约公司的国资属性、劳动合同与应届资格。集团名称和平台标签只作线索。三级及以下、项目制及经营风险高的岗位留待复核。
        </p>
        <p>
          明确要求特殊出差、驻场或强制轮岗的岗位不投。频率、现场安排或培养方式不明时先核实。必投顺位不改变资格和投递进度。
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
      <div ref={toolbar} className="gp-actions gp-filters" style={{ scrollMarginTop: 64 }}>
        {tabs.map((k) => (
          <button key={k} aria-pressed={!pinned && filter === k} onClick={() => select(k)}>
            {k} {counts[k]}
          </button>
        ))}
        <input
          type="search" aria-label="搜索国聘岗位"
          placeholder="搜索单位、职位、地点或简历"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      {undoNode}
      {filter === "已归档" && <ExclusionList rules={rules || []} {...{change,saving}} />}
      {!!reviewed && !pinned && decisionGroups.includes(filter) && (
        <p className="gp-caption">
          本轮 {reviewed} 岗
          {filter === "能投" && conditional > 0 && " · 建议投 " + (counts.能投 - conditional) + " 岗，另 " + conditional + " 岗有条件"}
          {filter === "暂缓" && " · 关键条件尚未明确，先不投"}
          {filter === "备选" && " · 优先考虑更匹配的岗位，保留递补机会"}
          {companies.size > 0 && " · 必投专区的岗位已计入分组"} · 截止时间为北京时间
        </p>
      )}
      {!pinned && filter === "待核实" &&
        visible.some((j) => reviews.get(j.id).heading) && (
          <p>
            按核实优先级 S → A → B
            排列。仅表示履历匹配程度，尚未确认直签或录用资格。
          </p>
        )}
      {!pinned && filter === "推荐" &&
        !group("推荐").length &&
        group("待核实").length > 0 && (
          <button className="gp-main" onClick={() => select("待核实")}>
            查看待核实岗位与适用简历（{group("待核实").length}）
          </button>
        )}
      {!visible.length && !(filter === "已归档" && rules?.length && !query.trim()) && (
        <article>
          {query.trim() ? "没有匹配的岗位，请修改或清空搜索内容。" : list.length
            ? "当前分组没有职位，可切换到「全部」查看。"
            : "还没有职位。保存后核实用工信息，点击职位可更新投递进度。"}
        </article>
      )}
      {pinned ? (
        <PriorityList {...{ companies, visible, ratings, open, decided, archiveProps, openJob, mutate, notify }} />
      ) : visible.map((j) => (
        <article key={j.id}>
          {active(j) && !j.is_archived && !decided(j) && (
            <div className="gp-rating" data-kind={ratings.get(j.id).bucket}>
              <b>
                {ratings.get(j.id).grade}{" "}
                {ratings.get(j.id).bucket === "推荐" &&
                  ratings.get(j.id).score + " 分"}
              </b>{" "}
              {ratings.get(j.id).match}　{ratings.get(j.id).reason}
            </div>
          )}
          {!decided(j) && reviews.get(j.id).heading &&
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
          <span className={j.is_archived || decided(j) && j.status === "to_review" ? "" : "status-" + j.status}>{j.is_archived ? "已归档" : decided(j) && j.status === "to_review" ? "未投递" : stages[j.status]}</span>
          <span className={pending(j) && urgency(j.deadline) ? "gp-due" : ""}>
            {j.deadline
              ? (pending(j) && urgency(j.deadline) === "past"
                  ? "已截止 "
                  : "截止 ") + priorityDeadline(j, true)
              : "未列截止日期"}
          </span>
          {safeUrl(j.job_link) && (
            <a href={safeUrl(j.job_link)} target="_blank" rel="noreferrer">
              原文 ↗
            </a>
          )}
          <PlatformActions job={j} disabled={saving} {...{openJob, mutate, notify}} />
          <ArchiveButtons job={j} {...archiveProps} />
          {(decided(j) || (j.is_archived && j.guopin?.decision)) && (
            <DecisionDetails job={j} decision={j.guopin.decision} />
          )}
          {active(j) && !j.is_archived && (
            <Review
              key={j.updated_at}
              job={j}
              day={day}
              mutate={mutate}
              notify={notify}
              select={decided(j) ? (k) => select(k === "已排除" ? k : filter) : select}
            />
          )}
        </article>
      ))}
    </section>
  );
}
