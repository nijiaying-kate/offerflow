import { brandName } from "./brand";
import {useAppearance,Wordmark,HeaderTools,AppearanceSettings} from "./Appearance";
import {lazy, Suspense} from "react";
import GlobalSearch from "./GlobalSearch";
import Versions, { FullBackup } from "./Versions";
import { verifyFile } from "./folderIO";
import {saveVersion, workspaceId} from "./storage";
import { clearTabProgress } from "./workspacePrefs";
import "./p2.css";
import "./p3.css";
import { pastCutoff, observations } from "./lifecycle";
import { Mailbox, useOutlook } from "./Mailbox";
import FolderBackup, { useBackupFolder } from "./FolderBackup";
import Today from "./Today";
import { useReminders } from "./useReminders";
import Journey from "./Journey"
import {routeSource} from "./allocation";
import {monitor} from "./daily";
import {recordUsage} from "./storage";
import InlineMaterials from "./InlineMaterials";
import {useShortlist} from "./Shortlist";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { liveQuery } from "dexie";
import {
  ChartNoAxesCombined,
  ArrowUpRight,
  ArrowRight,
  ArrowUpFromLine,
  Plus,
  Search,
  SlidersHorizontal,
  Table2,
  BookOpen,
  Files,
  Settings2,
  HardDrive,
  LayoutDashboard, PanelsTopLeft,
  X,
  Archive,
  ArchiveRestore,
  Trash2,
  Pencil,
  BriefcaseBusiness,
  Clock3,
  Send,
  MessageSquare,
  CircleCheck,
  AlertCircle,
  Download,
  RefreshCw,
  CircleDot,
  ShieldCheck,
  FlaskConical,
} from "lucide-react";
import { readState, changeState } from "./storage";
import {
  label,
  STATUSES,
  PRIORITIES,
  MATERIAL_TYPES,
  formatDate,
  dayDistance,
  reuseWorkspace,
  newJob,
  newMaterial,
  newResume,
  upsert,
  saveEdit,
  removeEntry,
  download,
  today,
  blankState,
} from "./model";
import { jobsCsv } from "./importer";
import { demoState } from "./demo";
import {
  Button,
  IconButton,
  Field,
  Select,
  SearchBox,
  StatusBadge,
  ExternalLink,
  Empty,
  Confirm,
} from "./components";
import Editor from "./editors";
import { version } from "../package.json";

import RAgent from "./RecruitAgent";
import Guopin from "./Guopin";
import LinkedIn from "./LinkedIn";
const InterviewPrep = lazy(() => import("./InterviewPrep"));
const Applications = lazy(() => import("./Applications"));
const DirectJapan = lazy(() => import("./DirectJapan"));
function WorkspaceInfo() {
  return <div>
    <p>当前地址 {window.location.origin}。5174 为主工作区，5173 保留旧记录。浏览器按地址分别保存数据。</p>
    <p>旧工作区可用 npm run dev:legacy 启动。请在原浏览器中打开 http://127.0.0.1:5173 核对。迁移前请分别导出完整备份，恢复操作会替换当前工作区的数据。</p>
  </div>;
}

const DailyActivity = lazy(() => import("./DailyActivity"));
const WebsiteAnalytics = lazy(() => import("./WebsiteAnalytics"));
const ResumeStudio = lazy(() => import("./ResumeStudio"));
const NAV = [
  ["plan","今日求职",LayoutDashboard, [["plan","求职工作台"],["mail","求职邮箱"],["interview","面试准备"],["daily","投递与复盘"]]],
  ["applications","招聘平台",PanelsTopLeft, [["applications","平台总览与官网投递"],["jp-direct","日本官网投递"],["r_agent","R-Agent"],["linkedin","LinkedIn"],["guopin","国聘网"],["mynavi","Mynavi"]]],
  ["tracker","岗位管理",BriefcaseBusiness, [["tracker","全部岗位"],["journey","求职全流程"]]],
  ["resumes","简历工作室",Files],
  ["materials","个人资料库",BookOpen],

];
function currentPage() {
  const key = window.location.hash.slice(1).split("/")[0].replace("r-agent","r_agent");
  return key==="website" || key==="settings" || NAV.some(([id,,,tabs])=>id===key || tabs?.some(([k])=>k===key)) ? key : "plan";
}
const CLOSED = ["offer", "rejected", "abandoned"];
const meaningfulError = (e) =>
  e.name === "ZodError"
    ? "请检查必填项、日期和链接。"
    : e.message || "无法保存，请重试。";

