import JobGrade, {gradeBreakdown} from "./JobGrade";
import { useShortlist } from "./Shortlist";
import { canFavorite, ready, inJobView } from "./mypage";
import { searches } from "../extension/search";
import { useState, useEffect, useRef, useMemo } from "react";
import { analyze, importRagent, weights, rescoreJobs, strictConditions, verifyHistory } from "./ragent";
import { upsert } from "./model";
import "./ragent.css";

const names = [
  "信用风险模型", "AI 授信", "授信评分", "欺诈检测与机器学习", "金融数据科学",
  "金融 AI 开发", "模型验证", "量化与机器学习", "机器学习模型研发", "AI 研究员",
  "AI 博士", "机器学习算法开发", "信用风险与机器学习", "数理优化", "可解释 AI",
  "数据科学与 Python", "时间序列预测", "机器学习需求预测", "统计分析模型", "预测模型开发",
  "生成式 AI 研发", "自然语言处理与机器学习", "大模型微调", "AI 智能体研发", "金融模型风险",
  "英语与机器学习研发", "AI 与中文", "异常检测与机器学习", "博士数据分析", "数据科学潜力岗位",
  "AI 应用研究", "AI 社会应用", "AI 原型开发", "AI 概念验证", "AI 产品研发",
  "AI 新业务研发", "AI 解决方案开发", "机器学习实现", "AI 技术验证", "前沿 AI 研发",
  "可解释 AI（连写）", "AI 模型评估", "金融生成式 AI", "AI 模型治理", "AI 博士与博士后",
];
const applicationsPaused = false;
const grades = ["S", "A", "B", "C", "D"];
const statuses = {screened:"待投递", requested:"已应募", skipped:"已跳过", pending:"待核实", excluded:"已排除"};
const defaults = {group:"", grade:"", status:"screened", time:""};
const controls = [
  ["group", "搜索分组", "全部岗位", searches.map(([keyword], i) =>
    [String(i+1), String(i+1).padStart(2,"0")+" · "+(names[i] || keyword), keyword])],
  ["grade", "岗位等级", "全部等级", [...grades.map(g => [g, g+" 级"]),["匹配型","A · 匹配型"],["挑战型","A · 挑战型"]]],
  ["status", "岗位状态", "全部状态", Object.entries(statuses)],
  ["time", "时间", "全部时间", [["today","今日新增"],["yesterday","昨日新增"]]],
];

function initialFilters() {
  const params = new URLSearchParams(location.search);
  const group = Number(params.get("group"));
  return {...defaults, group: searches[group-1] ? String(group) : "",
    time: params.get("view") === "yesterday" ? "yesterday" : ""};
}

