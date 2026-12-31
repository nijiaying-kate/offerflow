import { awaitingReply, pendingApplication, cutoff, localTime, expired, observations } from "./lifecycle";
import { Mailbox, useOutlook } from "./Mailbox";
import InterviewPrep from "./InterviewPrep";
import Today from "./Today";
import Journey, {Alerts} from "./Journey"
import Guopin from "./Guopin";
import LinkedIn from "./LinkedIn";
import Applications from "./Applications";
import DirectJapan from "./DirectJapan";
import DailyActivity from "./DailyActivity";
import WebsiteAnalytics from "./WebsiteAnalytics";
import {monitor} from "./daily";
import {readUsage,recordUsage} from "./storage";
import ResumeStudio from "./ResumeStudio";
import InlineMaterials from "./InlineMaterials";
import {useShortlist} from "./Shortlist";
import { useEffect, useMemo, useState } from "react";
import { liveQuery } from "dexie";
import {
  ChartNoAxesCombined,
  ArrowUpRight,
  ArrowRight,
  ArrowDownToLine,
  ArrowUpFromLine,
  Plus,
  Search,
  SlidersHorizontal,
  Table2,
  BookOpen,
  Files,
  Settings2,
  HardDrive,
  PanelLeftClose,
  Menu,
  Check,
  X,
  Archive,
  ArchiveRestore,
  Trash2,
  Pencil,
  BriefcaseBusiness,
  ListChecks,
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
  ChevronRight,
} from "lucide-react";
import { readState, changeState } from "./storage";
import {
  label,
  STATUSES,
  PRIORITIES,
  MATERIAL_TYPES,
  formatDate,
  dayDistance,
  newJob,
  newMaterial,
  newResume,
  upsert,
  removeEntry,
  download,
  today,
  parseBackup,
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

const NAV = [
  ["plan","今日求职",ListChecks, [["plan","求职工作台"],["mail","求职邮箱"],["interview","面试准备"],["daily","投递与复盘"]]],
  ["applications","招聘平台",Search, [["applications","平台总览与官网投递"],["jp-direct","日本官网投递"],["r_agent","R-Agent"],["linkedin","LinkedIn"],["guopin","国聘网"],["mynavi","Mynavi"]]],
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
    ? "Some fields are missing or invalid. Check required fields, dates, and links."
    : e.message || "Could not save. Please try again.";

function Deadline({ job, observed }) {
  if (!job.deadline) return <span className="muted">No deadline</span>;
  const end=cutoff(job);
  const days = dayDistance(end.slice(0,10));
  const pending = pendingApplication(job,observed);
  return (
    <div className={`deadline ${pending && days <= 3 ? "urgent" : ""}`}>
      <span>{formatDate(end.slice(0,10))}{end.length>10?" "+end.slice(11):""}</span>
      {pending && days <= 7 && (
        <small>
          {days < 0
            ? `${Math.abs(days)}d overdue`
            : days === 0
              ? expired(job,localTime(Date.now())) ? "已截止" : "Due today"
              : `${days}d left`}
        </small>
      )}
    </div>
  );
}

export default function App() {
  const [state, setState] = useState(null);
  const [loadError, setLoadError] = useState("");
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
  const [sidebar, setSidebar] = useState(false);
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
  const ready=!!state;
  useEffect(()=>{
    if(!ready)return
    let warned=false
    return monitor((start,end)=>recordUsage(start,end).catch(()=>{
      if(!warned)setToast({message:"使用时长未能保存，请检查本地存储。",error:true})
      warned=true
    }))
  },[ready])
  const [writing, setWriting] = useState(0);
  useEffect(() => {
    const subscription = liveQuery(readState).subscribe({
      next: (value) => {
        setState(value);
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
      const next = await changeState(transform, options);
      setState(next);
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
    const hash="#"+next.replace("r_agent","r-agent");
    if(window.location.hash!==hash)history.pushState(null,"",hash);
    if(next==="journey")window.dispatchEvent(new Event("flowList"));
    window.scrollTo(0,0);
    setPage(next.split("/")[0]);
    if (next.includes("/") || next==="materials") window.dispatchEvent(new Event("hashchange"));
    setSidebar(false);
    setQuery("");
  };
  const open = (kind, initial) => setEditor({ kind, initial });
  const openJob = job => {
    if (!job.journey || job.is_archived) return open("jobs",job);
    sessionStorage.setItem("flowTarget",job.id);
    navigate("journey");
    window.dispatchEvent(new Event("flowTarget"));
  };
  const save = async (kind, value) => {
    await mutate((s) => upsert(s, kind, value));
    notify("Changes saved");
  };
  const deleteItem = (collection, entry, name) =>
    setConfirmation({
      title: `Delete ${name}?`,
      body: "This record will be removed from this device. Linked records will be kept. This cannot be undone.",
      action: "Delete record",
      onConfirm: () => mutate((s) => removeEntry(s, collection, entry.id)),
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
  if (loadError)
    return (
      <div className="boot">
        <AlertCircle size={30} />
        <h1>Could not open local workspace</h1>
        <p>{loadError}</p>
        <p>
          Keep existing browser data intact. Try opening OfferFlow in a regular
          browser window.
        </p>
        <Button onClick={() => window.location.reload()}>Retry</Button>
      </div>
    );
  if (!state)
    return (
      <div className="boot">
        <div className="brand-mark">
          <ArrowUpRight />
        </div>
        <h1>OfferFlow</h1>
        <p>Opening your workspace...</p>
      </div>
    );
  const active = state.jobs.filter((j) => !j.is_archived);
  const clock=localTime(inbox.now);
  const evidence=j=>observed.get(j.r_agent?.platform_id);
  const due=active.filter(j=>j.deadline && pendingApplication(j,evidence(j)) &&
    !expired(j,clock) && dayDistance(cutoff(j).slice(0,10),clock.slice(0,10))<=7);
  const matchesStatus=(j,key)=>key==="awaiting" ? awaitingReply(j,evidence(j)) :
    key==="actionable" ? j.status==="to_apply" && pendingApplication(j,evidence(j)) && !expired(j,clock) :
    !key || j.status===key;
  const interviews = active.filter((j) => j.status === "interviewing");
  const offers = active.filter((j) => j.status === "offer");
  const stats = [
    {
      name: "Active opportunities",
      value: active.filter((j) => !CLOSED.includes(j.status)).length,
      icon: BriefcaseBusiness,
      color: "green",
      action: () => {
        filterTracker();
        setView("open");
      },
    },
    {
      name: "Awaiting application",
      value: active.filter(j=>matchesStatus(j,"actionable")).length,
      icon: Send,
      color: "blue",
      action: () => filterTracker("actionable"),
    },
    {
      name: "Interviews",
      value: interviews.length,
      icon: MessageSquare,
      color: "pink",
      action: () => filterTracker("interviewing"),
    },
    {
      name: "Due this week",
      value: due.length,
      icon: Clock3,
      color: "amber",
      action: () => filterTracker("", true),
    },
  ];
  const allRows = state.jobs
    .filter(
      (j) =>
        (view === "archived" ? j.is_archived : !j.is_archived) &&
        (view !== "open" || !CLOSED.includes(j.status)) &&
        matchesStatus(j,status) &&
        (!priority || j.priority === priority) &&
        (!category || j.role_category === category) &&
        (!location || j.location === location) &&
        (!sourceFilter || j.source === sourceFilter) &&
        (!dueOnly || due.some((d) => d.id === j.id)) &&
        `${j.company} ${j.role} ${j.location} ${j.notes} ${j.next_action} ${j.source}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "updated"
        ? b.updated_at.localeCompare(a.updated_at)
        : sort === "company"
          ? a.company.localeCompare(b.company)
          : (a.deadline || "9999").localeCompare(b.deadline || "9999") ||
            b.updated_at.localeCompare(a.updated_at),
    );
  const categories = [
    ...new Set(state.jobs.map((j) => j.role_category).filter(Boolean)),
  ];
  const restore = async (file) => {
    if (!file) return;
    try {
      if (file.size > 150 * 1024 * 1024)
        throw new Error("Backup exceeds 150 MB.");
      const restored = parseBackup(await file.text());
      setConfirmation({
        title: "Restore this backup?",
        body: `Replace this device's workspace with ${restored.tasks.length} tasks, ${restored.jobs.length} jobs, ${restored.materials.length} materials, ${restored.resumes.length} resumes, ${restored.reviews.length} reviews, ${restored.mail?.length || 0} saved emails and ${restored.interviewNotes?.length || 0} interview notes. Export your current backup first if needed.`,
        action: "Replace & restore",
        onConfirm: async () => {
          await mutate(() => restored,{replaceUsage:restored.daily_usage || {}});
          notify("Backup restored");
        },
      });
    } catch (e) {
      notify(
        e.name === "ZodError"
          ? "Invalid or unsupported backup. No data was changed."
          : e.message,
        true,
      );
    }
  };
  return (
    <div className="app-shell">
      <Alerts observed={observed} jobs={state.jobs} enter={()=>navigate("journey")} />
      {sidebar && (
        <button
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setSidebar(false)}
        />
      )}
      <aside className={`sidebar ${sidebar ? "is-open" : ""}`}>
        <a
          href="#"
          className="brand"
          onClick={(e) => {
            e.preventDefault();
            navigate("plan");
          }}
        >
          <span className="brand-mark">
            <ArrowUpRight size={22} />
          </span>
          <span>
            OfferFlow<span className="brand-dot">.</span>
          </span>
        </a>
        <div className="workspace-label">PERSONAL WORKSPACE</div>
        <nav>
          {NAV.map(([key, name, Icon]) => (
            <button
              className={section?.[0] === key ? "selected" : ""}
              key={key}
              aria-label={name}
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
            className={["settings","website"].includes(page) ? "selected" : ""}
            onClick={() => navigate("settings")}
          >
            <Settings2 size={18} />
            Settings & data
          </button>
          <div className="local-status">
            <span className="local-dot" />
            <div>
              <strong>Local workspace</strong>
              <span>Private. On your device.</span>
            </div>
            <HardDrive size={16} />
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb">
            <span className="mobile-menu">
              <IconButton
                title="Open navigation"
                icon={Menu}
                onClick={() => setSidebar(true)}
              />
            </span>
            <span className="muted">Workspace</span>
            <ChevronRight size={14} />
            <span>
              {section?.[1] || (page==="website"?"网站访问":"Settings & data")}
            </span>
          </div>
          <div className="topbar-right">
            <span className="save-indicator">
              <span className="local-dot" />
              {writing ? "Saving..." : "Saved locally"}
            </span>
            <span className="date-label">
              {new Date().toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
              })}
            </span>
          </div>
        </header>
        <main>
          {section?.[3] && <div className="sectionLinks" role="group" aria-label={section[1]+"视图"}>
            {section[3].map(([key,title])=><button key={key}
              aria-current={page===key?"page":undefined}
              onClick={()=>key==="tracker"?filterTracker():navigate(key)}>{title}</button>)}
          </div>}
          {(page==="linkedin" || page==="mynavi") && <LinkedIn key={page} mynavi={page==="mynavi"} state={state} mutate={mutate} notify={notify} open={open} />}
          {page==="guopin" && <Guopin state={state} jobs={state.jobs} open={open} mutate={mutate} notify={notify}/>}
          {page==="jp-direct" && <DirectJapan state={state} open={open} mutate={mutate} notify={notify} goResume={id=>{setResumeId(id);navigate("resumes")}}/>}
          {page==="applications" && <Applications list={shortlist} goQueue={region=>navigate("plan/queue/"+region)} goJapan={()=>navigate("jp-direct")} goGuopin={()=>navigate("guopin")} state={state} mutate={mutate} notify={notify} goJobs={()=>filterTracker()} goMynavi={()=>navigate("mynavi")} goLinked={()=>navigate("linkedin")} goAgent={()=>navigate("r_agent")} goResume={id=>{setResumeId(id);navigate("resumes")}}/>}

          {page==="website" && <><Button onClick={()=>navigate("settings")}>← 设置与数据</Button><WebsiteAnalytics /></>}
          {page==="daily" && <DailyActivity observed={observed} notes={state.interviewNotes} jobs={state.jobs} reviews={state.reviews} open={open} deleteItem={deleteItem} navigate={navigate}/>}
          {page==="tracker" && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">YOUR NEXT CHAPTER</div>
                  <h1>
                    全部岗位
                  </h1>
                </div>
                <div className="inline-actions">
                  <Button icon={Plus} variant="primary" onClick={()=>open("jobs",newJob())}>
                    Add opportunity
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
                    All applications{" "}
                    <span className="count">{active.length}</span>
                  </button>
                  <button
                    className={status === "actionable" ? "active" : ""}
                    onClick={() => filterTracker("actionable")}
                  >
                    To apply
                  </button>
                  <button
                    className={status === "interviewing" ? "active" : ""}
                    onClick={() => filterTracker("interviewing")}
                  >
                    Interviewing
                  </button>
                  <button
                    className={status === "offer" ? "active" : ""}
                    onClick={() => filterTracker("offer")}
                  >
                    Offers{" "}
                    {offers.length > 0 && (
                      <span className="count">{offers.length}</span>
                    )}
                  </button>
                  <button
                    className={view === "archived" ? "active" : ""}
                    onClick={() => {
                      filterTracker();
                      setView("archived");
                    }}
                  >
                    Archived
                  </button>
                </div>
                <IconButton
                  icon={Download}
                  title="Export filtered applications as CSV"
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
                  placeholder="Search company, role, or notes..."
                />
                <div className="toolbar-controls">
                  <Select
                    aria-label="Filter status"
                    empty="All statuses"
                    options={[{value:"awaiting",label:"等待企业回复（含已投递）"},{value:"actionable",label:"待申请（未过期）"},...STATUSES]}
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  />
                  <Button
                    icon={SlidersHorizontal}
                    className={filters ? "is-active" : ""}
                    onClick={() => setFilters(!filters)}
                  >
                    Filters
                  </Button>
                  <Select
                    aria-label="Sort applications"
                    value={sort}
                    onChange={(e) => setSort(e.target.value)}
                    options={[
                      { value: "deadline", label: "Deadline: soonest" },
                      { value: "updated", label: "Recently updated" },
                      { value: "company", label: "Company: A to Z" },
                    ]}
                  />
                </div>
              </div>
              {filters && (
                <div className="filter-row">
                  <Select
                    aria-label="Filter priority"
                    empty="All priorities"
                    options={PRIORITIES}
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                  />
                  <Select
                    aria-label="Filter category"
                    empty="All categories"
                    options={categories.map((v) => ({ value: v, label: v }))}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  />
                  <Select
                    aria-label="Filter location"
                    empty="All locations"
                    options={[
                      ...new Set(
                        state.jobs.map((j) => j.location).filter(Boolean),
                      ),
                    ].map((v) => ({ value: v, label: v }))}
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                  />
                  <Select
                    aria-label="Filter source"
                    empty="All sources"
                    options={[
                      ...new Set(
                        state.jobs.map((j) => j.source).filter(Boolean),
                      ),
                    ].map((v) => ({ value: v, label: v }))}
                    value={sourceFilter}
                    onChange={(e) => setSourceFilter(e.target.value)}
                  />
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={dueOnly}
                      onChange={(e) => setDueOnly(e.target.checked)}
                    />
                    Due in 7 days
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
                      ? "Due in the next 7 days"
                      : view === "open"
                        ? "Active opportunities"
                        : "Filters applied"}
                  </span>
                  <button onClick={() => filterTracker()}>
                    Clear filters <X size={12} />
                  </button>
                </div>
              )}
              <div className="table-wrap tracker-table-wrap">
                <table className="tracker-table">
                  <thead>
                    <tr>
                      <th>Status</th>
                      <th>Priority</th>
                      <th>Company / Role</th>
                      <th>Deadline</th>
                      <th>Next action</th>
                      <th>Location</th>
                      <th>Category</th>
                      <th>Open date</th>
                      <th>Source</th>
                      <th>Link</th>
                      <th>Materials</th>
                      <th>Notes</th>
                      <th>Updated</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allRows.map((job) => (
                      <tr key={job.id}>
                        <td>
                          <select
                            aria-label={`Status for ${job.company}`}
                            className={`status-select status-${job.status}`}
                            value={job.status}
                            disabled={!!writing}
                            onChange={(e) => {
                              const nextStatus = e.target.value;
                              perform((s) => {
                                const current = s.jobs.find(
                                  (j) => j.id === job.id,
                                );
                                return current
                                  ? upsert(s, "jobs", {
                                      ...current,
                                      status: nextStatus,
                                    })
                                  : s;
                              }, "Status updated");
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
                            aria-label={`Priority for ${job.company}`}
                            value={job.priority}
                            disabled={!!writing}
                            onChange={(e) => {
                              const p = e.target.value;
                              perform((s) => {
                                const current = s.jobs.find(
                                  (j) => j.id === job.id,
                                );
                                return current
                                  ? upsert(s, "jobs", {
                                      ...current,
                                      priority: p,
                                    })
                                  : s;
                              });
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
                          <Deadline job={job} observed={evidence(job)} />
                        </td>
                        <td>
                          <button
                            className="cell-note"
                            onClick={() => open("jobs", job)}
                          >
                            {job.next_action || (
                              <span className="muted">Add next action</span>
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
                          <ExternalLink url={job.job_link} children="Listing" />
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
                              title={`Edit ${job.company}`}
                              onClick={() => open("jobs", job)}
                            />
                            <IconButton
                              icon={job.is_archived ? ArchiveRestore : Archive}
                              title={
                                job.is_archived
                                  ? `Unarchive ${job.company}`
                                  : `Archive ${job.company}`
                              }
                              onClick={() =>
                                perform(
                                  (s) => {
                                    const current = s.jobs.find(
                                      (j) => j.id === job.id,
                                    );
                                    return current
                                      ? upsert(s, "jobs", {
                                          ...current,
                                          is_archived: !current.is_archived,
                                        })
                                      : s;
                                  },
                                  job.is_archived
                                    ? "Opportunity restored"
                                    : "Opportunity archived",
                                )
                              }
                            />
                            <IconButton
                              icon={Trash2}
                              title={`Delete ${job.company}`}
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
                {!allRows.length && (
                  <Empty
                    icon={BriefcaseBusiness}
                    title={
                      state.jobs.length
                        ? "No matching opportunities"
                        : "Your next opportunity starts here"
                    }
                    action={
                      <div className="inline-actions">
                        <Button
                          icon={Plus}
                          variant="primary"
                          onClick={() => open("jobs", newJob())}
                        >
                          Add opportunity
                        </Button>
                      </div>
                    }
                  />
                )}
              </div>
              <div className="table-footer">
                <span>
                  {allRows.length}{" "}
                  {allRows.length === 1 ? "opportunity" : "opportunities"}
                  {view === "archived" ? " archived" : ""}
                </span>
                <span>
                  <ShieldCheck size={13} />
                  Only on this device
                </span>
              </div>
            </>
          )}
          {page==="mail" && <Mailbox {...{state,mutate,notify,navigate,inbox,openJob}} />}
          {page==="interview" && <InterviewPrep {...{state,mutate,notify,navigate,openJob}} />}
          {page==="plan" && <Today observed={observed} inbox={inbox} state={state} mutate={mutate} notify={notify} jobs={state.jobs} {...{due,interviews,navigate,filterTracker,openJob}}/>}
          <div hidden={page!=="journey"}><Journey observed={observed} setResumeId={setResumeId} {...{state,mutate,notify,navigate}} /></div>
          {page === "r_agent" && <RAgent state={state} mutate={mutate} notify={notify} />}
          {page==="materials" && <InlineMaterials resumes={state.resumes} library={state.library} items={state.materials} mutate={mutate} deleteItem={deleteItem} notify={notify}/>}
          {page==="resumes" && <ResumeStudio state={state} mutate={mutate} notify={notify} deleteItem={deleteItem} selected={resumeId} select={setResumeId}/>}
          {page === "settings" && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">YOUR WORKSPACE</div>
                  <h1>Settings & data</h1>
                </div>
                <span className="version">v{version}</span>
              </div>
              <div className="settings-layout">
                <section className="settings-section"><ChartNoAxesCombined size={23}/><div><h2>网站访问</h2><Button onClick={()=>navigate("website")}>查看网站访问统计</Button></div></section>
                <section className="settings-section">
                  <HardDrive size={23} />
                  <div>
                    <h2>Local storage</h2>
                    <p>
                      Your workspace is stored in this browser on this device.
                      Clearing site data or switching browsers will not preserve
                      it. Keep a backup before making changes.
                    </p>
                    <div className="storage-counts">
                      <span>
                        <strong>{state.jobs.length}</strong> opportunities
                      </span>
                      <span>
                        <strong>{state.materials.length}</strong> materials
                      </span>
                      <span>
                        <strong>{state.resumes.length}</strong> resumes
                      </span>
                      <span>
                        <strong>{state.reviews.length}</strong> reviews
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
                              ? "Persistent storage enabled"
                              : "Browser did not grant persistent storage. Keep regular backups.",
                          );
                        } catch {
                          notify(
                            "Persistent storage is unavailable. Keep regular backups.",
                            true,
                          );
                        }
                      }}
                    >
                      Request persistent storage
                    </Button>
                  </div>
                </section>
                <section className="settings-section">
                  <Download size={23} />
                  <div>
                    <h2>Backup & restore</h2>
                    <p>
                      A backup includes your tasks, applications, materials, resume
                      drafts, original uploads, personal profiles, application answers, saved mail, interview notes, reviews, daily usage, and import preferences. Backup files
                      contain private information.
                    </p>
                    <div className="inline-actions">
                      <Button
                        icon={ArrowDownToLine}
                        variant="primary"
                        onClick={async () =>
                          download(
                            JSON.stringify(
                              {
                                app: "OfferFlow",
                                exported_at: new Date().toISOString(),
                                data: {...state,daily_usage:await readUsage()},
                              },
                              null,
                              2,
                            ),
                            `offerflow-backup-${today()}.json`,
                          )
                        }
                      >
                        Export full backup
                      </Button>
                      <label className="button file-button">
                        <ArrowUpFromLine size={16} />
                        Restore backup
                        <input
                          type="file"
                          aria-label="Restore backup"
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
                        Export jobs CSV
                      </Button>
                    </div>
                  </div>
                </section>
                <section className="settings-section">
                  <FlaskConical size={23} />
                  <div>
                    <h2>Fictional demo workspace</h2>
                    <p>
                      Sample records are fictional. Available only in an empty
                      workspace.
                    </p>
                    <Button
                      disabled={
                        !!(
                          state.jobs.length ||
                          state.materials.length ||
                          state.resumes.length ||
                          state.reviews.length ||
                          state.mail?.length || state.interviewNotes?.length || state.library?.length || state.tasks.length || state.imports.length || state.platforms?.length
                        )
                      }
                      onClick={() =>
                        perform((s) => {
                          if (
                            s.jobs.length ||
                            s.materials.length ||
                            s.resumes.length ||
                            s.reviews.length ||
                            s.mail?.length || s.interviewNotes?.length || s.library?.length || s.tasks.length || s.imports.length || s.platforms?.length
                          )
                            throw new Error(
                              "The workspace is no longer empty.",
                            );
                          return demoState();
                        }, "Fictional demo loaded")
                      }
                    >
                      Load demo data
                    </Button>
                  </div>
                </section>
                <section className="settings-section danger-section">
                  <Trash2 size={23} />
                  <div>
                    <h2>Clear local workspace</h2>
                    <p>
                      Permanently remove all OfferFlow records from this
                      browser. Export a backup first.
                    </p>
                    <Button
                      variant="danger-outline"
                      onClick={() =>
                        setConfirmation({
                          title: "Clear all local data?",
                          body: "All personal profiles, answers, tasks, applications, materials, resumes, reviews, usage history, and preferences in this browser will be deleted. This cannot be undone without a backup.",
                          action: "Delete all local data",
                          onConfirm: async () => {
                            await mutate(() => blankState(),{replaceUsage:{}});
                            notify("Local workspace cleared");
                          },
                        })
                      }
                    >
                      Clear workspace
                    </Button>
                  </div>
                </section>
              </div>
            </>
          )}
        </main>
        <footer className="workspace-footer">
          <span>OfferFlow</span>
          <span>A little more clarity. One opportunity at a time.</span>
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
 await save("resumes",r);setEditor(null);setResumeId(r.id);navigate("resumes")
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
            title="Dismiss notification"
            icon={X}
            onClick={() => setToast(null)}
          />
        </div>
      )}
    </div>
  );
}
