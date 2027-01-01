import { PlatformActions } from "./PlatformActions";
import {QueueFocus,useQueueTarget} from "./QueueFocus";
import { hasSubmission, pendingApplication } from "./lifecycle";
import ApplyDesk from "./ApplyDesk.jsx";
import { services, isMynavi } from "./mynavi";
import JobGrade, { gradeBreakdown } from "./JobGrade";
import { rateJob, loadPlans, savePlans } from "./linkedinProfile";
import LinkedInCapture from "./LinkedInCapture";
import { useState, useMemo } from "react";
import { Cell } from "./Applications";
import { markets, stages } from "./channels";
import {
  isLinked,
  market,
  norm,
  prepare,
  sentDay,
  patchJobs,
} from "./linkedinJobs";
import { safeUrl } from "./model";
import "./linkedin.css";
const tabs = {
  新发现: (j) => j.status === "to_review" && pendingApplication(j),
  待投递: (j) => j.status === "to_apply" && pendingApplication(j),
  全部岗位: () => true,
  已投递: (j) => hasSubmission(j) || !!sentDay(j),
  面试: (j) => j.status === "interviewing",
  Offer: (j) => j.status === "offer",
  已归档: (j) => j.is_archived,
};
export default function LinkedIn({ openJob,
  state,
  mutate,
  notify,
  open,
  mynavi = false,
}) {
  const target=useQueueTarget(state.jobs);
  const belongs = mynavi ? isMynavi : isLinked;
  const [plans, setPlans] = useState(loadPlans);
  const [grade, setGrade] = useState("");
  const [rating, showRating] = useState(null);
  const change = (plan) => {
    const next = { ...plans, [plan.country]: plan };
    try {
      savePlans(next);
      setPlans(next);
    } catch {
      notify("本地搜索条件保存失败", true);
    }
  };
  const [description, showDescription] = useState(null);
  const [tab, setTab] = useState(target?"全部岗位":"待投递"),
    [q, setQuery] = useState(""),
    [region, setRegion] = useState(""),
    [picked, setPicked] = useState([]),
    [limit, setLimit] = useState(60);
  const [adding, setAdding] = useState(false),
    [raw, setRaw] = useState(""),
    [country, setCountry] = useState("JP"),
    [busy, setBusy] = useState(false);
  const preview = useMemo(
    () =>
      raw.trim()
        ? prepare(raw, state.jobs, country, mynavi)
        : { rows: [], duplicates: [], errors: [] },
    [raw, state.jobs, country, mynavi],
  );
  const companies = useMemo(() => {
    const map = new Map();
    for (const j of state.jobs) {
      const k = norm(j.company);
      if (k === "待补充") continue;
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(j);
    }
    return map;
  }, [state.jobs]);
  const jobs = useMemo(
    () => state.jobs.filter(belongs).reverse(),
    [state.jobs, belongs],
  );
  const scores = useMemo(
    () =>
      new Map(
        jobs.map((j) => [j.id, rateJob(j, plans[mynavi ? "JP" : market(j)])]),
      ),
    [jobs, plans],
  );
  const matches = jobs.filter(
    (j) =>
      (!target || j.id===target.id) && (!region || (mynavi ? j.source : market(j)) === region) &&
      norm(
        [j.company, j.role, j.location, j.job_link, j.linkedin_term].join(" "),
      ).includes(norm(q)),
  );
  const accepts = (j, g) =>
    [scores.get(j.id).grade, scores.get(j.id).gradeType].includes(g);
  const groupWithoutGrade = (g) =>
    matches.filter(
      (j) =>
        j.is_archived === (tab === "已归档") && tabs[tab](j) && accepts(j, g),
    ).length;
  const filtered = grade ? matches.filter((j) => accepts(j, grade)) : matches;
  const group = (t) =>
    filtered.filter((j) => j.is_archived === (t === "已归档") && tabs[t](j));
  const weight = (j) =>
    scores.get(j.id).grade === "?" ? -1 : scores.get(j.id).score;
  const rows = group(tab).sort((a, b) => weight(b) - weight(a)),
    visible = rows.slice(0, limit);
  const selected = visible
    .filter((j) => picked.includes(j.id))
    .map((j) => j.id);
  const reset = () => {
    setPicked([]);
    setLimit(60);
  };
  async function run(fn) {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      notify(e.message, true);
    } finally {
      setBusy(false);
    }
  }
  async function add() {
    let n = 0, skipped = 0, failed = 0;
    await mutate((s) => {
      const { rows, duplicates, errors } = prepare(raw, s.jobs, country, mynavi);
      skipped = duplicates.length;
      failed = errors.length;
      n = rows.length;
      return { ...s, jobs: [...s.jobs, ...rows.reverse()] };
    });
    notify("已加入 " + n + " 个岗位 · 重复 " + skipped + " · 未识别 " + failed);
    if (!failed) setRaw("");
    setAdding(!!failed);
    setGrade("");
    setTab("待投递");
    setRegion("");
    setQuery("");
    reset();
  }
  const update = (ids, changes) =>
    mutate((s) => {
      const targets = new Set(ids);
      const expected = new Map(jobs.map(j => [j.id, j.updated_at]));
      const current = s.jobs.filter(j => targets.has(j.id) && belongs(j));
      if (current.length !== targets.size || current.some(j => expected.get(j.id) !== j.updated_at))
        throw Error("岗位已更新，请重新核对后再保存");
      return patchJobs(s, targets, changes, belongs);
    });
  const batch = (ids, changes) =>
    run(async () => {
      await update(ids, changes);
      const label = changes.status ? stages[changes.status] : changes.is_archived ? "已归档" : "已恢复";
      notify("本地记录已更新 · " + label + " " + ids.length + " 个岗位");
      setPicked((xs) => xs.filter((id) => !ids.includes(id)));
    });
  return (
    <section className="ragent li-work">
      <QueueFocus target={target}/>
      <div className="li-bar">
        <h1>{mynavi ? "Mynavi" : "LinkedIn"}</h1>
        {!mynavi && <ApplyDesk {...{state,mutate,notify}} platform="LinkedIn"/>}
        <button className="li-main" onClick={() => setAdding(!adding)}>
          {adding ? "收起" : "+ 批量导入"}
        </button>
      </div>
      {mynavi ? (
        <div className="li-bar">
          {Object.entries(services).map(([name, url]) => (
            <a key={name} target="_blank" rel="noreferrer" href={url}>
              {name} ↗
            </a>
          ))}
        </div>
      ) : (
        <LinkedInCapture
          jobs={state.jobs}
          mutate={mutate}
          country={country}
          setCountry={setCountry}
          plans={plans}
          change={change}
          onImport={(auto) => {
            setGrade("");
            setTab(auto ? "新发现" : "待投递");
            setRegion("");
            setQuery("");
            reset();
          }}
        />
      )}
      {rating && (
        <dialog
          className="li-description"
          ref={(d) => {
            if (d && !d.open) d.showModal();
          }}
          onClose={() => showRating(null)}
        >
          <div className="li-bar">
            <strong>
              {rating.company} · {rating.role}
            </strong>
            <button onClick={() => showRating(null)}>关闭</button>
          </div>
          <article>
            <b>
              <JobGrade analysis={scores.get(rating.id)} /> ·{" "}
              {rating.linkedin_term || "已有岗位"}
            </b>
            <p>
              {scores.get(rating.id)?.raw != null &&
                "分项合计 " + scores.get(rating.id).raw + " 分 · "}
              {scores.get(rating.id)?.reason}
            </p>
            <p>{scores.get(rating.id)?.fit}</p>
            <p>待核实 · {scores.get(rating.id)?.gap}</p>
            <p>
              {gradeBreakdown(scores.get(rating.id)).split("\n").join("　")}
            </p>
            按履历证据和岗位要求估算，未确认的硬性条件会限制最高评级。
          </article>
        </dialog>
      )}
      {description && (
        <dialog
          className="li-description"
          ref={(d) => {
            if (d && !d.open) d.showModal();
          }}
          onClose={() => showDescription(null)}
        >
          <div className="li-bar">
            <strong>
              {description.company} · {description.role}
            </strong>
            <button onClick={() => showDescription(null)}>关闭</button>
          </div>
          <article>{description.linkedin_jd}</article>
        </dialog>
      )}
      {adding && (
        <div className="li-panel">
          <div className="li-bar">
            <b>粘贴岗位链接，每行一个</b>
            {mynavi ? (
              <span>自动识别転職、新卒和 AGENT 链接</span>
            ) : (
              <select
                aria-label="导入地区"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
              >
                {Object.entries(markets).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            )}
          </div>
          也可从 Excel 粘贴或导入
          CSV。前四列依次为链接、公司、岗位、地点，仅链接必填。{mynavi?"兼容原七列格式。":"后四列可选：申请方式、官网链接、截止日期、JD。仅链接不评级。"}
          <textarea
            rows={5}
            aria-label="岗位链接列表"
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            placeholder={
              mynavi
                ? "粘贴マイナビ岗位详情链接"
                : "https://www.linkedin.com/jobs/view/123456789/"
            }
          />
          <input
            aria-label="选择 CSV"
            type="file"
            accept=".csv,.tsv,.txt"
            onChange={async (e) => {
              const file = e.target.files[0];
              if (file) setRaw(await file.text());
            }}
          />
          <div className="li-bar">
            <span>
              可导入 {preview.rows.length} · 重复 {preview.duplicates.length} ·
              无效 {preview.errors.length}{" "}
              {preview.errors.slice(0, 4).join("、")}
            </span>
            <button
              disabled={!preview.rows.length || busy}
              className="li-main"
              onClick={() => run(add)}
            >
              加入投递队列
            </button>
          </div>
        </div>
      )}
      <div className="li-tabs">
        {Object.keys(tabs).map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            onClick={() => {
              setTab(t);
              reset();
            }}
          >
            {t} <b>{group(t).length}</b>
          </button>
        ))}
      </div>
      <div className="ragent-filters">
        <label>
          评级
          <select
            value={grade}
            onChange={(e) => {
              setGrade(e.target.value);
              reset();
            }}
          >
            <option value="">全部评级</option>
            {["S", "A", "匹配型", "挑战型", "B", "C", "D", "?"].map((g) => (
              <option key={g} value={g}>
                {g === "?" ? "待补 JD" : g.length > 1 ? "A · " + g : g + " 级"}{" "}
                · {groupWithoutGrade(g)}
              </option>
            ))}
          </select>
        </label>
        <label>
          搜索
          <input
            type="search"
            value={q}
            placeholder="公司、岗位、地点或 ID"
            onChange={(e) => {
              setQuery(e.target.value);
              reset();
            }}
          />
        </label>
        <label>
          {mynavi ? "来源" : "地区"}
          <select
            value={region}
            onChange={(e) => {
              setRegion(e.target.value);
              reset();
            }}
          >
            <option value="">{mynavi ? "全部来源" : "全部地区"}</option>
            {Object.entries(
              mynavi
                ? Object.fromEntries(Object.keys(services).map((k) => [k, k]))
                : markets,
            ).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!rows.length ? (
        <div className="li-panel">
          暂无符合条件的岗位。
          {tab === "待投递" ? "导入后可直接编辑，打开申请不会改动状态。" : ""}
        </div>
      ) : (
        <div className="ragent-scroll">
          <table>
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="选择当前显示岗位"
                    checked={selected.length === visible.length}
                    onChange={(e) =>
                      setPicked(
                        e.target.checked ? visible.map((j) => j.id) : [],
                      )
                    }
                  />
                </th>
                {[
                  "评级",
                  "公司 / 岗位",
                  "推荐理由",
                  mynavi ? "来源 / 地点" : "地区 / 地点",

                  "进度 / 投递日",
                  "操作",
                ].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((j) => {
                const similar = (companies.get(norm(j.company)) || []).filter(
                  (x) => x.id !== j.id,
                );
                const exact = similar.find(
                  (x) => norm(x.role) === norm(j.role),
                );
                const save = (changes) => batch([j.id], changes);
                const cell = (key, label, type = "text") => (
                  <Cell
                    type={type}
                    required={["company", "role"].includes(key)}
                    label={label}
                    value={j[key]}
                    placeholder={label}
                    onSave={(v) => update([j.id], { [key]: v })}
                  />
                );
                const url = safeUrl(
                  j.external_url && j.direct_country
                    ? j.external_url
                    : j.job_link,
                );
                return (
                  <tr key={j.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={"选择 " + j.role}
                        checked={selected.includes(j.id)}
                        onChange={(e) =>
                          setPicked(
                            e.target.checked
                              ? [...selected, j.id]
                              : selected.filter((id) => id !== j.id),
                          )
                        }
                      />
                    </td>
                    <td>
                      <button
                        className="li-grade"
                        data-grade={scores.get(j.id).grade}
                        title={
                          gradeBreakdown(scores.get(j.id)) +
                          "\n" +
                          scores.get(j.id).reason
                        }
                        aria-label={j.company + " 评级理由"}
                        onClick={() => showRating(j)}
                      >
                        <JobGrade analysis={scores.get(j.id)} />
                      </button>
                    </td>
                    <td>
                      {cell("company", "公司")}
                      {cell("role", "岗位")}
                      {similar.length > 0 && (
                        <small
                          title={similar
                            .slice(0, 10)
                            .map((x) =>
                              [x.source, x.role, stages[x.status]].join(" · "),
                            )
                            .join("\n")}
                        >
                          {exact ? "疑似同岗" : "同公司"} ·{" "}
                          {(exact || similar[0]).source} · {similar.length} 条
                        </small>
                      )}
                    </td>
                    <td className="li-reason">
                      <div>
                        <b>匹配</b>
                        {scores.get(j.id).fit}
                      </div>
                      <div>
                        <b>待核实</b>
                        {scores.get(j.id).gap}
                      </div>
                    </td>
                    <td>
                      {mynavi ? (
                        <span>{j.source}</span>
                      ) : (
                        <select
                          aria-label="岗位地区"
                          value={market(j)}
                          onChange={(e) =>
                            save({
                              linkedin_country: e.target.value,
                              direct_country: j.direct_country
                                ? e.target.value
                                : undefined,
                            })
                          }
                        >
                          {Object.entries(markets).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      )}
                      {cell("location", "地点")}
                    </td>
                    <td>
                      <select
                        className={j.is_archived || j.registering ? "" : "status-" + j.status}
                        aria-label="投递状态"
                        value={j.registering ? "registering" : j.status}
                        onChange={(e) =>
                          save({ status: e.target.value, registering: false })
                        }
                      >
                        {Object.entries(stages)
                          .filter(([k]) => k !== "registering" || j.registering)
                          .map(([k, v]) => (
                            <option
                              key={k}
                              value={k}
                              disabled={k === "registering"}
                            >
                              {v}
                            </option>
                          ))}
                      </select>
                      {sentDay(j) && (
                        <Cell
                          type="date"
                          label="投递日期"
                          value={sentDay(j)}
                          onSave={(v) => update([j.id], { applied_date: v })}
                        />
                      )}
                    </td>
                    <td>
                      <PlatformActions job={j} disabled={busy} {...{openJob, mutate, notify}} />
                      <div className="li-actions">
                        <div>
                          {url && (
                            <a href={url} target="_blank" rel="noreferrer">
                              打开申请 ↗
                            </a>
                          )}
                          {j.status === "to_review" && !j.is_archived ? (
                            <button
                              className="li-main"
                              onClick={() => save({ status: "to_apply" })}
                            >
                              加入队列
                            </button>
                          ) : j.is_archived ? (
                            <button
                              onClick={() => save({ is_archived: false })}
                            >
                              恢复
                            </button>
                          ) : (
                            !tabs.已投递(j) &&
                            !["abandoned", "rejected"].includes(j.status) && (
                              <button
                                className="li-main"
                                disabled={busy}
                                onClick={() => save({ status: "applied" })}
                              >
                                已投递
                              </button>
                            )
                          )}
                        </div>
                        <div>
                          {j.linkedin_jd && (
                            <button onClick={() => showDescription(j)}>
                              JD
                            </button>
                          )}
                          <button onClick={() => open("jobs", j)}>编辑</button>
                          {!j.is_archived && (
                            <button onClick={() => save({ is_archived: true })}>
                              归档
                            </button>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {visible.length < rows.length && (
        <button onClick={() => setLimit(limit + 60)}>
          显示更多 · {visible.length} / {rows.length}
        </button>
      )}
      {!!selected.length && (
        <div className="ragent-bottom">
          已选 {selected.length}
          {tab !== "已归档" && (
            <>
              <button
                disabled={busy}
                onClick={() => batch(selected, { status: "to_apply" })}
              >
                加入待投递
              </button>
              <button
                disabled={busy}
                onClick={() => batch(selected, { status: "applied" })}
              >
                标记已投递
              </button>
            </>
          )}
          <button
            disabled={busy}
            onClick={() => batch(selected, { is_archived: tab !== "已归档" })}
          >
            {tab === "已归档" ? "批量恢复" : "批量归档"}
          </button>
        </div>
      )}
    </section>
  );
}