export default function RAgent({ state, mutate, notify }) {
  const list = useShortlist();
  const [interest, setInterest] = useState({});
  useEffect(() => {
    function receive({ detail }) {
      if (detail.summary) {
        setMessage(detail.summary);
        return;
      }
      if (detail.pending) setMessage("正在核对官网收藏…");
      if (detail.saved) setMessage("官网已确认收藏");
      setInterest((prev) => ({ ...prev, [detail.id]: detail }));
      if (detail.saved) localStorage.setItem("ragent-star-" + detail.id, "1");
      if (detail.error) setMessage(detail.error);
    }
    window.addEventListener("offerflow-interest", receive);
    return () => window.removeEventListener("offerflow-interest", receive);
  }, []);
  const [profile] = useState(() => {
    try {
      return {
        ...JSON.parse(localStorage.getItem("offerflow-ragent-profile") || "{}"),
        ...import.meta.env.EXPERIENCE_DEFAULTS,
      };
    } catch {
      return import.meta.env.EXPERIENCE_DEFAULTS || {};
    }
  });
  const lastKey = "offerflow-filtered-last-search";
  const [last, setLast] = useState(() => localStorage.getItem(lastKey));
  const dateKey = () =>
    new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
  const [pageIds, setPageIds] = useState(
    () =>
      new Set(
        JSON.parse(localStorage.getItem("ragent-new-" + dateKey()) || "[]"),
      ),
  );

  const [filters, setFilters] = useState(initialFilters);
  const [conditions,setConditions] = useState(() => {
    try { return {...strictConditions,...JSON.parse(localStorage.getItem("ragent-conditions"))}; }
    catch { return strictConditions; }
  });
  const [rescoring,setRescoring] = useState(false);
  const [extensionReady,setExtensionReady] = useState(false);
  const [historyReady,setHistoryReady] = useState(false);
  const [checking,setChecking] = useState("");
  const stopCheck=useRef(false);
  useEffect(()=>()=>{stopCheck.current=true;},[]);
  async function checkHistory(scope) {
    if (!historyReady || checking || syncing) return;
    stopCheck.current=false;
    const remaining=scope ? [...scope.keys()].map(platform_id=>({r_agent:{platform_id}})) :
      jobs.filter(j=>j.r_agent?.searchGroups?.some(n=>n===5||n===6) && !j.r_agent.verifiedAt && j.analysis.facts.technical===true && inJobView(j,"pending",pageIds)).sort((a,b)=>b.analysis.score-a.analysis.score);
    setChecking("正在连接");
    try {
      const saveRows=part=>mutate(state=>{
        if (scope) {
          const known = new Set(state.jobs.map(j=>j.r_agent?.platform_id));
          const incoming=part.filter(r=>!known.has(r.id)&&r.title&&r.description).map(r=>({
            ...r,platform_id:r.id,role:r.title,location:scope.get(r.id).location,
            job_link:"https://mypage.r-agent.com/joboffers/"+r.id+"?job_referral=jobSearch",
            searchGroups:scope.get(r.id).groups,
          }));
          if (incoming.length) state=importRagent(state,incoming,profile,weights).state;
        }
        return verifyHistory(state,part,profile);
      });
      await navigator.locks.request("offerflow-history",{ifAvailable:true},async lock=>{
        if (!lock) throw Error("另一窗口正在核实");
        let batch=[], errors=0, i=0;
        for (const job of remaining) {
          if(i && !stopCheck.current) await new Promise(r=>setTimeout(r,6000));
          if (stopCheck.current) break;
          const id=job.r_agent.platform_id;
          setChecking("核实中 "+(++i)+" / "+remaining.length);
          const row=await new Promise(resolve=>{
            function finish({detail}) {
              clearTimeout(timer);
              window.removeEventListener("offerflow-history-result",finish);
              resolve(detail);
            }
            const timer=setTimeout(()=>finish({detail:{error:"offline"}}),45000);
            window.addEventListener("offerflow-history-result",finish);
            window.dispatchEvent(new CustomEvent("offerflow-history-check",{detail:id}));
          });
          if (row?.id===id && row.company) {
            const existing=jobs.find(j=>j.r_agent?.platform_id===id);
            // Older extensions can read the referral badge as the title.
            if (existing && /^(企業スカウト|アドバイザー紹介)$/.test(row.title) &&
                row.company.normalize("NFKC").trim()===existing.role.normalize("NFKC").trim()) {
              row.title=existing.role;
              row.company=existing.company;
            }
            batch.push(row);errors=0;
          }
          else errors++;
          if (errors>=1 || ["login","offline","busy"].includes(row?.error)) {
            stopCheck.current=true;
            setMessage("核实已暂停，请检查官网登录和扩展连接。");
          }
          if (batch.length>=10 || stopCheck.current || i===1) {
            const part=batch;
            await saveRows(part);
            batch=[];
          }
        }
        if (batch.length) await saveRows(batch);
        if (!stopCheck.current) setMessage("本轮结束，未核实的记录可再次续查。");
      });
    } catch(e) {setMessage(e.message);}
    finally {setChecking("");}
  }
  const [report,setReport] = useState(null);
  async function rescore(scoped=false) {
    setRescoring(true);
    try {
      const groups = j => [...(memberships.get(String(j.r_agent?.platform_id)) || [])].filter(g=>+g>=1 && +g<=(scoped ? 10 : searches.length));
      const include = j => !scoped || (groups(j).length>0 &&
        (scoped !== "weekend" || j.r_agent?.analysis?.failed?.includes("周六日双休")));
      const changes=[];
      const next = await mutate(s => {
        const result=rescoreJobs(s,profile,include);
        result.jobs.forEach((j,i)=>{
          if(j===s.jobs[i]) return;
          const prev=s.jobs[i].r_agent.analysis, current=j.r_agent.analysis;
          changes.push([groups(j).join("/"),j.company,j.role,prev?.grade??"?",current.grade,prev?.score??"",current.score,current.eligibility,j.job_link,current.gradeType,current.risks.join(" / "),prev?.failed?.includes("周六日双休") ? (current.facts.weekend===true ? "通过" : current.facts.weekend===false ? "仍不符合" : "待核实") : "",[...new Set([j.r_agent.description,j.r_agent.evidence].join("\n").split("\n").filter(l=>/休日出勤|土曜|日曜|土日|休日勤務|休日出社/.test(l)))].join(" / ")]);
        });
        return result;
      }, {ratingsOnly:true});
      setReport(changes);
      const rated = changes;
      const counts = grades.map(g=>g+" "+rated.filter(row=>row[4]===g).length);
      setMessage((profile.resume_rules ? "履历匹配" : "默认条件")+"重评完成 "+rated.length+" · "+counts.join(" / ")+" · 已备份，投递记录核对一致");
    } catch(e) { notify(e.message,true); }
    finally { setRescoring(false); }
  }
  const filter = filters.time;
  function changeFilters(next) {
    setSelected([]);
    setConfirm(false);
    setFilters(next);
  }
  const yesterday = new Date(Date.parse(dateKey()) - 86400000).toISOString().slice(0, 10);
  const snapshot = filter === "yesterday" ? localStorage.getItem("ragent-new-" + yesterday) : null;
  const previousIds = useMemo(() => {
    if (filter !== "yesterday") return new Set();
    if (snapshot !== null) return new Set(JSON.parse(snapshot));
    const start = Date.parse(yesterday + "T00:00:00+09:00");
    return new Set(state.jobs.filter(j => {
      const time = Date.parse(j.created_at);
      return j.r_agent && time >= start && time < start + 86400000;
    }).map(j => j.r_agent.platform_id));
  }, [filter, snapshot, yesterday, state.jobs]);
  const [selected, setSelected] = useState([]);

  const [confirm, setConfirm] = useState(false);
  const previousSelection = useRef([]);
  function preview(ids) {
    previousSelection.current = selected;
    setSelected(ids);
    setConfirm(true);
  }
  const [message, setMessage] = useState("");
  const [declined, setDeclined] = useState(null);
  const [preferences, setPreferences] = useState(() =>
    JSON.parse(localStorage.getItem("ragent-preferences") || "{}"),
  );
  const verified = useMemo(
    () =>
      new Set(
        list?.rows.filter((r) => r.observed === "requested").map((r) => r.id),
      ),
    [list],
  );
  const jobs = useMemo(
    () =>
      state.jobs
        .filter((j) => j.source === "R-Agent")
        .map((j) => {
          const analysis = analyze(j, profile, weights, conditions);
          return {
            ...j,
            analysis,
            r_agent: j.r_agent
              ? {
                  ...j.r_agent,
                  analysis,
                  observed: verified.has(j.r_agent.platform_id)
                    ? "requested"
                    : j.r_agent.observed,
                }
              : undefined,
          };
        }),
    [state.jobs, profile, verified, conditions],
  );

  const companyKey = name => name.normalize("NFKC").replace(/\s/g,"").toLowerCase();
  const history = useMemo(() => {
    const index = new Map();
    for (const job of jobs) {
      if (!job.company || !inJobView(job,"requested",pageIds)) continue;
      const key = companyKey(job.company);
      if (!index.has(key)) index.set(key,[]);
      index.get(key).push(job);
    }
    return index;
  },[jobs,pageIds]);

  const reviewPool = useMemo(() => jobs.filter(j =>
    j.r_agent?.searchGroups?.some(g=>g>=31 && g<=45)), [jobs]);
  const outstanding = reviewPool.filter(j => !j.r_agent.verifiedAt &&
    !j.is_archived && ["to_review","to_apply"].includes(j.status) &&
    !inJobView(j,"requested",pageIds) && j.analysis.facts.holidays!==false);
  const topReady = reviewPool.filter(j => ready(j) && ["S","A"].includes(j.analysis.grade))
    .sort((a,b)=>b.analysis.score-a.analysis.score);
  function resumePool() {
    const scope = new Map();
    for (const j of outstanding.sort((a,b)=>b.analysis.score-a.analysis.score)) {
      scope.set(j.r_agent.platform_id,{groups:j.r_agent.searchGroups,location:j.location});
    }
    if (scope.size) checkHistory(scope);
  }

  function remember(reason) {
    const key = declined.company + "|" + declined.role;
    const next = { ...preferences, [key]: reason };
    setPreferences(next);
    localStorage.setItem("ragent-preferences", JSON.stringify(next));
    setDeclined(null);
  }
  function downrank(j) {
    return Object.entries(preferences).some(([key, reason]) => {
      const [company, title] = key.split("|");
      if (reason === "公司") return company === j.company;
      if (reason === "方向")
        return [
          "営業",
          "管理職",
          "マネージャー",
          "インフラ",
          "コンサル",
          "品質",
          "生産",
          "データ基盤",
        ].some((t) => title.includes(t) && j.role.includes(t));
      return false;
    })
      ? 1
      : 0;
  }
  const [legacy, setLegacy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const applying = useRef(false);
  const importing = useRef(false);
  const snapshotKey = "ragent-snapshot-time";
  function poll(refresh = false) {
    if (applying.current || importing.current) return;
    window.dispatchEvent(
      new CustomEvent("offerflow-poll", {
        detail: {
          type: refresh || "status",
          conditions,
          time: Number(localStorage.getItem(snapshotKey)),
        },
      }),
    );
  }
  function sync(type) {
    setSelected([]);
    setMessage("已请求刷新，若无响应请重新加载扩展");
    poll(type);
  }
  useEffect(() => {
    let day = dateKey();
    async function receive({ detail }) {
      if (importing.current || applying.current) return;
      if (!detail.progress && !detail.error) {
        setLegacy(!detail.manualOnly);
        setExtensionReady(!!detail.conditionSearch);
        setHistoryReady(!!detail.historyCheck);
        if (!detail.manualOnly) {
          setSyncing(false);
          return;
        }
      }
      setSyncing(!!detail.progress);
      if (detail.error || detail.progress) {
        setMessage(detail.error || detail.progress);
        return;
      }
      const data = detail.snapshot;
      if (
        !data ||
        data.date !== dateKey() ||
        data.time <= Number(localStorage.getItem(snapshotKey))
      )
        return;
      importing.current = true;
      try {
        const { rows, groups, errors, time } = data;
        if (groups) {
          await mutate((s) => rescoreJobs(importRagent(s, rows, profile, weights).state,profile));
          const ids = rows
            .filter(
              (r) => r.isNew && (!data.started || data.started === data.date),
            )
            .map((r) => r.platform_id);
          localStorage.setItem("ragent-new-" + data.date, JSON.stringify(ids));
          setPageIds(new Set(ids));
          const scope = new Set(rows.map((r) => r.platform_id));
          if (data.full || localStorage.getItem("ragent-full-ids")) {
            if (!data.full)
              for (const id of JSON.parse(
                localStorage.getItem("ragent-full-ids") || "[]",
              ))
                scope.add(id);
            localStorage.setItem("ragent-full-ids", JSON.stringify([...scope]));
          }
          setSelected([]);
          setConfirm(false);
          const stamp =
            data.date +
            " " +
            new Date(time).toLocaleTimeString("ja-JP", {
              timeZone: "Asia/Tokyo",
            });
          localStorage.setItem(lastKey, stamp);
          setLast(stamp);
        }
        const summary =
          (data.full ? "全量搜索 " : "新着搜索 ") +
          groups +
          "/" +
          (data.total || 15) +
          " 组，薪资排除 " +
          (data.salaryExcluded || 0) +
          " 条，去重筛选后 " +
          rows.length +
          " 条，停止招聘 " +
          rows.filter((r) => r.observed === "closed").length +
          " 条" +
          (errors.length
            ? "，" + errors.length + " 项未完成，请手动重试。" + errors[0]
            : "");
        setMessage(summary);
        localStorage.setItem("ragent-summary-" + data.date, summary);
        localStorage.setItem(snapshotKey, String(time));
      } catch (e) {
        setMessage(e.message);
      } finally {
        importing.current = false;
      }
    }
    window.addEventListener("offerflow-result", receive);
    setMessage(localStorage.getItem("ragent-summary-" + day) || "");
    function tick() {
      if (day !== dateKey()) {
        day = dateKey();
        setPageIds(new Set());
        setSelected([]);
        setConfirm(false);
        setMessage("");
      }
      poll();
    }
    tick();
    const interval = setInterval(tick, 5000);
    return () => {
      clearInterval(interval);
      window.removeEventListener("offerflow-result", receive);
    };
  }, [profile]);
  function applyBatch() {
    if (applicationsPaused || !applyReady || !confirm || saving || checking || rescoring) return;
    if (syncing || applying.current || importing.current || !batch.length)
      return;
    const rows = batch.map((j) => ({
      platform_id: j.r_agent.platform_id,
      job_link: j.job_link,
      description: j.r_agent.description,
    }));
    const pending = new Set(rows.map((r) => r.platform_id));
    applying.current = true;
    setSyncing(true);
    setConfirm(false);
    setSelected([]);
    let count = 0,
      review = 0,
      problem = "",
      chain = Promise.resolve();
    function receive({ detail }) {
      clearTimeout(timeout);
      if (detail.error) problem = detail.error;
      if (detail.done) {
        window.removeEventListener("offerflow-manual-result", receive);
        chain.finally(() => {
          applying.current = false;
          setSyncing(false);
          setMessage(
            problem ||
              (detail.cancel
                ? "已取消"
                : "官网显示已应募 " +
                  count +
                  " 条，待核实 " +
                  review +
                  " 条，未处理 " +
                  pending.size +
                  " 条。请核对保留的官网页面。"),
          );
        });
        return;
      }
      if (!pending.delete(detail.id)) return;
      if (detail.observed === "requested") count++;
      if (detail.observed === "review") review++;
      setMessage("正在逐一核实，剩余 " + pending.size + " 条");
      chain = chain
        .then(() =>
          mutate((s) => ({
            ...s,
            jobs: s.jobs.map((j) =>
              j.r_agent?.platform_id === detail.id
                ? {
                    ...j,
                    r_agent: {
                      ...j.r_agent,
                      observed: detail.observed,
                      analysis_hash: "",
                    },
                  }
                : j,
            ),
          })),
        )
        .catch((e) => {
          problem = e.message;
        });
    }
    const timeout = setTimeout(
      () =>
        receive({
          detail: {
            done: true,
            error: "请在 Chrome 扩展管理页重新加载 OfferFlow R-Agent Extension v1.4.6，再刷新本页",
          },
        }),
      6000,
    );
    window.addEventListener("offerflow-manual-result", receive);
    window.dispatchEvent(
      new CustomEvent("offerflow-manual-v2", { detail: rows }),
    );
  }
  const [savedLists] = useState(() => {
    const result = {};
    for (const pair of ["23", "45", "67"]) {
      try {
        const data = JSON.parse(localStorage.getItem("ragent-list-" + pair));
        if (Array.isArray(data?.rows)) result[pair] = data;
      } catch {}
    }
    return result;
  });
  const [legacyGroups, setLegacyGroups] = useState({});
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    fetch("/private/groups89.json", { cache:"no-store" })
      .then(r => r.json()).then(setLegacyGroups).catch(() => {});
  }, []);
  const memberships = useMemo(() => {
    const index = new Map();
    function add(id, group) {
      if (!id || !searches[Number(group)-1]) return;
      const key = String(id);
      if (!index.has(key)) index.set(key, new Set());
      index.get(key).add(String(Number(group)));
    }
    for (const g of [8,9]) {
      for (const id of legacyGroups[g] || []) add(id, g);
    }
    for (const key of ["1011","1213"]) {
      try {
        const data = JSON.parse(localStorage.getItem("ragent-"+key));
        for (const row of data?.rows || []) {
          for (const g of [].concat(row.group)) add(row.id,g);
        }
      } catch {}
    }
    for (const [pair, data] of Object.entries({...savedLists, "12":list})) {
      for (const row of data?.rows || []) {
        for (const g of [].concat(row.group ?? [])) {
          // Early batches used "12" to mean both 1 and 2.
          if (String(g) === pair) pair.split("").forEach(n => add(row.id,n));
          else if (pair.includes(String(Number(g)))) add(row.id,g);
        }
      }
    }
    for (const j of jobs) {
      for (const g of j.r_agent?.searchGroups || []) add(j.r_agent.platform_id,g);
    }
    return index;
  }, [jobs, legacyGroups, savedLists, list]);
  const visible = jobs
    .filter(j => {
      const id = j.r_agent?.platform_id;
      if (filters.group && !memberships.get(id)?.has(filters.group)) return false;
      if (filters.grade && j.analysis.grade !== filters.grade && j.analysis.gradeType !== filters.grade) return false;
      if (filters.status && !inJobView(j,filters.status,pageIds)) return false;
      if (!filter) return true;
      return (filter === "today" ? pageIds : previousIds).has(id);
    })
    .sort(
      (a, b) =>
        b.analysis.score - a.analysis.score ||
        downrank(a) - downrank(b) ||
        b.created_at.localeCompare(a.created_at),
    );
  async function update(job, changes) {
    try {
      await mutate((s) => upsert(s, "jobs", { ...job, ...changes }));
    } catch (e) {
      notify(e.message, true);
    }
  }
  async function decline(job) {
    await update(job, { status: "abandoned" });
    setDeclined(job);
    setSelected((ids) => ids.filter((id) => id !== job.id));
  }
  const nextQueued = visible.find((j) => j.status === "to_apply" && ready(j));
  const batch = visible.filter((j) => ready(j) && selected.includes(j.id));
  const allEligible = visible.filter((j) => ready(j));
  const cAndAbove = allEligible.filter((j) =>
    ["S", "A", "B", "C"].includes(j.analysis.grade),
  );
  const bAndAbove = cAndAbove.filter((j) => j.analysis.grade !== "C");
  const aAndAbove = bAndAbove.filter((j) => j.analysis.grade !== "B");
  const saving = Object.values(interest).some((v) => v.pending);
  const groupFor = (id) =>
    savedLists["23"]?.rows.find((row) => row.id === id)?.group ||
    list?.rows.find((row) => row.id === id)?.group;
  const abc = allEligible.filter((j) =>
    ["A", "B", "C"].includes(j.analysis.grade),
  );
  const unsaved = visible.filter(
    (j) =>
      canFavorite(j) &&
      !interest[j.r_agent.platform_id]?.saved &&
      !localStorage.getItem("ragent-star-" + j.r_agent.platform_id),
  );
  const selectedStars = unsaved.filter((j) => selected.includes(j.id));
  const sStars = new Set(
    unsaved
      .filter(
        (j) =>
          j.analysis.grade === "S" &&
          !j.is_archived &&
          ["to_review", "to_apply"].includes(j.status),
      )
      .map((j) => j.id),
  );
  const gradeBridge =
    document.documentElement.dataset.offerflowInterest === "3";
  const applyReady = document.documentElement.dataset.offerflowApply === "confirm-v2";
  function checkCollector() {
    if (document.documentElement.dataset.offerflowInterest !== "3")
      setMessage("请重载 OfferFlow R-Agent Extension v1.4.6 扩展并刷新页面");
  }
  async function queueBatch() {
    const ids = new Set(batch.map((j) => j.id));
    try {
      await mutate((s) => ({
        ...s,
        jobs: s.jobs.map((j) =>
          ids.has(j.id) &&
          ready(j) &&
          !["applied", "abandoned", "rejected"].includes(j.status) &&
          j.status !== "to_apply"
            ? {
                ...j,
                status: "to_apply",
                updated_at: new Date().toISOString(),
                events: [
                  ...j.events,
                  { status: "to_apply", at: new Date().toISOString() },
                ],
              }
            : j,
        ),
      }));
      setConfirm(false);
      setSelected([]);

      setMessage(
        "已加入应募队列。请在 R-Agent 官网完成操作，并核实「応募依頼済み」及后续状态。",
      );
    } catch (e) {
      notify(e.message, true);
    }
  }

  return (
    <div className="ragent">
      <h1>R-Agent 岗位筛选</h1>
      <div>
        官网已核实 {jobs.filter(j=>j.r_agent?.verifiedAt).length} / {jobs.length}
        {checking ? <>{checking}<button onClick={()=>{stopCheck.current=true;}}>暂停核实</button></> :
          <button disabled={!historyReady || syncing || rescoring} onClick={()=>checkHistory()}>低频核实 05、06 组技术候选</button>}
        <details>
          <summary>按编号核实</summary>
          <form onSubmit={async e=>{
            e.preventDefault();
            const scope=new Map(), groups=new Map(), cards=[];
            const existing=new Map(jobs.map(j=>[j.r_agent?.platform_id,j]));
            for (const line of e.currentTarget.elements.batchIds.value.trim().split("\n")) {
              const [id, group, action, location="", json]=line.split("|");
              if (!/^\d+$/.test(id) || !/^\d+(,\d+)*$/.test(group) ||
                  !group.split(",").every(n=>searches[Number(n)-1])) return setMessage("请检查编号和组号");
              const item={groups:group.split(",").map(Number),location};
              groups.set(id,item);
              if(action==="card"){
                const [company,role,salary,days]=JSON.parse(decodeURIComponent(json));
                if(!company || !role || !Number.isInteger(days)) return setMessage("请检查岗位信息");
                const old=existing.get(id);
                if(!old) cards.push({company,role,location,salary,holidayDays:days||undefined,
                  platform_id:id,searchGroups:item.groups,observed:"review",
                  job_link:"https://mypage.r-agent.com/joboffers/"+id+"?job_referral=jobSearch"});
                if(old?.r_agent.verifiedAt || old?.r_agent.observed==="requested" ||
                  old?.status==="applied" || old?.status==="abandoned" || old?.is_archived ||
                  (days && days<120)) continue;
              }
              if(action!=="skip") scope.set(id,item);
            }
            await mutate(s=>{
              const ids=new Set(s.jobs.map(j=>j.r_agent?.platform_id));
              const merged=importRagent(s,cards.filter(r=>!ids.has(r.platform_id)),profile,weights).state;
              return rescoreJobs({...merged,jobs:merged.jobs.map(j=>{
              const item=groups.get(j.r_agent?.platform_id);
              if(!item || j.source!=="R-Agent") return j;
              return {...j,r_agent:{...j.r_agent,searchGroups:[...new Set([...(j.r_agent.searchGroups||[]),...item.groups])]}};
              })},profile,j=>groups.has(j.r_agent.platform_id));
            });
            setMessage("已保存 "+groups.size+" 个岗位，需低频核实 "+scope.size+" 个");
            if(scope.size) await checkHistory(scope);
          }}>
            <textarea name="batchIds" aria-label="岗位编号清单" placeholder="岗位编号|组号|check 或 skip|地点" required/>
            <button disabled={!historyReady||!!checking||syncing||rescoring}>保存分组并低频核实</button>
            <button type="button" disabled={!historyReady||!!checking||syncing||rescoring||!filters.group}
              onClick={()=>{
                const scope=new Map();
                for(const j of jobs){
                  const a=j.r_agent;
                  if(!a?.searchGroups?.includes(Number(filters.group)) || a.verifiedAt ||
                    a.observed==="requested" || j.is_archived || !["to_review","to_apply"].includes(j.status) ||
                    j.analysis.facts.holidays===false) continue;
                  scope.set(a.platform_id,{groups:a.searchGroups,location:j.location});
                }
                if(scope.size) checkHistory(scope);
              }}>续查当前组未核实岗位</button>
          </form>
        </details>
        {!historyReady && <small>请重新加载扩展及本页</small>}
        {!!reviewPool.length && <>
          <button disabled={!historyReady || !!checking || syncing || rescoring || !outstanding.length}
            onClick={resumePool}>续查 31–45 组（{outstanding.length}）</button>
          <details>
            <summary>31–45 组 S/A 待投递（{topReady.length}）</summary>
            <table><tbody>{topReady.map(j=><tr key={j.id}>
              <td>{j.analysis.grade} {j.analysis.score} {j.analysis.gradeType}</td>
              <td>{j.company}</td>
              <td><a href={j.job_link} target="_blank" rel="noreferrer">{j.role}</a></td>
              <td>{j.r_agent.salary}</td><td>{j.location}</td>
              <td>{j.r_agent.verifiedAt || "历史收录"}</td>
            </tr>)}</tbody></table>
          </details>
        </>}
      </div>
      <fieldset className="ragent-conditions">
        <legend>搜索条件</legend>
        {Object.entries({technical:"仅技术职",weekend:"周六日双休",holidays:"年休 ≥ 120 天",permanent:"仅正社员"}).map(([key,label]) =>
          <label key={key}>
            <input type="checkbox" checked={conditions[key]} disabled={syncing || rescoring}
              onChange={e=>{
                const next={...conditions,[key]:e.target.checked};
                localStorage.setItem("ragent-conditions",JSON.stringify(next));
                setConditions(next);
                changeFilters(filters);
              }}/>
            {label}
          </label>
        )}
        {applicationsPaused ? <strong>投递已暂停</strong> :
          !applyReady && <strong>应募前请重新加载扩展 v1.4.8 并刷新本页</strong>}
      </fieldset>
      {!extensionReady && <small>请重新加载 Chrome 扩展及本页后再刷新岗位。</small>}
      <div className="ragent-controls">
        <span>{visible.length} 个岗位</span>
        {profile.resume_rules?.strictEvidence && <button disabled={syncing || rescoring || !!checking || !legacyGroups[8]} onClick={()=>rescore(true)}>重评第 1–10 组</button>}
        {profile.resume_rules?.strictEvidence && <button disabled={syncing || rescoring || !!checking || !legacyGroups[8]} onClick={()=>rescore("weekend")}>复核第 1–10 组周末排除项</button>}
        {report && <details><summary>评级变化（{report.length}）</summary>
          {report.filter(row=>row[11] && row[11]!=="仍不符合").map(row=>
            <p key={row[8]} title={row[12]}>周末{row[11]} · {row[1]} {row[2]} · {row[3]} → {row[4]} · {row[7]}</p>)}
          <pre>{["All",...searches.map((_,i)=>String(i+1))].map(g=>{
            const rows=report.filter(r=>g==="All"||r[0].split("/").includes(g));
            const counts={};
            for (const row of rows) {
              const k=row[3]+">"+row[4];
              counts[k]=(counts[k]||0)+1;
            }
            return g+" "+rows.length+" "+JSON.stringify(counts);
          }).join("\n")}</pre>
          <button onClick={()=>{
            const csv=[["Groups","Company","Role","Old grade","New grade","Old score","New score","Eligibility","URL","A type","Risks","Weekend review","Weekend evidence"],...report]
              .map(row=>row.map(v=>'"'+String(v).replace(/^[=+@-]/,v=>"'"+v).replaceAll('"','""')+'"').join(",")).join("\r\n");
            const a=document.createElement("a");
            a.href=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv"}));
            a.download="OfferFlow-ratings-"+Date.now()+".csv";
            a.click();
            setTimeout(()=>URL.revokeObjectURL(a.href),10000);
          }}>导出评级对照 CSV</button>
        </details>}
        <button disabled={syncing || rescoring || !Object.values(conditions).every(Boolean)} onClick={()=>rescore()}>
          {rescoring ? "重新评分中…" : "重新评分全部岗位"}
        </button>
        {
          !syncing &&
          (filter === "yesterday" ? (
            <small>{yesterday} {snapshot === null ? "无新着快照，按本地首次收录" : "新着"}共 {previousIds.size} 条（含已处理） · 最近搜索 {last || "无记录"}</small>
          ) : filter === "today" ? (
            <small>
              {dateKey()} 新着共 {pageIds.size} 条（含已处理）
            </small>
          ) : (
            last && <small>更新于 {last}</small>
          ))}
        <button
          disabled={!!checking || syncing || legacy || !extensionReady || rescoring}
          onClick={() => sync("refresh-new")}
        >
          刷新新着
        </button>
        <button disabled={!!checking || syncing || legacy || !extensionReady || rescoring} onClick={() => sync("refresh")}>
          {applying.current ? "应募处理中…" : syncing ? "搜索中…" : "全量刷新"}
        </button>
        {selected.length > 0 && (
          <button onClick={() => setSelected([])}>清空选择</button>
        )}
      </div>
      <div className="ragent-filters">
        {controls.map(([key,label,all,options]) => (
          <label key={key}>{label}
            <select aria-label={label} value={filters[key]}
              onChange={e => changeFilters({...filters,[key]:e.target.value})}>
              <option value="">{all}</option>
              {options.map(([value,text,keyword]) =>
                <option key={value} value={value} title={keyword}>{text}</option>)}
            </select>
          </label>
        ))}
        <button onClick={() => {
          localStorage.removeItem("ragent-conditions");
          setConditions(strictConditions);
          changeFilters(defaults);
        }}>重置筛选</button>
      </div>
      <p>{grades.map(g => g+" "+visible.filter(j => j.analysis.grade === g).length).join("　")}</p>
      <small>全库 {jobs.length} · {Object.entries(statuses).map(([key,label]) =>
        label+" "+jobs.filter(j=>inJobView(j,key,pageIds)).length).join(" · ")}</small>
      {legacy ? (
        <p>
          当前仍连接旧版扩展，正在显示本地记录。请在 Chrome 扩展管理页重新加载
          OfferFlow R-Agent Extension v1.4.6，再刷新本页以启用手动搜索。
        </p>
      ) : (
        message && <p>{message}</p>
      )}
      {declined && (
        <div>
          已跳过 {declined.company}。同分时降低类似岗位的排名？
          <button onClick={() => remember("公司")}>同公司</button>
          <button onClick={() => remember("方向")}>类似职务</button>
          <button onClick={() => setDeclined(null)}>不调整</button>
        </div>
      )}
      {!visible.length && <p>没有符合当前条件的岗位</p>}
      <div className="ragent-scroll">
        <table>
          <thead>
            <tr>
              <th></th>
              <th>等级 / 分数</th>
              <th>公司 / 岗位</th>
              <th>年薪</th>
              <th>地点</th>
              <th>必須</th>
              <th>技能</th>
              <th>经验</th>
              <th>英语</th>
              <th>中文</th>
              <th>日语</th>
              <th>状态</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((j) => (
              <tr
                key={j.id}
                data-favorite-grade={sStars.has(j.id) ? "S" : undefined}
              >
                <td>
                  <input
                    type="checkbox"
                    disabled={
                      saving || syncing || (!ready(j) && !canFavorite(j))
                    }
                    checked={selected.includes(j.id)}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, j.id]
                          : selected.filter((id) => id !== j.id),
                      )
                    }
                  />
                </td>
                <td title={gradeBreakdown(j.analysis)}>
                  <JobGrade analysis={j.analysis}/>
                </td>
                <td>
                  <strong>{j.company}</strong>
                  {history.has(companyKey(j.company)) && <details>
                    <summary style={{cursor:"pointer"}}>同公司已投递 {history.get(companyKey(j.company)).length} 个岗位</summary>
                    {history.get(companyKey(j.company)).map(old=>
                      <div key={old.id}>
                        {old.applied_date || old.requested_at?.slice(0,10)}{" "}
                        <a href={old.job_link} target="_blank" rel="noreferrer">{old.role}</a>
                      </div>)}
                  </details>}
                  <br />
                  {j.role}
                  <div>{j.analysis.facts.days ? "年休 "+j.analysis.facts.days+" 天" : ""}
                    {j.analysis.facts.weekend && " 土日休み"}
                    {j.analysis.facts.permanent && " 正社員"}
                  </div>
                  <div style={{ color: "#146452", whiteSpace: "normal" }}>
                    {j.analysis.reasons.join(" · ")}
                  </div>
                  <div style={{ color: "#915214", whiteSpace: "normal" }}>
                    {j.analysis.risks.join(" · ")}
                  </div>
                  <div style={{ color: "#915214", whiteSpace: "normal" }}>
                    {j.r_agent?.review_note}
                  </div>
                </td>
                <td>{j.r_agent?.salary || "未明确"}</td>
                <td>{j.location || "未明确"}</td>
                <td title={j.analysis.unverified.join("\n")}>{j.analysis.points.requirements}/{weights.requirements}</td>
                <td>{j.analysis.points.skills}/{weights.skills}</td>
                <td>{j.analysis.points.experience}/{weights.experience}</td>
                <td>{j.analysis.points.english}/3</td>
                <td>{j.analysis.points.chinese}/1</td>
                <td>
                  {j.analysis.japaneseExcluded
                    ? "日语排除"
                    : j.analysis.points.japanese + "/1"}
                </td>
                <td>
                  {inJobView(j,"requested",pageIds) ? "已应募" :
                    j.status === "abandoned" ? "已跳过" :
                    j.is_archived ? "已归档" :
                    j.r_agent?.observed === "closed" ? "已截止" :
                    j.analysis.eligibility === "exclude" ? "已排除" :
                    ready(j) ? (j.status === "to_apply" ? "待投递 · 已排队" : "待投递") :
                    inJobView(j,"pending",pageIds) ? "待核实" : j.status}
                </td>
                <td>
                  {ready(j) && j.status === "to_apply" && (
                    <button
                      onClick={() =>
                        update(j, {
                          r_agent: { ...j.r_agent, observed: "requested" },
                        })
                      }
                    >
                      已核实応募手続き完了
                    </button>
                  )}
                  {j.job_link && (
                    <a href={j.job_link} target="_blank" rel="noreferrer">
                      原始岗位
                    </a>
                  )}
                  {canFavorite(j) &&
                    (() => {
                      const id = j.r_agent.platform_id;
                      const result = interest[id];
                      const saved =
                        result?.saved ||
                        localStorage.getItem("ragent-star-" + id) === "1";
                      return (
                        <button
                          className="ragent-star"
                          data-interest-id={id}
                          data-group={groupFor(id)}
                          title="收藏到 R-Agent「気になる」，招聘方可能看到你的兴趣"
                          disabled={
                            syncing ||
                            saved ||
                            Object.values(interest).some((v) => v.pending)
                          }
                          onClick={checkCollector}
                        >
                          {saved
                            ? "★ 已收藏"
                            : result?.pending
                              ? "收藏中…"
                              : "★ 感兴趣"}
                        </button>
                      );
                    })()}
                  {ready(j) && (
                    <button
                      disabled={applicationsPaused || syncing || saving}
                      onClick={() => {
                        preview([j.id]);
                      }}
                    >
                      应募
                    </button>
                  )}
                  <button
                    disabled={
                      !["to_review", "to_apply"].includes(j.status) ||
                      j.r_agent?.observed === "requested"
                    }
                    onClick={() => decline(j)}
                  >
                    不应募
                  </button>
                  {j.status === "abandoned" && (
                    <button onClick={() => update(j, { status: "to_review" })}>
                      恢复
                    </button>
                  )}
                  {j.r_agent?.observed === "requested" &&
                    j.status !== "applied" && (
                      <button
                        onClick={() =>
                          window.confirm(
                            "已核实顾问向企业提交简历？仅官网应募完成请取消。",
                          ) && update(j, { status: "applied" })
                        }
                      >
                        企业投递已核实
                      </button>
                    )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="ragent-bottom">
        <button
          type="button"
          className="ragent-star-batch"
          data-interest-batch={gradeBridge ? "grade-s" : undefined}
          disabled={saving || syncing || !sStars.size}
          onClick={checkCollector}
          title="收藏当前列表中未收藏且未应募的 S 级岗位，不受勾选影响"
        >
          ★ 一键收藏S级岗位（{sStars.size}）
        </button>
        <button
          type="button"
          className="ragent-abc"
          disabled={applicationsPaused || saving || syncing || !abc.length}
          onClick={() => preview(abc.map((j) => j.id))}
        >
          一键投递A级～C级岗位（{abc.length}）
        </button>
        <button
          type="button"
          className="ragent-star-batch"
          data-interest-batch="selected"
          disabled={syncing || saving || !selectedStars.length}
          onClick={checkCollector}
        >
          ★ 一键收藏已选（{selectedStars.length}）
        </button>
        {[["A", aAndAbove], ["B", bAndAbove]].map(([grade, jobs]) => (
          <button
            key={grade}
            type="button"
            disabled={applicationsPaused || syncing || saving || !jobs.length}
            onClick={() => preview(jobs.map((j) => j.id))}
          >
            一键投递{grade}级及以上（{jobs.length}）
          </button>
        ))}
        <button
          type="button"
          disabled={applicationsPaused || syncing || saving || !cAndAbove.length}
          onClick={() => {
            preview(cAndAbove.map((j) => j.id));
          }}
        >
          C 级及以上一键应募（{cAndAbove.length}）
        </button>
        {!applicationsPaused && nextQueued && (
          <button
            onClick={() =>
              window.open(nextQueued.job_link, "_blank", "noopener,noreferrer")
            }
          >
            打开下一条 · 官网确认
          </button>
        )}
        {batch.length > 0 && (
          <button
            disabled={applicationsPaused || syncing || saving}
            onClick={() => preview(selected)}
          >
            应募已选（{batch.length}）
          </button>
        )}
        <button
          disabled={applicationsPaused || syncing || saving || !allEligible.length}
          onClick={() => {
            preview(allEligible.map((j) => j.id));
          }}
        >
          一键全部应募（{allEligible.length}）
        </button>
      </div>
      {confirm && (
        <div className="ragent-modal">
          <div>
            <h2>确认应募岗位</h2>
            <p>
              选择了 {batch.length} 个岗位。请逐一核实原始
              JD、简历版本和网站实际状态。
            </p>
            <ul>
              {batch.map((j) => (
                <li key={j.id}>
                  {j.company} — {j.role}{" "}
                  {state.resumes
                    .filter((r) => r.job_id === j.id)
                    .map((r) => r.name)
                    .join(" / ") || "简历版本待核实"}
                  {j.analysis.risks.length > 0 && <div>提醒：{j.analysis.risks.join(" · ")}</div>}
                  {ready(j) && j.status === "to_apply" && (
                    <button
                      onClick={() =>
                        update(j, {
                          r_agent: { ...j.r_agent, observed: "requested" },
                        })
                      }
                    >
                      已核实応募手続き完了
                    </button>
                  )}
                  {j.job_link && (
                    <a href={j.job_link} target="_blank" rel="noreferrer">
                      打开
                    </a>
                  )}
                </li>
              ))}
            </ul>
            <p>
              官网应募会使用 R-Agent
              当前简历，逐个点击「応募する」及最终同意按钮，真实提交申请。遇到追加问题或未确认的结果会保留官网页面，请勿重复提交。仅加入队列不会提交。
            </p>
            {!applyReady && <p>请重新加载 OfferFlow 扩展 v1.4.8 并刷新本页后再提交。</p>}
            <button disabled={applicationsPaused || !applyReady || syncing || saving || !!checking || rescoring || !batch.length} onClick={applyBatch}>
              确认在官网应募（{batch.length}）
            </button>
            <button onClick={queueBatch}>仅加入本地队列</button>
            <button
              onClick={() => {
                setSelected(previousSelection.current);
                setConfirm(false);
              }}
            >
              取消
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
