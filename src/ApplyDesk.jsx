import {FlightCheck} from "./DecisionTools";
import WorkQueue from "./WorkQueue.jsx";
import { useState, useMemo, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { X, ArrowUpRight, Copy, Check } from "lucide-react";
import {
  materialFit,
  collectLeads,
  answerKeys,
  channel,
  clean,
  deskUpdate,
  GP,
  jdOf,
  langFor,
  queueOf,
  recommend,
} from "./deskRules.js";
import { priorityLabel } from "./guopinRank";
import { applicationPolicy } from "./linkedinProfile";
import { fields, extraFields } from "./personalLibrary.js";
import { libraryForJob, gpTracks } from "./guopinLibrary";
import { today, download } from "./model";
import { downloadOriginal } from "./resumeImport";
import "./applyDesk.css";
const titles = Object.fromEntries(
  [...fields, ...extraFields].map(([k, t]) => [k, t]),
);
titles.approxYears = "全职年限 · 只用于约数";
const langs = { zh: "中文", en: "English", ja: "日本語" };
const stages = ["可处理", "待核实", "结果待查", "稍后", "不宜投递", "已记录"];
export default function ApplyDesk({ focus,state, platform, mutate, notify, observed, clock, navigate, openJob }) {
  const [entries, feed] = useState([]);
  const [saving, save] = useState(false);
  useEffect(() => {
    if (platform || !import.meta.env.DEV) return;
    fetch("/private/desk-leads.json", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (
          Array.isArray(data) &&
          data.every(
            (x) =>
              Array.isArray(x) &&
              [6, 7].includes(x.length) &&
              x.every((y) => typeof y === "string"),
          )
        )
          feed(data);
      })
      .catch(() => {});
  }, [platform]);
  const fresh = useMemo(
    () => collectLeads(state, entries).jobs.length - state.jobs.length,
    [entries, state.jobs, state.guopinExclusions],
  );
  async function receive() {
    save(true);
    try {
      await mutate((s) => collectLeads(s, entries));
      start(true);
    } catch (e) {
      notify(e.message, true);
    } finally {
      save(false);
    }
  }
  const [open, start] = useState(false);
  const queue = useMemo(
    () => queueOf(state, platform),
    [state.jobs, state.library, state.guopinExclusions, platform, !!open, clock?.slice(0,10)],
  );
  const counts = stages.map((k) => queue.filter((x) => x.bucket === k).length);
  return (
    <>
      {platform ? (
        <button className="desk-trigger" onClick={() => start(true)}>
          连续投递 · {counts[0] + counts[1]}
        </button>
      ) : (
        <WorkQueue {...{focus,state,queue,observed,clock,navigate,openJob,start,mutate,notify}}>
          <div className="wqBatch">
            <small>国聘网 · LinkedIn 连续投递　可处理 {counts[0]} · 待核实 {counts[1]} · 结果待查 {counts[2]}</small>
            {fresh > 0 && (
              <button disabled={saving} onClick={receive}>
                接收搜岗结果 · {fresh}
              </button>
            )}
            <button onClick={() => start(true)}>开始连续投递 →</button>
          </div>
        </WorkQueue>
      )}
      {open &&
        createPortal(
          <Session initial={open.j ? open : null}
            {...{ state, platform, queue, mutate, notify }}
            close={() => start(false)}
          />,
          document.body,
        )}
    </>
  );
}
function Session({ initial,state, platform, queue, mutate, close }) {
  const ref = useRef();
  const [src, choose] = useState(platform || ""),
    [tab, view] = useState(
      () => initial?.bucket || stages.find((k) => queue.some((x) => x.bucket === k)) || stages[0],
    ),
    [selected, pick] = useState(initial?.j.id || ""),
    [method, setMethod] = useState(""),
    [q, search] = useState(""),
    [msg, say] = useState(""),
    [busy, lock] = useState(false),
    [sort, order] = useState(platform === GP ? "score" : "due");
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    return () => d.close();
  }, []);
  const list = queue.filter(
    (x) =>
      (!src || channel(x.j) === src) &&
      (src !== "LinkedIn" ||
        !method ||
        (method === "easy" ? x.j.easy_apply : !x.j.easy_apply)) &&
      [x.j.company, x.j.role, x.j.location, x.j.desk?.group]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  const rows = list.filter((x) => x.bucket === tab);
  if (sort === "score") {
    // The queue is already in deadline order, so equal matches keep that order.
    rows.sort((a, b) => {
      if (src === GP) {
        const left = priorityLabel(a.j), right = priorityLabel(b.j);
        if (!!left !== !!right) return left ? -1 : 1;
        if (left && right) return left.order - right.order || b.score - a.score;
      }
      return b.score - a.score;
    });
  }
  const row = rows.find((x) => x.j.id === selected) || rows[0];
  function focus(x) {
    pick(x.j.id);
    view(x.bucket);
    say("");
  }
  async function act(action, options) {
    if (busy) return;
    const i = rows.indexOf(row);
    lock(true);
    say("");
    try {
      await mutate((s) => deskUpdate(s, row, action, options));
      say(
        {
          receipt: "已记录投递",
          later: tab === "稍后" ? "已恢复" : "已稍后处理",
          edit: "已保存，已重新评估",
          check: "已核实，进入可处理",
          uncertain: "已保留，核实前请勿重复投递",
          clear: "已解除待查",
        }[action] +
          " · " +
          row.j.company,
      );
      if (action !== "edit") pick(rows[i + 1]?.j.id || "");
      else pick(row.j.id);
    } catch (e) {
      say(e.message);
    } finally {
      lock(false);
    }
  }
  return (
    <dialog
      className="apply-session"
      aria-label="连续投递"
      ref={ref}
      onCancel={close}
    >
      <div className="as-top">
        <strong>连续投递</strong>
        {!platform && (
          <select
            aria-label="选择渠道"
            value={src}
            onChange={(e) => {
              choose(e.target.value);
              order(e.target.value === GP ? "score" : "due");
              pick("");
              view(
                stages.find((k) =>
                  queue.some(
                    (x) =>
                      (!e.target.value || channel(x.j) === e.target.value) &&
                      x.bucket === k,
                  ),
                ) || stages[0],
              );
            }}
          >
            <option value="">全部渠道</option>
            <option>{GP}</option>
            <option>LinkedIn</option>
          </select>
        )}
        {src === "LinkedIn" && (
          <select
            aria-label="申请方式"
            value={method}
            onChange={(e) => setMethod(e.target.value)}
          >
            <option value="">全部方式</option>
            <option value="easy">Easy Apply</option>
            <option value="other">其他或未确认</option>
          </select>
        )}
        <button aria-label="关闭连续投递" onClick={close}>
          <X size={18} />
        </button>
      </div>
      <div className="as-bar">
        {stages.map((k) => (
          <button
            key={k}
            aria-pressed={k === tab}
            onClick={() => {
              view(k);
              pick("");
              say("");
            }}
          >
            {k} {list.filter((x) => x.bucket === k).length}
          </button>
        ))}
      </div>
      {msg && (
        <div className="as-note" role="status">
          {msg}
        </div>
      )}
      <div className="as-cols">
        <div className="as-nav">
          <div className="as-bar">
            <input
              aria-label="筛选投递队列"
              placeholder="单位、岗位、地点、批次"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
            <select
              aria-label="队列排序"
              value={sort}
              onChange={(e) => { order(e.target.value); pick(""); }}
            >
              <option value="due">截止优先</option>
              <option value="score">匹配优先</option>
            </select>
          </div>
          {rows.map((x) => (
            <button
              key={x.j.id}
              className="as-row"
              aria-pressed={x === row}
              onClick={() => focus(x)}
            >
              <b>{x.j.role}</b>
              <span>{x.j.company}</span>
              <small>
                {channel(x.j)} · {x.fit.grade} · {x.j.deadline || "截止待查"}
              </small>
            </button>
          ))}
        </div>
        {row ? (
          <Panel
            key={row.j.id + row.j.updated_at}
            {...{ row, state, act, busy }}
            position={rows.indexOf(row) + 1 + " / " + rows.length}
            jump={(id) => {
              const x = queue.find((r) => r.j.id === id);
              if (x) {
                search("");
                focus(x);
              }
            }}
            queue={queue}
          />
        ) : (
          <div className="as-detail">
            <h3>
              {queue.length
                ? "当前分组已处理完或暂无匹配"
                : "还没有可处理的岗位"}
            </h3>
            <p>
              {queue.length
                ? "可切换上方分组，或清空搜索查看其他岗位。"
                : "请先在招聘平台的国聘网或 LinkedIn 页面批量导入岗位。"}
            </p>
            <button onClick={close}>返回原页面</button>
          </div>
        )}
      </div>
    </dialog>
  );
}
function FieldPreview({ available, valueOf, select }) {
  const [input, setInput] = useState("");
  const labels = [
    ...new Set(
      input
        .split(/[\n\t]/)
        .map((line) =>
          line
            .normalize("NFKC")
            .trim()
            .replace(/^\*\s*|[\s:*]+$/g, ""),
        )
        .filter(Boolean),
    ),
  ];
  const matches = labels.flatMap((label) => {
    // Match only whole field labels. Contextual answers and private notes never qualify.
    const candidates = fields.filter(
      ([, title, pattern, kind]) =>
        !kind && (label === title || label.match(pattern)?.[0] === label),
    );
    if (candidates.length !== 1) return [];
    const row = available.find((x) => x.verified && x.key === candidates[0][0]);
    return row ? [{ label, row }] : [];
  });
  return (
    <details className="as-preview">
      <summary>粘贴表单字段预填</summary>
      <small>
        只粘贴字段名，每行一项。按当前岗位和语言匹配已确认的资料，点选后可在下方微调。
      </small>
      <textarea
        aria-label="表单字段名"
        rows={3}
        maxLength={2000}
        value={input}
        placeholder={"姓名\n邮箱\n技术技能"}
        onChange={(e) => setInput(e.target.value)}
      />
      {labels.length > 0 && (
        <small>
          匹配 {matches.length} / {labels.length} 项 · 未匹配项请手填
        </small>
      )}
      {matches.map(({ label, row }) => (
        <button key={label} onClick={() => select(row.key)}>
          <b>{label}</b>
          <span>{valueOf(row) || "已清空"}</span>
        </button>
      ))}
    </details>
  );
}