function Deadline({ info, clock }) {
  const { end, pending } = info;
  if (!end) return <span className="muted">未设截止日期</span>;
  const days = dayDistance(end.slice(0,10), clock.slice(0,10));
  return (
    <div className={`deadline ${pending && days <= 3 ? "urgent" : ""}`}>
      <span>{formatDate(end.slice(0,10))}{end.length>10?" "+end.slice(11):""}</span>
      {pending && days <= 7 && (
        <small>
          {days < 0
            ? `${Math.abs(days)} 天前截止`
            : days === 0
              ? pastCutoff(end, clock) ? "已截止" : "今天截止"
              : `${days} 天后截止`}
        </small>
      )}
    </div>
  );
}

export default function App() {
  const [id, setId] = useState(null);
  useEffect(() => {
    const subscription = liveQuery(workspaceId).subscribe({
      next: value => {
        try {
          const previous = sessionStorage.getItem("offerflow.workspace") || "original";
          if (previous !== value) clearTabProgress();
          sessionStorage.setItem("offerflow.workspace",value);
        } catch {}
        setId(value);
      },
      error: () => setId(""),
    });
    return () => subscription.unsubscribe();
  }, []);
  if (id===null) return null;
  if (!id) return <p role="alert">无法读取本地工作区，请检查浏览器存储权限后刷新。</p>;
  return <Workspace key={id} id={id}/>;
}

