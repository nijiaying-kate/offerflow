import { services, isMynavi } from "./mynavi";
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
import { safeUrl, newResume, upsert } from "./model";
import "./linkedin.css";
const method = (j) =>
  j.direct_country ? "官网" : j.easy_apply ? "Easy Apply" : "待确认";
const methods = ["待确认", "Easy Apply", "官网"];
const tabs = {
  待投递: (j) => j.status === "to_apply",
  全部岗位: () => true,
  已投递: (j) =>
    !!sentDay(j) ||
    [
      "applied",
      "waiting_for_response",
      "assessment",
      "interviewing",
      "offer",
    ].includes(j.status),
  面试: (j) => j.status === "interviewing",
  Offer: (j) => j.status === "offer",
  已归档: (j) => j.is_archived,
};
function options(values) {
  return values.map((v) => <option key={v}>{v}</option>);
}
export default function LinkedIn({
  state,
  mutate,
  notify,
  open,
  mynavi = false,
}) {
  const belongs = mynavi ? isMynavi : isLinked;
  const [description, showDescription] = useState(null);
  const [tab, setTab] = useState("待投递"),
    [q, setQuery] = useState(""),
    [region, setRegion] = useState(""),
    [mode, setMode] = useState(""),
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
  const jobs = state.jobs.filter(belongs).reverse();
  const filtered = jobs.filter(
    (j) =>
      (!region || (mynavi ? j.source : market(j)) === region) &&
      (!mode || method(j) === mode) &&
      norm([j.company, j.role, j.location, j.job_link].join(" ")).includes(
        norm(q),
      ),
  );
  const group = (t) =>
    filtered.filter((j) => j.is_archived === (t === "已归档") && tabs[t](j));
  const rows = group(tab),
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
    let n = 0;
    await mutate((s) => {
      const { rows } = prepare(raw, s.jobs, country, mynavi);
      n = rows.length;
      return { ...s, jobs: [...s.jobs, ...rows.reverse()] };
    });
    notify("已加入 " + n + " 个岗位");
    if (!preview.errors.length) setRaw("");
    setAdding(!!preview.errors.length);
    setTab("待投递");
    setRegion("");
    setQuery("");
    setMode("");
    reset();
  }
  const update = (ids, changes) =>
    mutate((s) => patchJobs(s, new Set(ids), changes, belongs));
  const batch = (ids, changes) =>
    run(async () => {
      await update(ids, changes);
      setPicked((xs) => xs.filter((id) => !ids.includes(id)));
    });
  return (
    <section className="ragent li-work">
      <div className="li-bar">
        <h1>{mynavi ? "Mynavi" : "LinkedIn"}</h1>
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
          onImport={() => {
            setTab("待投递");
            setRegion("");
            setMode("");
            setQuery("");
            reset();
          }}
        />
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
          CSV。按列填写链接、公司、岗位、地点、申请方式、官网链接、截止日（YYYY-MM-DD）。仅链接必填。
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
          搜索
          <input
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
        <label>
          申请方式
          <select
            value={mode}
            onChange={(e) => {
              setMode(e.target.value);
              reset();
            }}
          >
            <option value="">全部方式</option>
            {options(mynavi ? ["待确认", "官网"] : methods)}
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
                  "公司 / 岗位",
                  mynavi ? "来源 / 地点" : "地区 / 地点",
                  "申请方式",
                  "进度 / 投递日",
                  "截止日 / 简历",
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
                const resumes = state.resumes.filter((r) => r.job_id === j.id);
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
                        aria-label="方式"
                        value={method(j)}
                        onChange={(e) =>
                          save({
                            linkedin_country: mynavi ? undefined : market(j),
                            direct_country:
                              e.target.value === "官网"
                                ? mynavi
                                  ? "JP"
                                  : market(j)
                                : undefined,
                            easy_apply: e.target.value === "Easy Apply",
                          })
                        }
                      >
                        {options(mynavi ? ["待确认", "官网"] : methods)}
                      </select>
                      {j.direct_country &&
                        cell("external_url", "官网链接", "url")}
                    </td>
                    <td>
                      <select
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
                      {cell("deadline", "截止日", "date")}
                      <select
                        aria-label="关联简历"
                        value=""
                        onChange={(e) => {
                          const id = e.target.value;
                          if (resumes.some((r) => r.id === id))
                            return goResume(id);
                          const base = state.resumes.find((r) => r.id === id);
                          const r = {
                            ...newResume(j),
                            tailored: true,
                            resume_draft: base?.resume_draft || "",
                            name: j.company + " · " + (base?.name || j.role),
                          };
                          run(async () => {
                            await mutate((s) => upsert(s, "resumes", r));
                            goResume(r.id);
                          });
                        }}
                      >
                        <option value="" disabled>
                          {resumes.length
                            ? resumes.length + " 份简历"
                            : "＋ 简历"}
                        </option>
                        {resumes.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                        <option value="blank">新建简历</option>
                        {state.resumes
                          .filter(
                            (r) => !r.job_id && !r.tailored && !r.captured_at,
                          )
                          .map((r) => (
                            <option key={r.id} value={r.id}>
                              复制 · {r.name}
                            </option>
                          ))}
                      </select>
                    </td>
                    <td>
                      {url && (
                        <a href={url} target="_blank" rel="noreferrer">
                          打开申请 ↗
                        </a>
                      )}
                      {j.is_archived ? (
                        <button onClick={() => save({ is_archived: false })}>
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
                      <div>
                        {j.linkedin_jd && (
                          <button onClick={() => showDescription(j)}>JD</button>
                        )}
                        <button onClick={() => open("jobs", j)}>详情</button>
                        {!j.is_archived && (
                          <button onClick={() => save({ is_archived: true })}>
                            归档
                          </button>
                        )}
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