function Answers({ library, lang, job, track }) {
  const keys = answerKeys(job, track);
  const [q, set] = useState(""),
    [copied, mark] = useState("");
  // Panel and Answers remount on job and language changes. A library edit also invalidates the old draft.
  const [drafts, edit] = useState({});
  const editor = useRef(null);
  const id = (row) => JSON.stringify([row.key, row.scoped, row.updated]);
  const valueOf = (row) => drafts[id(row)] ?? row.value;
  const available = libraryForJob(library, job, track?.key, lang).filter(
    (x) =>
      x.lang === lang &&
      !x.key.startsWith("private") &&
      !["conditions", "payRules", "intent"].includes(x.key),
  );
  const rows = available.filter((x) =>
    [x.label || titles[x.key] || x.key, x.value]
      .join(" ")
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  );
  if (applicationPolicy.wording?.[lang] && !q)
    rows.unshift({
      key: "approxYears",
      value: applicationPolicy.wording[lang],
      verified: true,
    });
  const suggested = keys
    .map((k) =>
      rows.find(
        (x) =>
          x.key === k &&
          (x.verified ||
            x.scoped ||
            k.startsWith("case") ||
            k.startsWith("why_")) &&
          x.value.trim(),
      ),
    )
    .filter(Boolean);
  const [key, choose] = useState("");

  const answer = rows.find((x) => x.key === key) || suggested[0] || rows[0];
  const value = answer && valueOf(answer);
  const changed = answer && value !== answer.value;
  function adjust(text) {
    edit((current) => ({ ...current, [id(answer)]: text }));
    mark("");
  }
  return (
    <details className="as-section">
      <summary>
        申请答案与常用资料 · {langs[lang]}{" "}
        {suggested.length
          ? " · 推荐 " +
            suggested
              .slice(0, 3)
              .map((x) => x.label || titles[x.key])
              .join("、")
          : ""}
      </summary>
      <FieldPreview
        available={available}
        valueOf={valueOf}
        select={(field) => {
          set("");
          choose(field);
          mark("");
          requestAnimationFrame(() => editor.current?.focus());
        }}
      />
      {suggested.length > 0 && (
        <div className="as-bar">
          {suggested.map((x) => (
            <button
              key={x.key}
              onClick={() => {
                choose(x.key);
                mark("");
              }}
            >
              {x.label || titles[x.key]}
            </button>
          ))}
        </div>
      )}
      <div className="as-bar">
        <input
          aria-label="搜索申请答案"
          placeholder="如：研究、签证、项目"
          value={q}
          onChange={(e) => {
            set(e.target.value);
            mark("");
          }}
        />
        {answer && (
          <select
            aria-label="选择申请答案"
            value={answer.key}
            onChange={(e) => {
              choose(e.target.value);
              mark("");
            }}
          >
            {rows.map((x) => (
              <option key={x.key} value={x.key}>
                {x.label || titles[x.key] || x.key.slice(7)}
              </option>
            ))}
          </select>
        )}
      </div>
      {answer ? (
        <>
          <small>
            {answer.scoped && gpTracks[track.key] + " · "}
            {changed
              ? "本次已微调"
              : answer.verified
                ? "已确认资料"
                : "参考草稿 · 请按本次问题核对"}
            {" · "}微调不会改动资料库，切换岗位、语言或关闭窗口后清空。
          </small>
          {answer.key === "approxYears" && (
            <p>
              只用于允许概述的总工作经验。精确月数、满年数或专项实务题请按履历核算。
            </p>
          )}
          <textarea
            ref={editor}
            className="as-answer"
            aria-label="本次申请答案"
            rows={Math.min(9, Math.max(3, value.split("\n").length))}
            value={value}
            onChange={(event) => adjust(event.target.value)}
          />
          <div className="as-bar">
            {changed && (
              <button onClick={() => adjust(answer.value)}>恢复原文</button>
            )}
            <button
              disabled={!value.trim()}
              onClick={async () => {
                if (
                  (changed ||
                    !answer.verified ||
                    [
                      "name",
                      "email",
                      "phone",
                      "availability",
                      "experience",
                    ].includes(answer.key)) &&
                  !window.confirm(
                    "已核对当前岗位、申请问题和这段内容，确认复制到系统剪贴板？",
                  )
                )
                  return;
                try {
                  await navigator.clipboard.writeText(value);
                  mark("已复制");
                } catch {
                  mark("请选中上方内容手动复制");
                }
              }}
            >
              <Copy size={14} /> {copied || "复制当前内容"}
            </button>
          </div>
        </>
      ) : (
        <p>没有对应的本地资料</p>
      )}
    </details>
  );
}
export function ResumeFile({ r }) {
  const [peek, set] = useState(false);
  if (!r) return null;
  return (
    <>
      <div className="as-bar">
        {r.original && (
          <button onClick={() => downloadOriginal(r.original)}>
            下载原文件
          </button>
        )}
        {r.pdf_snapshot && (
          <button
            onClick={() =>
              download(
                Uint8Array.from(atob(r.pdf_snapshot), (c) => c.charCodeAt(0)),
                r.name + ".pdf",
                "application/pdf",
              )
            }
          >
            下载 PDF 快照
          </button>
        )}
        {r.resume_draft && (
          <button onClick={() => set(!peek)}>
            {peek ? "收起正文" : "查看简历正文"}
          </button>
        )}
      </div>
      {peek && <pre>{r.resume_draft}</pre>}
    </>
  );
}
function Panel({ row, state, act, busy, position, jump, queue }) {
  const { j, flags, blocks, rating, hits, bucket, peers, limit, used } = row;
  const gp = channel(j) === GP,
    d = j.desk || {},
    snapshot = state.deskResumes?.find((x) => x.id === d.snapshotId)?.file,
    recorded = bucket === "已记录",
    uncertain = bucket === "结果待查",
    ready = bucket === "可处理";
  const [lang, setLang] = useState(() => langFor(j)),
    [resume, setResume] = useState(""),
    [receipt, confirm] = useState(false),
    [proof, setProof] = useState("官网显示提交成功"),
    [date, setDate] = useState(today);
  const [edit, set] = useState({
    company: j.company,
    role: j.role,
    jd: jdOf(j),
    group: d.group || "",
    limit: d.limit || "",
    choice: d.choice || "",
    deadline: j.deadline,
  });
  const field = (k) => ({
    value: edit[k],
    onChange: (e) => set({ ...edit, [k]: e.target.value }),
  });
  const dirty =
    edit.jd !== jdOf(j) ||
    edit.company !== j.company ||
    edit.role !== j.role ||
    edit.deadline !== j.deadline ||
    edit.group !== (d.group || "") ||
    String(edit.limit) !== String(d.limit || "") ||
    String(edit.choice) !== String(d.choice || "");
  const online =
    gp && applicationPolicy.online?.[materialFit(j, row.fit.track)[0]];
  const recs = recommend(j, state.resumes, lang);
  const best = recs.find((x) => x.eligible);
  const chosen =
    resume === "" ? best?.r : recs.find((x) => x.r.id === resume)?.r;
  const decision = gp && !recorded && !uncertain && j.guopin?.decision;
  const target = clean(decision?.portal || j.external_url || j.job_link);
  const prefs = libraryForJob(state.library, j, row.fit.track.key, lang).filter(
    (x) =>
      x.verified &&
      x.lang === lang &&
      [
        "conditions",
        "payRules",
        "intent",
        "availability",
        "experience",
      ].includes(x.key) &&
      (gp || x.key !== "conditions"),
  );
  return (
    <div className="as-detail">
      <small>
        {position}　{channel(j)} ·{" "}
        {decision?.portal || j.external_url || j.direct_country
          ? "企业官网"
          : j.easy_apply
            ? "Easy Apply"
            : gp
              ? "国聘报名"
              : "申请方式待核对"}
        　{j.location}　{j.deadline && j.deadline + " 截止"}
      </small>
      <h2>{j.role}</h2>
      <b>{j.company}</b>
      {decision && <p><b>{blocks.length ? "需先处理限制" : decision.label}</b> · {decision.reason}<br/>限报 · {decision.quota}</p>}
      {recorded ? (
        <>
          <p>
            {j.applied_date} · {d.receipt}
          </p>
          <h3>投递简历 · {snapshot?.name || "平台简历或未留档"}</h3>
          <ResumeFile r={snapshot} />
        </>
      ) : (
        <>
          <p>
            <b>{row.fit.grade}</b>　
            {hits.length
              ? "履历关键词：" + hits.join("、")
              : rating.match || rating.fit || rating.reason}
          </p>
          <small>
            {{
              S: "优先定制",
              A: "重点准备",
              B: "批量准备",
              C: "低成本尝试",
              D: "排除",
            }[row.fit.grade] || "补资料后评估"}{" "}
            · {row.fit.agency ? "中介线索" : "核对招聘主体"}
            {row.fit.location ? " · 优先城市" : ""}
          </small>
          <details>
            <summary>简历匹配依据</summary>职责、技能、项目、行业、学历分别得{" "}
            {row.fit.track.parts.join(" / ")} 分，上限为 40 / 25 / 20 / 10 /
            5。关键词用于选择材料，申请资格另行核实。
          </details>
          {rating.gap && <p>{rating.gap}</p>}
          {(flags.length > 0 || blocks.length > 0 || uncertain) && (
            <div className="as-alert">
              {uncertain && (
                <b>结果待查，请先核对官网投递历史，切勿重复提交。</b>
              )}{" "}
              {[...new Set([...blocks, ...flags])].join(" · ")}
            </div>
          )}
          {gp && (
            <div className="as-group">
              <b>
                {d.group || j.company} ·{" "}
                {limit ? "限报 " + limit + "，其他已占 " + used : decision ? "参见上方限报说明" : "限额未知"}
                {d.choice ? " · 第 " + d.choice + " 志愿" : ""}
              </b>
              <small>
                {" "}
                未填批次时按同名单位提示。请按公告核对集团范围和已投名额。
              </small>
              {peers.length > 0 && (
                <details>
                  <summary>比较同批次其他岗位（{peers.length}）</summary>
                  {peers.map((p) => {
                    const x = queue.find((r) => r.j.id === p.id);
                    return (
                      <button
                        key={p.id}
                        disabled={!x}
                        onClick={() => jump(p.id)}
                      >
                        {p.role} · {x?.rating.grade} · {x?.bucket || p.status}
                      </button>
                    );
                  })}
                </details>
              )}
            </div>
          )}
          <details className="as-section" open={!jdOf(j) || undefined}>
            <summary>查看或补充 JD{gp ? "、限报与志愿" : ""}</summary>
            <div className="as-bar">
              <label>
                单位
                <input {...field("company")} />
              </label>
              <label>
                岗位
                <input {...field("role")} />
              </label>
              <label>
                截止日期
                <input type="date" {...field("deadline")} />
              </label>
            </div>
            {gp && (
              <div className="as-bar">
                <label>
                  限报范围 / 招聘批次
                  <input
                    {...field("group")}
                    placeholder="集团＋批次，关联岗位填同名"
                  />
                </label>
                <label>
                  限报名额
                  <input type="number" min="1" {...field("limit")} />
                </label>
                <label>
                  志愿顺序
                  <input type="number" min="1" {...field("choice")} />
                </label>
              </div>
            )}
            <textarea aria-label="岗位 JD 与要求" rows={5} {...field("jd")} />
            <button disabled={busy || !dirty} onClick={() => act("edit", edit)}>
              保存并重新筛选
            </button>
          </details>
          {prefs.length > 0 && (
            <details className="as-section">
              <summary>对照已确认的求职条件</summary>
              {prefs.map((x) => (
                <p key={x.key}>{x.value}</p>
              ))}
            </details>
          )}
          <div className="as-bar">
            <b>申请材料</b>
            <select
              aria-label="材料语言"
              value={lang}
              onChange={(e) => {
                setLang(e.target.value);
                setResume("");
                confirm(false);
              }}
            >
              {Object.entries(langs).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          {online && <p>国聘在线简历建议 · {(decision && j.role_category) || online}（请在官网核对）</p>}
          <select
            aria-label="实际投递简历"
            value={resume}
            onChange={(e) => {
              setResume(e.target.value);
              confirm(false);
            }}
          >
            <option value="">
              {best
                ? "推荐 · " + best.r.name + "（" + best.match + " 项关键词）"
                : "未匹配同语言简历，请选择"}
            </option>
            <option value="platform">平台在线简历 / 未使用本地文件</option>
            {recs.map(({ r }) => (
              <option key={r.id} value={r.id}>
                {r.name} {r.is_final_version ? "· 最终版" : ""}
              </option>
            ))}
          </select>
          <ResumeFile key={chosen?.id} r={chosen} />
          <FlightCheck job={j} state={state} resume={chosen||null} lang={lang}/>
          <Answers
            track={row.fit.track}
            job={j}
            key={lang}
            library={state.library}
            lang={lang}
          />
          {dirty && <p>请先保存上方修改再继续。</p>}
          <div className="as-bar">
            {target && (
              <a href={target} target="_blank" rel="noreferrer">
                {ready ? "打开官方申请" : "打开原文核实"}{" "}
                <ArrowUpRight size={15} />
              </a>
            )}
            {(decision?.portal || j.external_url) && clean(j.job_link) && (
              <a target="_blank" rel="noreferrer" href={clean(j.job_link)}>
                来源页面
              </a>
            )}
            {!uncertain && (
              <button disabled={busy || dirty} onClick={() => act("later")}>
                {d.later ? "恢复处理" : "稍后处理"}
              </button>
            )}
            {bucket === "待核实" && (
              <button
                className="primary"
                disabled={busy || dirty}
                onClick={() => {
                  if (
                    window.confirm(
                      "已核对本岗位的全部提示、报名资格及申请限制？仅加入可处理队列。",
                    )
                  )
                    act("check");
                }}
              >
                已核实，加入可处理
              </button>
            )}
            {uncertain && (
              <button
                disabled={busy}
                onClick={() => {
                  if (window.confirm("官网已明确确认未投递？")) act("clear");
                }}
              >
                确认未提交
              </button>
            )}
            {!uncertain && (
              <button disabled={busy || dirty} onClick={() => act("uncertain")}>
                结果不确定
              </button>
            )}
          </div>
          {(ready || uncertain) && (
            <div className="as-receipt">
              {receipt ? (
                <>
                  <label>
                    实际投递日期
                    <input
                      type="date"
                      max={today()}
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </label>
                  <label>
                    核实依据
                    <select
                      value={proof}
                      onChange={(e) => setProof(e.target.value)}
                    >
                      <option>官网显示提交成功</option>
                      <option>官网投递历史</option>
                      <option>已收到申请回执</option>
                    </select>
                  </label>
                  <p>
                    {j.company} · {j.role} ·{" "}
                    {chosen?.name || "平台简历或未留档"}
                  </p>
                  <div className="as-bar">
                    <button disabled={busy} onClick={() => confirm(false)}>
                      取消
                    </button>
                    <button
                      className="primary"
                      disabled={busy || dirty || !date}
                      onClick={() =>
                        act("receipt", {
                          date,
                          receipt: proof,
                          confirmed: true,
                          resumeId: chosen?.id || "",
                          version: chosen?.updated_at,
                        })
                      }
                    >
                      <Check size={15} />
                      确认已投递并下一个
                    </button>
                  </div>
                </>
              ) : (
                <button
                  className="primary"
                  disabled={busy || dirty}
                  onClick={() => confirm(true)}
                >
                  记录官网投递结果
                </button>
              )}
              <small>仅保存本机记录，不代你提交。请核实实际使用的简历。</small>
            </div>
          )}
        </>
      )}
    </div>
  );
}
