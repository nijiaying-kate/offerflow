import { pendingApplication, cutoff, hasSubmission } from "./lifecycle";
import {offerId} from "./mypage"
import {findPosting,agentPosting} from "./agentPosting"
import JobList from "./JobList";
import { Coach, Consent, ask, candidate, pipeline } from "./Coach";
import React, { useEffect, useState } from "react";
import { newJob, newResume, upsert, validDate, today } from "./model";
import { loadPlans, rateJob } from "./linkedinProfile";
import "./journey.css";
const closed = ["offer", "abandoned", "rejected"];
const applied = [
  "applied",
  "waiting_for_response",
  "assessment",
  "interviewing",
];
const stamp = () => new Date().toISOString();
const fmt = (t) => new Date(t).toLocaleString();
function download(name, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([text], { type: "text/plain;charset=utf-8" }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function calendar(job, time) {
  const date = (t) =>
    new Date(t).toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  download(
    "offerflow.ics",
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//OfferFlow//Tasks//EN",
      "BEGIN:VEVENT",
      "UID:" + job.id + "-" + date(time) + "@offerflow",
      "DTSTAMP:" + date(Date.now()),
      "DTSTART:" + date(time),
      "DURATION:PT30M",
      "SUMMARY:" +
        [job.company, job.role, job.next_action]
          .join(" ")
          .replace(/[\r\n;,\\]/g, " "),
      ...["-P1D", "-PT1H"].flatMap((t) => [
        "BEGIN:VALARM",
        "TRIGGER:" + t,
        "ACTION:DISPLAY",
        "DESCRIPTION:OfferFlow",
        "END:VALARM",
      ]),
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n"),
  );
}
export function Alerts({ jobs, enter, observed }) {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const due = jobs
    .filter((j) => j.journey && !closed.includes(j.status) && !j.is_archived)
    .flatMap((j) =>
      [
        [j.journey.due, j.next_action],
        [
          pendingApplication(j, observed?.get(j.r_agent?.platform_id)) && j.deadline && (j.direct_cutoff_time ? cutoff(j) : j.deadline + "T23:59"),
          "申请截止",
        ],
      ]
        .filter(([t]) => t && Date.parse(t) <= now + 86400000)
        .map(([t, label]) => ({ j, t, label })),
    )
    .sort((a, b) => a.t.localeCompare(b.t));
  useEffect(() => {
    if (window.Notification?.permission !== "granted") return;
    for (const { j, t, label } of due) {
      const delta = Date.parse(t) - now;
      const key = [
        "flow",
        j.id,
        t,
        label,
        delta <= 0 ? 0 : delta <= 3600000 ? 1 : 24,
      ].join(":");
      try {
        if (!localStorage.getItem(key)) {
          new Notification(j.company + " · " + label, {
            body: j.role + " " + fmt(t),
          });
          localStorage.setItem(key, "1");
        }
      } catch {}
    }
  }, [now, jobs]);
  return due.length ? (
    <button
      className="flowAlert"
      onClick={() => {
        sessionStorage.setItem("flowTarget", due[0].j.id);
        enter();
        window.dispatchEvent(new Event("flowTarget"));
      }}
    >
      {due.length} 项{Date.parse(due[0].t) <= now ? "已到期或临近" : "即将到期"}{" "}
      · {due[0].j.company} {due[0].label} {fmt(due[0].t)}
    </button>
  ) : null;
}
const empty = { link: "", company: "", role: "", jd: "", deadline: "" };
const lines = (jd, re) =>
  [
    ...new Set(
      jd
        .split(/[\n。！？]/)
        .map((s) => s.trim())
        .filter((s) => s.length > 6 && re.test(s)),
    ),
  ]
    .slice(0, 3)
    .map((s) => s.slice(0, 240));
function matchMaterials(list, jd) {
  const source = jd.toLowerCase();
  return list
    .map((m) => {
      const terms =
        (m.tags + " " + m.title + " " + m.role_categories)
          .toLowerCase()
          .match(/[a-z][a-z0-9+#.-]+|[\u3040-\u9fff]{2,}/g) || [];
      const hits = [
        ...new Set(
          terms.filter(
            (t) =>
              !["the", "and", "of", "in", "to", "for"].includes(t) &&
              source.includes(t),
          ),
        ),
      ];
      return { m, hits };
    })
    .filter((x) => x.hits.length)
    .sort((a, b) => b.hits.length - a.hits.length)
    .slice(0, 5);
}
export default function Journey({
  observed,
  setResumeId,
  state,
  mutate,
  notify,
  navigate,
}) {
  const jobs = state.jobs.filter((j) => j.journey && !j.is_archived);
  const [view, setView] = useState({ query: "", filter: 0, order: "recent" });
  const [owner, setOwner] = useState("");
  const route = () =>
    window.location.hash.startsWith("#journey/")
      ? window.location.hash.slice(9)
      : "";
  const [id, setId] = useState(route);
  function select(next) {
    const hash = next ? "#journey/" + next : "#journey";
    if (window.location.hash.startsWith("#journey") && window.location.hash !== hash) history.pushState(null, "", hash);
    setId(next);
    window.scrollTo(0, 0);
  }
  function showList() {
    select("");
  }
  useEffect(() => {
    function focus() {
      const target = sessionStorage.getItem("flowTarget");
      if (target) {
        select(target);
        sessionStorage.removeItem("flowTarget");
      }
    }
    const pop = () => setId(route());
    focus();
    window.addEventListener("flowTarget", focus);
    window.addEventListener("flowList", showList);
    window.addEventListener("popstate", pop);
    window.addEventListener("hashchange", pop);
    return () => {
      window.removeEventListener("flowTarget", focus);
      window.removeEventListener("flowList", showList);
      window.removeEventListener("popstate", pop);
      window.removeEventListener("hashchange", pop);
    };
  }, []);
  const [form, set] = useState(empty),
    [busy, wait] = useState(false),
    [msg, say] = useState("");
  useEffect(() => {
    function prepare({detail}) {
      if (busy) return notify("请等当前岗位分析完成后再带入链接。",true);
      if (form.link && form.link !== detail && !window.confirm("替换当前尚未保存的岗位表单？")) return;
      setOwner("");
      say("");
      set({...empty,link:detail});
    }
    window.addEventListener("prepareFlow",prepare);
    return () => window.removeEventListener("prepareFlow",prepare);
  },[busy,form.link,notify]);
  const job = jobs.find((j) => j.id === id);
  const field = (k, label, type = "text") => (
    <label>
      {label}
      <input
        type={type}
        value={form[k]}
        onChange={(e) =>
          set({ ...(k === "link" ? empty : form), [k]: e.target.value })
        }
      />
    </label>
  );
  const link = form.link.trim();
  const grade = (role, jd) =>
    rateJob(
      { role, linkedin_jd: jd },
      loadPlans()[/[\u3040-\u30ff]/.test(jd) ? "JP" : "CN"],
    );
  const [base, setBase] = useState(
    () => localStorage.getItem("journeyBase") || "",
  );
  function choose(value) {
    setBase(value);
    localStorage.setItem("journeyBase", value);
  }
  async function run(fn, label = "") {
    setOwner(id);
    wait(true);
    say(label);
    try {
      await fn();
    } catch (e) {
      say(e.message);
    } finally {
      wait(false);
    }
  }
  const process = (job) =>
    pipeline({
      existing: state.resumes.find((r) => r.id === job.journey.ai?.resumeId),
      job,
      profile: candidate(state, base),
      mutate,
      say,
    });
  const launch = (job) => run(() => process(job));
  async function read(link) {
    const url = new URL(link);
    if (url.protocol !== "https:" || url.username || url.password)
      throw Error("请使用公开 HTTPS 链接");
    const old = findPosting(state.jobs,link);
    if (old?.journey && !old.is_archived) {
      setOwner(old.id);
      select(old.id);
      set(empty);
      const ai = old.journey.ai;
      if (!closed.includes(old.status) && !ai?.prep) return process(old);
      say("已打开已有记录。");
      return;
    }
    const local =
      old?.linkedin_jd ||
      old?.r_agent?.description ||
      findPosting(state.resumes,link)?.job_description;
    if (local?.trim().length >= 60)
      return identify({
        ...empty,
        company: old?.company || "",
        role: old?.role || "",
        deadline: old?.deadline || "",
        jd: local,
        link,
      });
    const id=offerId(link)
    if(id){
      say("正在从 R-Agent 读取岗位 "+id+"…")
      const data=await agentPosting(id)
      set({...empty,...data,link})
      return identify({...empty,...data,link})
    }
    const r = await fetch("/_posting", {
      method: "POST",
      headers: { "X-OfferFlow": "1" },
      body: link,
    });
    if (r.status===429) throw Error("招聘网站暂时限制访问，请稍后点击「开始分析」重试。链接已保留。")
    if (r.status===504) throw Error("网站响应超时，链接已保留。请点击「开始分析」重试。")
    if (!r.ok || !r.headers.get("content-type")?.includes("application/json"))
      throw Error("未能读取招聘页。可点击「开始分析」重试，或展开下方备用入口。");
    let data = await r.json();
    if (!data.jd || data.jd.length < 60)
      throw Error(
        "已连接招聘网站，但未找到完整岗位描述。页面可能需要登录或岗位已下架，请核对原链接。",
      );
    set({ ...empty, ...data, link });
    await identify({ ...empty, ...data, link });
  }
  async function identify(data) {
    if (!data.role?.trim() || !data.company?.trim()) {
      say("正在识别岗位与截止日…");
      const parsed = await ask("identify", { text: data.jd });
      if (!parsed.company || !parsed.role || parsed.jd.trim().length < 60)
        throw Error("无法确认单一岗位，请补充公司、职位及正文。");
      data = {
        ...data,
        ...parsed,
        company: data.company || parsed.company,
        role: data.role || parsed.role,
        deadline: data.deadline || parsed.deadline,
      };
    }
    if (!validDate(data.deadline)) data.deadline = "";
    set(data);
    await start(data, true);
  }
  async function start(form, auto = false) {
    const link = form.link.trim();
    try {
      const url = new URL(link);
      if (url.protocol !== "https:" || url.username || url.password)
        throw Error("请使用公开 HTTPS 链接");
      const old = findPosting(state.jobs,link);
      if (old?.is_archived) throw Error("请先在岗位列表恢复此记录");
      if (old?.journey) {
        setOwner(old.id);
        select(old.id);
        return;
      }
      const j =
        old ||
        newJob({
          job_link: link,
          company: form.company,
          role: form.role,
          source: url.hostname,
        });
      const submitted=(form.submitted||old?.r_agent?.observed==="requested")&&!closed.includes(j.status)&&!applied.includes(j.status)
      const score = grade(j.role, form.jd);
      const saved = await mutate((s) =>
        upsert(s, "jobs", {
          ...j,
          deadline: form.deadline || j.deadline,
          next_action: submitted?"跟进投递结果":j.next_action || "准备投递材料",
          ...(submitted?{status:"waiting_for_response"}:{}),
          journey: {
            jd: form.jd,
            research: "",
            due: "",
            log: [
              ...(submitted?[{at:stamp(),note:"R-Agent 已显示応募済み，原投递日期未知"}]:[]),
              {
                at: stamp(),
                note: "匹配评估 " + score.grade + " · " + score.reason,
              },
            ],
          },
        }),
      );
      setOwner(j.id);
      select(j.id);
      set(empty);
      say("");
      if (auto) await process(saved.jobs.find((x) => x.id === j.id));
    } catch (e) {
      say(e.message);
    }
  }
  function begin(value) {
    const url = value.trim();
    if (!url || busy) return;
    select("");
    set({ ...empty, link: url });
    run(() => read(url), "正在读取岗位链接…");
  }
  return (
    <div className="flow">
      {job ? (
        <div className="flowRow jobBack">
          <button onClick={showList}>← 返回岗位列表</button>
          <small>{jobs.length} 个跟踪岗位</small>
        </div>
      ) : (
        <header className="flowHead">
          <div className="flowRow">
            <h1>求职全流程</h1>
            <small>已启动流程 · {jobs.length} 个岗位</small>
          </div>
          <p>
            粘贴岗位链接即启动。R-Agent 需在 Chrome 登录并启用扩展。Codex
            会分析岗位与个人素材，用公司和职位名称联网调研。
          </p>
          <form
            className="flowLink"
            onSubmit={(e) => {
              e.preventDefault();
              begin(link);
            }}
          >
            <input
              type="url"
              aria-label="岗位链接 · HTTPS"
              disabled={busy}
              placeholder="粘贴岗位链接，自动开始分析"
              value={form.link}
              onChange={(e) => set({ ...empty, link: e.target.value })}
              onPaste={(e) => {
                const text = e.clipboardData.getData("text").trim();
                if (/^https:\/\/\S+$/i.test(text)) {
                  e.preventDefault();
                  begin(text);
                }
              }}
            />
            <button disabled={busy || !link} className="go">
              {busy ? "处理中…" : "开始分析 →"}
            </button>
          </form>
          <Consent {...{ state, base, choose }} />
          {!owner && msg && <p role="status">{msg}</p>}
          {!owner && !busy && msg && link && (
            <fieldset>
              {" "}
              <details>
                <summary>无法读取？可选用已复制的岗位正文</summary>
                {field("company", "公司")}
                {field("role", "职位")}
                {field("deadline", "申请截止日", "date")}
                {offerId(link)&&<label><input type="checkbox" style={{display:"inline",width:"auto"}} checked={!!form.submitted} onChange={e=>set({...form,submitted:e.target.checked})}/>官网已显示「応募済み」</label>}
                <label>
                  职位描述 JD
                  <textarea
                    rows="8"
                    value={form.jd}
                    onChange={(e) => set({ ...form, jd: e.target.value })}
                  />
                </label>
                {form.jd.trim().length >= 60 && (
                  <Summary score={grade(form.role, form.jd)} />
                )}
                <button
                  className="go"
                  disabled={
                    !link ||
                    !form.company.trim() ||
                    !form.role.trim() ||
                    form.jd.trim().length < 60
                  }
                  onClick={() => run(() => start(form))}
                >
                  保存评估并跟踪
                </button>
                <button
                  disabled={!link || form.jd.trim().length < 60}
                  onClick={() => run(() => identify(form))}
                >
                  用以上内容启动 AI
                </button>
              </details>
            </fieldset>
          )}
        </header>
      )}
      {job ? (
        <Detail
          coach={{
            busy,
            msg:
              owner === id
                ? msg
                : busy
                  ? "另一岗位正在分析，可先查看已保存的结果。"
                  : "",
            run,
            launch,
          }}
          key={id}
          observed={observed.get(job.r_agent?.platform_id)}
          {...{ setResumeId, job, state, mutate, notify, navigate }}
          score={grade(job.role, job.journey.jd)}
        />
      ) : (
        <JobList
          {...{ jobs, view, setView, msg }}
          observed={observed} resumes={state.resumes}
          open={select}
          active={busy ? owner : ""}
        />
      )}
    </div>
  );
}
function Summary({ score: s }) {
  return (
    <article>
      <h3>
        {s.grade} · {s.score} 分　
        {s.grade === "A" ? "建议深入了解" : "突出可迁移经验"}
      </h3>
      <p>{s.reason}</p>匹配依据　{s.fit}
      <p>待确认　{s.gap || "请复查硬性要求"}</p>
      <small>
        沿用本地 LinkedIn 规则评分，正文至少 60
        字符。评分只供参考，不影响投递准备。
      </small>
    </article>
  );
}
function Detail({
  observed,
  coach,
  setResumeId,
  job: j,
  state,
  mutate,
  notify,
  navigate,
  score,
}) {
  const f = j.journey;
  const [research, write] = useState(f.research),
    [due, time] = useState(f.due),
    [action, task] = useState(j.next_action),
    [deadline, date] = useState(j.deadline),
    [note, record] = useState("");
  const matches = matchMaterials(state.materials, j.role + " " + f.jd);
  const resumes = state.resumes.filter((r) => r.job_id === j.id);
  const done = closed.includes(j.status),
    sent = hasSubmission(j,observed);
  const business = lines(
    f.jd,
    /事業|顧客|製品|サービス|客户|业务|产品|business|customer|product/i,
  );
  const duties = lines(
    f.jd,
    /负责|职责|开发|研究|担当|開発|設計|build|develop|design|lead/i,
  );
  async function save(message, fields = {}, extra = {}, resume) {
    try {
      await mutate((s) => {
        const current = s.jobs.find((x) => x.id === j.id);
        if (!current?.journey) throw Error("岗位已移除");
        const updated = upsert(s, "jobs", {
          ...current,
          ...fields,
          journey: {
            ...current.journey,
            ...extra,
            log: [
              ...current.journey.log, { at: stamp(), note: message }],
          },
        });
        return resume ? upsert(updated, "resumes", resume) : updated;
      });
      if (fields.next_action !== undefined) task(fields.next_action);
      if (extra.due !== undefined) time(extra.due);
      notify("已保存");
      return true;
    } catch (e) {
      notify(e.message);
    }
  }
  function draft() {
    const resume = {
      ...newResume(j),
      job_description: f.jd,
      job_description_keywords: [
        ...new Set(matches.flatMap((x) => x.hits)),
      ].join(", "),
      matched_material_ids: matches.map((x) => x.m.id),
      resume_draft: [
        "应聘方向 · " + j.role,
        ...matches.map(({ m }) =>
          [m.title, m.resume_phrasing || m.body, m.quantified_results]
            .filter(Boolean)
            .join("\n"),
        ),
      ].join("\n\n"),
      revision_notes: research,
    };
    save(
      "生成简历草稿",
      sent
        ? {}
        : {
            status: "resume_in_progress",
            next_action: "校对简历并投递",
            materials_status: "needs_tailored_resume",
          },
      { research },
      resume,
    );
  }
  return (
    <section>
      <div className="flowRow">
        <h2>
          {j.company} · {j.role}
        </h2>
        <b>{j.status}</b>
      </div>
      <p>
        申请截止日　{j.deadline || "原文未明确"}　
        {f.due && "下一步 " + fmt(f.due)}
      </p>
      <Coach
        job={j}
        {...{ state, mutate, ...coach, done, download }}
        edit={(id) => {
          setResumeId(id);
          navigate("resumes");
        }}
        application={
          done ? null : (
            <>
              {" "}
              <a target="_blank" rel="noreferrer" href={j.job_link}>
                打开申请页面 ↗
              </a>
              {!sent ? (
                <button
                  className="go"
                  onClick={() =>
                    save(
                      "确认已投递",
                      {
                        status: "applied",
                        applied_date: today(),
                        next_action: "跟进投递结果",
                      },
                      { due: "" },
                    )
                  }
                >
                  我已提交申请
                </button>
              ) : (
                <>
                  <textarea
                    value={note}
                    onChange={(e) => record(e.target.value)}
                    placeholder="轮次、面试官、实际问题、回答与复盘。下一轮时间请在日程中保存。"
                  />
                  {[
                    ["assessment", "笔试"],
                    ["interviewing", "面试"],
                    ["waiting_for_response", "等待反馈"],
                  ].map(([status, title]) => (
                    <button
                      key={status}
                      onClick={async () => {
                        if (await save(title + " · " + note, { status }))
                          record("");
                      }}
                    >
                      记录{title}
                    </button>
                  ))}
                </>
              )}
            </>
          )
        }
      />
      <details>
        <summary>日程与提醒设置</summary>{" "}
        {!done && (
          <article>
            <h3>下一步与提醒</h3>
            <label>
              申请截止日
              <input
                type="date"
                value={deadline}
                onChange={(e) => date(e.target.value)}
              />
            </label>
            <input
              aria-label="下一步"
              value={action}
              onChange={(e) => task(e.target.value)}
            />
            <input
              aria-label="提醒时间"
              type="datetime-local"
              value={due}
              onChange={(e) => time(e.target.value)}
            />
            <button
              disabled={!action.trim()}
              onClick={() =>
                save(
                  action + " " + due + " · 申请截止 " + (deadline || "未设置"),
                  { deadline, next_action: action },
                  { due },
                )
              }
            >
              保存日程
            </button>
            <button
              onClick={async () =>
                notify(
                  window.Notification &&
                    (await Notification.requestPermission()) === "granted"
                    ? "已启用"
                    : "未开启系统通知，仍有站内提醒",
                )
              }
            >
              开启系统通知
            </button>
            {f.due && (
              <button onClick={() => calendar(j, f.due)}>导出日历</button>
            )}
            <p>
              本地时间 · 申请截止日按 23:59 提醒。页面开启时提前 24 小时、1
              小时和到期时检查。关闭页面前可导入日历。
            </p>
          </article>
        )}
      </details>
      <details>
        <summary>本地评分、研究笔记和其他简历版本</summary>{" "}
        <details>
          <summary>
            岗位评估 · {score.grade} / {score.score}　查看原文
          </summary>
          <Summary score={score} />
          <p style={{ whiteSpace: "pre-wrap" }}>{f.jd}</p>
        </details>
        {!done && (
          <>
            <h3>企业分析 · 来自岗位原文</h3>
            {[
              ["业务与客户", business],
              ["团队需求", duties],
            ].map(([title, items]) => (
              <div key={title}>
                <b>{title}</b>
                {items.length ? (
                  items.map((x) => <p key={x}>{x}</p>)
                ) : (
                  <p>原文未识别，请查阅官网核实。</p>
                )}
              </div>
            ))}
            <a
              href={
                "https://www.google.com/search?q=" +
                encodeURIComponent(j.company + " 官网 IR annual report")
              }
              target="_blank"
              rel="noreferrer"
            >
              查找官网与年报 ↗
            </a>
            <textarea
              value={research}
              onChange={(e) => write(e.target.value)}
              placeholder="收入来自哪些客户？这个团队要解决什么问题？我的哪段经历可以证明价值？记录来源和应聘动机。"
            />
            <button
              onClick={() =>
                save(
                  "保存企业分析",
                  sent ? {} : { next_action: "准备定制简历" },
                  { research },
                )
              }
            >
              保存企业分析
            </button>
            <h3>定制简历</h3>
            {matches.map(({ m, hits }) => (
              <p key={m.id}>
                {m.title} · {hits.join(" / ")}
              </p>
            ))}
            {!matches.length && (
              <p>暂无标题或标签匹配的素材，请补充与岗位有关的项目和成果。</p>
            )}
            <button onClick={() => navigate("materials")}>个人素材</button>
            <button disabled={!matches.length} onClick={draft}>
              生成新草稿
            </button>
            <button
              onClick={() => {
                setResumeId(resumes.at(-1)?.id || "");
                navigate("resumes");
              }}
            >
              编辑简历
            </button>
            {resumes.map((r) => (
              <p key={r.id}>
                {r.name} · {fmt(r.updated_at)}{" "}
                <button onClick={() => download("resume.txt", r.resume_draft)}>
                  下载文本
                </button>
              </p>
            ))}
          </>
        )}
      </details>
      <h3>时间线</h3>
      {[...f.log].reverse().map((x, i) => (
        <p key={i}>
          <small>{fmt(x.at)}</small>　{x.note}
        </p>
      ))}
      {!done &&
        [
          ["offer", "收到 Offer"],
          ["rejected", "未通过"],
          ["abandoned", "停止跟踪"],
        ].map(([status, title]) => (
          <button
            key={status}
            onClick={() =>
              save(title, { status, next_action: "" }, { due: "" })
            }
          >
            {title}
          </button>
        ))}
    </section>
  );
}