function Workspace({id:workspace}) {
  const [state, setState] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [resumeId,setResumeId]=useState("");
  const [page,setPage]=useState(currentPage);
  const section=NAV.find(([id,,,tabs])=>id===page || tabs?.some(([k])=>k===page));
  useEffect(()=>{
    const sync=()=>setPage(currentPage());
    window.addEventListener("hashchange",sync);
    window.addEventListener("popstate",sync);
    return ()=>{
      window.removeEventListener("hashchange",sync);
      window.removeEventListener("popstate",sync);
    };
  },[]);

  const [editor, setEditor] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [toast, setToast] = useState(null);
  const [view, setView] = useState("active");
  const [status, setStatus] = useState("");
  const [priority, setPriority] = useState("");
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("deadline");
  const [filters, setFilters] = useState(false);
  const [location, setLocation] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [dueOnly, setDueOnly] = useState(false);
  const [rowLimit,moreRows]=useState(100);
  useEffect(()=>moreRows(100),[view,status,priority,category,query,sort,location,sourceFilter,dueOnly,page]);
  const ready=!!state;
  const jobsForUsage=useRef([]);jobsForUsage.current=state?.jobs||[];
  const tabsRef = useRef(null);
  useLayoutEffect(() => {
    const tabs = tabsRef.current;
    const active = tabs?.querySelector('[aria-current="page"]');
    if (!active) return;
    const reveal = () => {
      if (tabs.scrollWidth <= tabs.clientWidth) return;
      const link = active.getBoundingClientRect();
      const strip = tabs.getBoundingClientRect();
      if (link.left < strip.left || link.right > strip.right) {
        tabs.scrollLeft += link.left - strip.left + (link.width - strip.width) / 2;
      }
    };
    reveal();
    const resize = new ResizeObserver(reveal);
    resize.observe(tabs);
    return () => resize.disconnect();
  }, [page, ready]);
  useEffect(()=>{
    if(ready)saveVersion("daily").catch(()=>setToast({message:"本地自动备份失败，请检查剩余空间并手动导出。",error:true}));
  },[ready]);
  useEffect(()=>{
    if(!ready)return
    let warned=false
    return monitor((start,end,route)=>recordUsage(start,end,routeSource(route,jobsForUsage.current),workspace).catch(()=>{
      if(!warned)setToast({message:"使用时长未能保存，请检查本地存储。",error:true})
      warned=true
    }))
  },[ready])
  const [writing, setWriting] = useState(0);
  useEffect(() => {
    const subscription = liveQuery(readState).subscribe({
      next: (value) => {
        setState(previous => reuseWorkspace(previous, value));
        setLoadError("");
      },
      error: (error) => setLoadError(error.message),
    });
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);
  const notify = (message, error = false) => setToast({ message, error });
  const mutate = async (transform, options) => {
    setWriting((n) => n + 1);
    try {
      const next = await changeState(transform, { ...options, expectedWorkspace: workspace });
      // A restore or clear changes the workspace key. Hide the old controls until liveQuery remounts them.
      if (options?.replaceUsage !== undefined || options?.clearHistory || options?.restoreId)
        setReplacing(true);
      else setState(previous => reuseWorkspace(previous, next));
      return next;
    } catch (e) {
      throw new Error(meaningfulError(e));
    } finally {
      setWriting((n) => n - 1);
    }
  };
  const perform = async (transform, message) => {
    try {
      await mutate(transform);
      if (message) notify(message);
    } catch (e) {
      notify(e.message, true);
    }
  };
  const navigate = (next) => {
    const hash="#"+next.replace(/^r_agent(?=\/|$)/,"r-agent");
    if(window.location.hash!==hash) {
      const from = ["applications", "r_agent", "guopin", "linkedin", "mynavi", "jp-direct"].includes(page) &&
        next.startsWith("journey/") ? window.location.hash : null;
      history.pushState(from ? { from } : null, "", hash);
    }
    if(next==="journey")window.dispatchEvent(new Event("flowList"));
    window.scrollTo(0,0);
    setPage(next.split("/")[0]);
    if (next.includes("/") || next==="materials") window.dispatchEvent(new Event("hashchange"));

    setQuery("");
  };
  const open = (kind, initial) => setEditor({ kind, initial, base: state[kind].find(x => x.id === initial.id) });
  const openJob = (job,section) => navigate("journey/"+encodeURIComponent(job.id)+(section==="pack"?"/pack":""));
  const save = async (kind, value) => {
    const result = await mutate((s) => saveEdit(s, kind, editor.base, value));
    notify("已保存修改");
    return result[kind].find(x => x.id === value.id);
  };
  const deleteItem = (collection, entry, name, afterDelete) =>
    setConfirmation({
      title: `删除 ${name}?`,
      body: "将从本机删除这条记录。关联记录会保留。此操作无法撤销。",
      action: "删除记录",
      onConfirm: async () => {
        await mutate((s) => removeEntry(s, collection, entry.id),{checkpoint:"delete"});
        afterDelete?.();
      },
    });
  const filterTracker = (nextStatus = "", due = false) => {
    navigate("tracker");
    setView("active");
    setStatus(nextStatus);
    setPriority("");
    setCategory("");
    setLocation("");
    setSourceFilter("");
    setDueOnly(due);
  };
  const shortlist=useShortlist();
  const observed=useMemo(()=>observations(shortlist?.rows),[shortlist]);
  const inbox = useOutlook(state, mutate, notify);
  const reminders = useReminders(state, observed, inbox);
  const viewStyle = useAppearance(notify);
  const pendingMail = useMemo(()=>state?.mail?.filter(m=>m.actions.some(a=>!a.done)).length || 0,[state?.mail]);
  const config = useBackupFolder(ready, notify);
  const { facts, clock } = reminders;
  const due = useMemo(() => new Set(reminders.groups["近 7 天"]
    .filter(r => r.kind === "apply" && !r.mail).map(r => r.job)), [reminders.groups]);
  const { active, interviews, offers, ongoing, actionable } = useMemo(() => {
    const counts = { active: 0, interviews: 0, offers: 0, ongoing: 0, actionable: new Set() };
    if (page !== "tracker" && page !== "plan") return counts;
    for (const [job, info] of facts) {
      if (job.is_archived) continue;
      counts.active++;
      if (job.status === "interviewing") counts.interviews++;
      if (job.status === "offer") counts.offers++;
      if (!CLOSED.includes(job.status)) counts.ongoing++;
      if (job.status === "to_apply" && info.pending && !pastCutoff(info.end, clock))
        counts.actionable.add(job);
    }
    return counts;
  }, [page, facts, clock]);
  const options = useMemo(() => {
    if (page !== "tracker" || !state) return {};
    const values = key => [...new Set(state.jobs.map(j => j[key]).filter(Boolean))]
      .map(value => ({ value, label: value }));
    return { categories: values("role_category"), locations: values("location"), sources: values("source") };
  }, [page, state?.jobs]);
  const allRows = useMemo(() => {
    if (page !== "tracker" || !state) return [];
    const term = query.toLowerCase();
    return state.jobs
      .filter(
        (j) =>
          (view === "archived" ? j.is_archived : !j.is_archived) &&
          (view !== "open" || !CLOSED.includes(j.status)) &&
          (status === "awaiting" ? facts.get(j).waiting :
            status === "actionable" ? actionable.has(j) : !status || j.status === status) &&
          (!priority || j.priority === priority) &&
          (!category || j.role_category === category) &&
          (!location || j.location === location) &&
          (!sourceFilter || j.source === sourceFilter) &&
          (!dueOnly || due.has(j)) &&
          (!term || `${j.company} ${j.role} ${j.location} ${j.notes} ${j.next_action} ${j.source}`
            .toLowerCase()
            .includes(term)),
      )
      .sort((a, b) =>
        sort === "updated"
          ? b.updated_at.localeCompare(a.updated_at)
          : sort === "company"
            ? a.company.localeCompare(b.company)
            : (a.deadline || "9999").localeCompare(b.deadline || "9999") ||
              b.updated_at.localeCompare(a.updated_at),
      );
  }, [page, state?.jobs, query, view, status, facts, actionable, priority, category, location, sourceFilter, dueOnly, due, sort]);
  if (loadError)
    return (
      <div className="boot">
        <AlertCircle size={30} />
        <h1>无法打开本地工作区</h1>
        <p>{loadError}</p>
        <p>
          请保留现有浏览器数据，尝试在普通浏览器窗口打开 {brandName}。
        </p>
        <Button onClick={() => window.location.reload()}>重试</Button>
      </div>
    );
  if (!state || replacing)
    return (
      <div className="boot">
        <div className="brand-mark">
          <ArrowUpRight />
        </div>
        <h1>{brandName}</h1>
        <p>正在打开工作区…</p>
      </div>
    );
  const stats = [
    {
      name: "进行中的岗位",
      value: ongoing,
      icon: BriefcaseBusiness,
      color: "green",
      action: () => {
        filterTracker();
        setView("open");
      },
    },
    {
      name: "等待投递",
      value: actionable.size,
      icon: Send,
      color: "blue",
      action: () => filterTracker("actionable"),
    },
    {
      name: "面试安排",
      value: interviews,
      icon: MessageSquare,
      color: "pink",
      action: () => filterTracker("interviewing"),
    },
    {
      name: "近期截止",
      value: due.size,
      icon: Clock3,
      color: "amber",
      action: () => filterTracker("", true),
    },
  ];
  const restore = async (file) => {
    if (!file) return;
    try {
      const {state:restored} = await verifyFile(file);
      setConfirmation({
        title: "确认恢复这份备份？",
        body: `将用备份中的 ${restored.tasks.length} 个任务、${restored.jobs.length} 个岗位、${restored.materials.length} 份材料、${restored.resumes.length} 份简历、${restored.reviews.length} 份复盘、${restored.mail?.length || 0} 封邮件和 ${restored.interviewNotes?.length || 0} 条面试记录替换当前工作区。${restored.platform_preferences?"同时恢复平台筛选偏好和默认简历。":"旧版备份不改变当前平台偏好。"}邮箱连接与自动同步设置不变。恢复前会保留一个本地版本。`,
        action: "替换并恢复",
        onConfirm: async () => {
          await mutate(() => restored,{replaceUsage:restored.daily_usage || {},platformUsage:restored.platform_usage,preferences:restored.platform_preferences});
          notify("备份已恢复");
        },
      });
    } catch (e) {
      notify(
        "备份无效或无法读取，工作区未改动。"+e.message,
        true,
      );
    }
  };
  return (
    <div className="app-shell" data-page={page}>
      <aside className="sidebar">
        <a aria-label={brandName} href="#plan" className="brand" onClick={e=>{e.preventDefault();navigate("plan")}}><Wordmark/></a>
        <nav>
          {NAV.map(([key, name, Icon]) => (
            <button
              className={section?.[0] === key ? "selected" : ""}
              key={key}
              aria-label={name} title={name}
              aria-current={section?.[0] === key ? "page" : undefined}
              onClick={() => key==="tracker"?filterTracker():navigate(key)}
            >
              <Icon size={18} strokeWidth={1.7} />
              <span>{name}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button
            title="设置与数据"
            className={["settings","website"].includes(page) ? "selected" : ""}
            onClick={() => navigate("settings")}
          >
            <Settings2 size={18} />
            设置与数据
          </button>
          <div className="local-status"><ShieldCheck size={16}/><span>{writing ? "正在保存…" : "数据仅保存在本机"}</span></div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <a aria-label={brandName} className="mobileBrand" href="#plan" onClick={e=>{e.preventDefault();navigate("plan")}}><Wordmark/></a>
          {section?.[3] ? <div ref={tabsRef} className="sectionLinks" role="group" aria-label={section[1]+"视图"}>
            {section[3].map(([key,title])=><button key={key}
              aria-label={title}
              aria-current={page===key?"page":undefined}
              onClick={()=>key==="tracker"?filterTracker():navigate(key)}>{title}
              {key==="mail"&&pendingMail>0&&<span className="mailBadge" title={pendingMail+" 封邮件有未完成事项"}>{pendingMail}</span>}</button>)}
          </div>:<span className="eSection">{section?.[1] || (page==="website"?"网站访问":"设置与数据")}</span>}
          <div className="topbar-right">
            <GlobalSearch {...{state,navigate,setResumeId,openJob,mutate,notify,inbox}}/>
            <HeaderTools reminders={reminders} view={viewStyle} {...{state,navigate,observed,openJob,mutate,notify,inbox}}/>
          </div>
        </header>
        <main>
          {(window.location.origin==="http://127.0.0.1:5173" ||
            (window.location.origin==="http://127.0.0.1:5174" && !state.jobs.length && !state.resumes.length)) &&
            <details className="workspaceNote">
              <summary>{window.location.port==="5173" ? "当前为旧工作区 5173 · 扩展操作请使用 5174" : "当前为主工作区 5174 · 找不到以前的记录？"}</summary>
              <WorkspaceInfo />
            </details>}
          <Suspense fallback={<p role="status">正在载入页面…</p>}>
          {(page==="linkedin" || page==="mynavi") && <LinkedIn openJob={openJob} key={page} mynavi={page==="mynavi"} state={state} mutate={mutate} notify={notify} open={open} />}
          {page==="guopin" && <Guopin openJob={openJob} state={state} jobs={state.jobs} open={open} mutate={mutate} notify={notify}/>}
          {page==="jp-direct" && <DirectJapan openJob={openJob} state={state} open={open} mutate={mutate} notify={notify} goResume={id=>{setResumeId(id);navigate("resumes")}}/>}
          {page==="applications" && <Applications observed={observed} openJob={openJob} list={shortlist} goQueue={region=>navigate("plan/queue/"+region)} goJapan={()=>navigate("jp-direct")} goGuopin={()=>navigate("guopin")} state={state} mutate={mutate} notify={notify} goJobs={()=>filterTracker()} goMynavi={()=>navigate("mynavi")} goLinked={()=>navigate("linkedin")} goAgent={()=>navigate("r_agent")} goResume={id=>{setResumeId(id);navigate("resumes")}}/>}

          {page==="website" && <><Button onClick={()=>navigate("settings")}>← 设置与数据</Button><WebsiteAnalytics /></>}
          {page==="daily" && <DailyActivity mutate={mutate} notify={notify} state={state} openJob={openJob} reminders={reminders} notes={state.interviewNotes} jobs={state.jobs} reviews={state.reviews} open={open} deleteItem={deleteItem} navigate={navigate}/>}
          {page==="tracker" && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">岗位管理</div>
                  <h1>
                    全部岗位
                  </h1>
                </div>
                <div className="inline-actions">
                  <Button icon={Plus} variant="primary" onClick={()=>open("jobs",newJob())}>
                    新增岗位
                  </Button>
                </div>
              </div>
              <div className="stats-strip">
                {stats.map(({ name, value, icon: Icon, color, action }) => (
                  <button key={name} className="stat" onClick={action}>
                    <div>
                      <span>{name}</span>
                      <strong>{value.toString().padStart(2, "0")}</strong>
                    </div>
                    <span className={`stat-icon ${color}`}>
                      <Icon size={20} strokeWidth={1.6} />
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
          {page === "tracker" && (
            <>
              <div className="view-tabs">
                <div className="tabs">
                  <button
                    className={
                      view === "active" && !status && !dueOnly ? "active" : ""
                    }
                    onClick={() => filterTracker()}
                  >
                    全部记录{" "}
                    <span className="count">{active}</span>
                  </button>
                  <button
                    className={status === "actionable" ? "active" : ""}
                    onClick={() => filterTracker("actionable")}
                  >
                    待投递
                  </button>
                  <button
                    className={status === "interviewing" ? "active" : ""}
                    onClick={() => filterTracker("interviewing")}
                  >
                    面试中
                  </button>
                  <button
                    className={status === "offer" ? "active" : ""}
                    onClick={() => filterTracker("offer")}
                  >
                    已获 Offer{" "}
                    {offers > 0 && (
                      <span className="count">{offers}</span>
                    )}
                  </button>
                  <button
                    className={view === "archived" ? "active" : ""}
                    onClick={() => {
                      filterTracker();
                      setView("archived");
                    }}
                  >
                    已归档
                  </button>
                </div>
                <IconButton
                  icon={Download}
                  title="导出筛选结果为 CSV"
                  onClick={() =>
                    download(
                      jobsCsv(allRows),
                      `offerflow-applications-${today()}.csv`,
                      "text/csv;charset=utf-8",
                    )
                  }
                />
              </div>
              <div className="toolbar">
                <SearchBox
                  value={query}
                  onChange={setQuery}
                  placeholder="搜索公司、职位或备注…"
                />
                <div className="toolbar-controls">
                  <Select
                    aria-label="按状态筛选"
                    empty="全部状态"
                    options={[{value:"awaiting",label:"等待企业回复（含已投递）"},{value:"actionable",label:"待申请（未过期）"},...STATUSES]}
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  />
                  <Button
                    icon={SlidersHorizontal}
                    className={filters ? "is-active" : ""}
                    onClick={() => setFilters(!filters)}
                  >
                    筛选
                  </Button>
                  <Select
                    aria-label="岗位排序"
                    value={sort}
                    onChange={(e) => setSort(e.target.value)}
                    options={[
                      { value: "deadline", label: "最早截止" },
                      { value: "updated", label: "最近更新" },
                      { value: "company", label: "公司名称" },
                    ]}
                  />
                </div>
              </div>
              {filters && (
                <div className="filter-row">
                  <Select
                    aria-label="按优先级筛选"
                    empty="全部优先级"
                    options={PRIORITIES}
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                  />
                  <Select
                    aria-label="按类别筛选"
                    empty="全部类别"
                    options={options.categories}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  />
                  <Select
                    aria-label="按地点筛选"
                    empty="全部地点"
                    options={options.locations}
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                  />
                  <Select
                    aria-label="按来源筛选"
                    empty="全部来源"
                    options={options.sources}
                    value={sourceFilter}
                    onChange={(e) => setSourceFilter(e.target.value)}
                  />
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={dueOnly}
                      onChange={(e) => setDueOnly(e.target.checked)}
                    />
                    七天内截止
                  </label>
                </div>
              )}
              {(dueOnly ||
                view === "open" ||
                priority ||
                category ||
                location ||
                sourceFilter) && (
                <div className="filter-summary">
                  <span>
                    {dueOnly
                      ? "未来七天截止"
                      : view === "open"
                        ? "进行中的岗位"
                        : "已筛选"}
                  </span>
                  <button onClick={() => filterTracker()}>
                    清除筛选 <X size={12} />
                  </button>
                </div>
              )}
              <div className="table-wrap tracker-table-wrap">
                <table className="tracker-table">
                  <thead>
                    <tr>
                      <th>状态</th>
                      <th>优先级</th>
                      <th>公司 / 职位</th>
                      <th>截止日期</th>
                      <th>下一步</th>
                      <th>地点</th>
                      <th>类别</th>
                      <th>开放日期</th>
                      <th>来源</th>
                      <th>链接</th>
                      <th>材料</th>
                      <th>备注</th>
                      <th>更新时间</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allRows.slice(0,rowLimit).map((job) => (
                      <tr key={job.id}>
                        <td>
                          <select
                            aria-label={`岗位状态 · ${job.company}`}
                            className={`status-select status-${job.status}`}
                            value={job.status}
                            disabled={!!writing}
                            onChange={(e) => {
                              const nextStatus = e.target.value;
                              perform((s) => saveEdit(s, "jobs", job, { ...job, status: nextStatus }), "已更新状态");
                            }}
                          >
                            {STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {label(s)}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <select
                            className={`priority-select priority-${job.priority}`}
                            aria-label={`优先级 · ${job.company}`}
                            value={job.priority}
                            disabled={!!writing}
                            onChange={(e) => {
                              const p = e.target.value;
                              perform((s) => saveEdit(s, "jobs", job, { ...job, priority: p }));
                            }}
                          >
                            {PRIORITIES.map((p) => (
                              <option key={p} value={p}>
                                {label(p)}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <button
                            className="job-name"
                            onClick={() => openJob(job)}
                          >
                            <span className="company-monogram">
                              {job.company.slice(0, 1)}
                            </span>
                            <span>
                              <strong>{job.company}</strong>
                              <span>{job.role}</span>
                            </span>
                          </button>
                          {!job.is_archived && !job.journey && /^https:\/\//i.test(job.job_link) && (
                            <button className="prepareFlow" onClick={() => {
                              navigate("journey");
                              window.dispatchEvent(new CustomEvent("prepareFlow", {detail:job.job_link}));
                            }}>带入全流程 →</button>
                          )}
                        </td>
                        <td>
                          <Deadline info={facts.get(job)} clock={clock} />
                        </td>
                        <td>
                          <button
                            className="cell-note"
                            onClick={() => open("jobs", job)}
                          >
                            {job.next_action || (
                              <span className="muted">添加下一步</span>
                            )}
                          </button>
                        </td>
                        <td>{job.location || "-"}</td>
                        <td>{job.role_category || "-"}</td>
                        <td>
                          {job.open_date ? formatDate(job.open_date) : "-"}
                        </td>
                        <td>{job.source || "-"}</td>
                        <td>
                          <ExternalLink url={job.job_link} children="岗位详情" />
                        </td>
                        <td>{label(job.materials_status)}</td>
                        <td>
                          <button
                            className="cell-note"
                            onClick={() => open("jobs", job)}
                          >
                            {job.notes || "-"}
                          </button>
                        </td>
                        <td>{formatDate(job.updated_at)}</td>
                        <td>
                          <div className="row-actions">
                            <IconButton
                              icon={Pencil}
                              title={`编辑 ${job.company}`}
                              onClick={() => open("jobs", job)}
                            />
                            <IconButton
                              icon={job.is_archived ? ArchiveRestore : Archive}
                              title={
                                job.is_archived
                                  ? `取消归档 ${job.company}`
                                  : `归档 ${job.company}`
                              }
                              onClick={() =>
                                perform(
                                  (s) => saveEdit(s, "jobs", job, { ...job, is_archived: !job.is_archived }),
                                  job.is_archived
                                    ? "岗位已恢复"
                                    : "岗位已归档",
                                )
                              }
                            />
                            <IconButton
                              icon={Trash2}
                              title={`删除 ${job.company}`}
                              onClick={() =>
                                deleteItem("jobs", job, "opportunity")
                              }
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {allRows.length>rowLimit && <div className="p2">
                  <button onClick={()=>moreRows(n=>n+100)}>再显示 {Math.min(100,allRows.length-rowLimit)} 个岗位 · 已显示 {rowLimit} / {allRows.length}</button>
                </div>}
                {!allRows.length && (
                  <Empty
                    icon={BriefcaseBusiness}
                    title={
                      state.jobs.length
                        ? "没有匹配的岗位"
                        : "添加第一个岗位"
                    }
                    action={
                      <div className="inline-actions">
                        <Button
                          icon={Plus}
                          variant="primary"
                          onClick={() => open("jobs", newJob())}
                        >
                          新增岗位
                        </Button>
                      </div>
                    }
                  />
                )}
              </div>
              <div className="table-footer">
                <span>
                  {allRows.length}{" "}
                  个岗位
                  {view === "archived" ? "已归档" : ""}
                </span>
                <span>
                  <ShieldCheck size={13} />
                  仅保存在本机
                </span>
              </div>
            </>
          )}
          {page==="mail" && <Mailbox {...{reminders,state,mutate,notify,navigate,inbox,openJob}} />}
          {page==="interview" && <InterviewPrep {...{state,mutate,notify,navigate,openJob,observed}} />}
          {page==="plan" && <Today reminders={reminders} view={viewStyle} observed={observed} inbox={inbox} state={state} mutate={mutate} notify={notify} {...{due,interviews,navigate,filterTracker,openJob}}/>}
          <div hidden={page!=="journey"}><Journey visible={page==="journey"} editJob={job=>open("jobs",job)} observed={observed} setResumeId={setResumeId} {...{state,mutate,notify,navigate}} /></div>
          {page === "r_agent" && <RAgent openJob={openJob} state={state} mutate={mutate} notify={notify} />}
          {page==="materials" && <InlineMaterials state={state} deskResumes={state.deskResumes} openResume={id=>{setResumeId(id);navigate("resumes")}} resumes={state.resumes} library={state.library} items={state.materials} mutate={mutate} deleteItem={deleteItem} notify={notify}/>}
          {page==="resumes" && <ResumeStudio observed={observed} state={state} mutate={mutate} notify={notify} deleteItem={deleteItem} selected={resumeId} select={setResumeId}/>}
          {page === "settings" && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">个人工作区</div>
                  <h1>设置与数据</h1>
                </div>
                <span className="version">v{version}</span>
              </div>
              <div className="settings-layout">
                <section className="settings-section"><div><h2>本地工作区</h2><WorkspaceInfo /></div></section>
                <AppearanceSettings view={viewStyle}/>
                <section className="settings-section"><ChartNoAxesCombined size={23}/><div><h2>网站访问</h2><Button onClick={()=>navigate("website")}>查看网站访问统计</Button></div></section>
                <section className="settings-section">
                  <HardDrive size={23} />
                  <div>
                    <h2>本地存储</h2>
                    <p>
                      数据保存在当前设备的浏览器内。清除站点数据会删除工作区，其他浏览器无法直接访问。请先导出备份。
                    </p>
                    <div className="storage-counts">
                      <span>
                        <strong>{state.jobs.length}</strong> 个岗位
                      </span>
                      <span>
                        <strong>{state.materials.length}</strong> 份材料
                      </span>
                      <span>
                        <strong>{state.resumes.length}</strong> 份简历
                      </span>
                      <span>
                        <strong>{state.reviews.length}</strong> 份复盘
                      </span>
                    </div>
                    <Button
                      icon={ShieldCheck}
                      onClick={async () => {
                        try {
                          const persisted =
                            await navigator.storage?.persist?.();
                          notify(
                            persisted
                              ? "已启用持久存储"
                              : "浏览器未授权持久存储，请定期备份。",
                          );
                        } catch {
                          notify(
                            "无法使用持久存储，请定期备份。",
                            true,
                          );
                        }
                      }}
                    >
                      申请持久存储
                    </Button>
                  </div>
                </section>
                <section className="settings-section">
                  <Download size={23} />
                  <div>
                    <h2>备份与恢复</h2>
                    <p>
                      完整备份包含任务、岗位、材料、简历草稿和原文件、个人资料、申请回答、已保存的邮件、面试记录、复盘、使用历史及导入偏好。文件含隐私信息，请妥善保管。
                      同步保存 LinkedIn 搜索方案、R-Agent 筛选与降权偏好、默认简历选择。邮箱授权、自动同步、未保存草稿、设备外观和扩展缓存不随备份转移。
                    </p>
                    <div className="inline-actions">
                      <FullBackup state={state} notify={notify}/>
                      <label className="button file-button">
                        <ArrowUpFromLine size={16} />
                        恢复备份
                        <input
                          type="file"
                          aria-label="恢复备份"
                          accept=".json"
                          onChange={(e) => {
                            restore(e.target.files[0]);
                            e.target.value = "";
                          }}
                        />
                      </label>
                      <Button
                        icon={Download}
                        onClick={() =>
                          download(
                            jobsCsv(state.jobs),
                            `offerflow-applications-${today()}.csv`,
                            "text/csv;charset=utf-8",
                          )
                        }
                      >
                        导出岗位 CSV
                      </Button>
                    </div>
                    <Versions mutate={mutate} notify={notify} confirm={setConfirmation}/>
                    <FolderBackup {...{config,restore}}/>
                  </div>
                </section>
                <section className="settings-section">
                  <FlaskConical size={23} />
                  <div>
                    <h2>演示工作区</h2>
                    <p>
                      仅在空工作区可加载，所有示例记录均为虚构。
                    </p>
                    <Button
                      disabled={
                        !!(
                          state.jobs.length ||
                          state.materials.length ||
                          state.resumes.length ||
                          state.reviews.length ||
                          state.planning || state.applicationReviews?.length || state.applicationForms?.length || state.packHistory?.length || state.projectStories?.length || state.planReview?.length || state.weeklyActions?.length || state.answerBank?.length || state.mockSessions?.length || state.mail?.length || state.interviewNotes?.length || state.library?.length || state.tasks.length || state.imports.length || state.platforms?.length
                        )
                      }
                      onClick={() =>
                        perform((s) => {
                          if (
                            s.jobs.length ||
                            s.materials.length ||
                            s.resumes.length ||
                            s.reviews.length ||
                            s.planning || s.applicationReviews?.length || s.applicationForms?.length || s.packHistory?.length || s.projectStories?.length || s.planReview?.length || s.weeklyActions?.length || s.answerBank?.length || s.mockSessions?.length || s.mail?.length || s.interviewNotes?.length || s.library?.length || s.tasks.length || s.imports.length || s.platforms?.length
                          )
                            throw new Error(
                              "工作区已有数据，无法加载演示。",
                            );
                          return demoState();
                        }, "已加载演示数据")
                      }
                    >
                      加载演示数据
                    </Button>
                  </div>
                </section>
                <section className="settings-section danger-section">
                  <Trash2 size={23} />
                  <div>
                    <h2>清除本地工作区</h2>
                    <p>
                      清除当前浏览器与地址下的工作区。请先导出备份。
                    </p>
                    <Button
                      variant="danger-outline"
                      onClick={() =>
                        setConfirmation({
                          title: "确定清除所有本地数据？",
                          body: "将删除当前地址下的个人资料、回答、任务、岗位、材料及草稿、简历、已保存邮件、面试记录、复盘、使用历史、平台偏好、本地缓存和历史版本。自动收件与邮件提醒将暂停。保留主题配色、插画开关、外部文件和邮箱授权。不会删除平台账号、原邮件或扩展数据。请先导出备份。",
                          action: "删除全部本地数据",
                          onConfirm: async () => {
                            await mutate(() => blankState(),{replaceUsage:{},clearHistory:true});
                            notify("已清除本地工作区");
                          },
                        })
                      }
                    >
                      清除工作区
                    </Button>
                  </div>
                </section>
              </div>
            </>
          )}
          </Suspense>
        </main>
        <footer className="workspace-footer">
          <span>OfferBloom · 花见 · <span lang="ja">花見</span></span>
          <span>每次专注一个机会</span>
        </footer>
      </div>
      {editor && (
        <Editor
          key={editor.initial.id}
          {...editor}
          state={state}
          onSave={save}
          onClose={() => setEditor(null)}
          onResume={async(job)=>{
 const r={...newResume(job),tailored:true};
 await mutate(s=>{
   if(!s.jobs.some(x=>x.id===job.id)) throw Error("岗位已删除，无法新建关联简历");
   return upsert(s,"resumes",r);
 });setEditor(null);setResumeId(r.id);navigate("resumes")
 }}
        />
      )}
      {confirmation && (
        <Confirm
          {...confirmation}
          onClose={() => setConfirmation(null)}
          onConfirm={async () => {
            try {
              await confirmation.onConfirm();
            } catch (e) {
              notify(meaningfulError(e), true);
            }
          }}
        />
      )}
      {toast && (
        <div
          role={toast.error ? "alert" : "status"}
          className={`toast ${toast.error ? "toast-error" : ""}`}
        >
          {toast.error ? <AlertCircle size={18} /> : <CircleCheck size={18} />}
          <span>{toast.message}</span>
          <IconButton
            title="关闭通知"
            icon={X}
            onClick={() => setToast(null)}
          />
        </div>
      )}
    </div>
  );
}
