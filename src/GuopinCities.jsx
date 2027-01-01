import React, { useEffect, useMemo, useState } from "react";
import { ArrowLeft, MapPin } from "lucide-react";
import {
  cityNames,
  cityList,
  reviewedRows,
  mergeReviews,
} from "./guopinCities";
import { postingId } from "./guopinExclusions";
import { ArchiveButtons } from "./GuopinDecisions.jsx";
import { safeUrl } from "./model";
import "./guopinCities.css";

function ImportReviews({ state, mutate, notify }) {
  const [input, setInput] = useState(""),
    [busy, lock] = useState(false);
  const rows = useMemo(() => {
    try {
      return input.trim() ? reviewedRows(input, state) : [];
    } catch {
      return null;
    }
  }, [input, state]);
  const valid = rows?.filter((r) => r.job) || [];
  async function save() {
    lock(true);
    try {
      await mutate((s) =>
        mergeReviews(
          s,
          input,
          valid.map((r) => postingId(r.job)),
        ),
      );
      setInput("");
      notify("已加入三城岗位 " + valid.length + " 条，未投递");
    } catch (e) {
      notify(e.message, true);
    } finally {
      lock(false);
    }
  }
  return (
    <details className="gp-batch">
      <summary>导入三城核实结果</summary>
      <textarea
        aria-label="三城核实结果"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="粘贴已核实的国聘岗位 JSON，仅在本机去重和保存"
        rows={3}
      />
      {rows === null ? (
        <p>请核对 JSON 格式、职位编号、建议及日期。</p>
      ) : (
        rows.length > 0 && (
          <>
            <p>
              可新增 {valid.length} · 跳过 {rows.length - valid.length} ·
              已有记录不改动
            </p>
            <div className="gp-previews">
              {rows.map((r, i) => (
                <div key={i}>
                  {i + 1}.{" "}
                  {r.problem ||
                    [
                      r.job.company,
                      r.job.role,
                      r.job.guopin.decision.label,
                    ].join(" · ")}
                </div>
              ))}
            </div>
            <button disabled={!valid.length || busy} onClick={save}>
              仅保存到本机（{valid.length}）
            </button>
          </>
        )
      )}
    </details>
  );
}
export default function GuopinCities({
  state,
  mutate,
  open, openJob,
  archiveProps,
  back,
  notify,
  decided,
  undoNode,
}) {
  const [city, setCity] = useState("三城"),
    [status, setStatus] = useState("全部"),
    [query, setQuery] = useState(""),
    [now, setTime] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setTime(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);
  const all = cityList(state.jobs, state.guopinExclusions, decided, now);
  const entries = all.filter((x) => city === "三城" || x.cities.includes(city));
  const visible = entries.filter(
    ({ job: j, decision: d }) =>
      (status === "全部" || d.label === status) &&
      [j.company, j.role, j.location, j.role_category, d.reason]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
  );
  return (
    <section className="gp gp-month gp-cities">
      <button onClick={back}>
        <ArrowLeft size={15} />
        返回国聘网
      </button>
      <header>
        <div>
          <small>国聘网 · 校招与社招</small>
          <h2>上海 · 杭州 · 成都</h2>
          按北京时间从早到晚排列，未公布截止时间的排在最后。必投专区单列。
        </div>
        <strong>
          <MapPin size={20} />
          {visible.length} 个岗位 ·{" "}
          {new Set(visible.map((x) => x.job.company)).size} 家单位
        </strong>
      </header>
      <div className="gp-actions">
        {["三城", ...cityNames].map((c) => (
          <button
            key={c}
            aria-pressed={c === city}
            onClick={() => {
              setCity(c);
              setStatus("全部");
            }}
          >
            {c} {all.filter((x) => c === "三城" || x.cities.includes(c)).length}
          </button>
        ))}
        <input
          type="search"
          aria-label="搜索三城岗位"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="单位、岗位、地点或简历"
        />
      </div>
      <div className="gp-actions">
        {["全部", "能投", "条件投", "备选", "暂缓"].map((s) => (
          <button
            key={s}
            aria-pressed={s === status}
            onClick={() => setStatus(s)}
          >
            {s}{" "}
            {
              entries.filter((x) => s === "全部" || s === x.decision.label)
                .length
            }
          </button>
        ))}
      </div>
      <p className="gp-caption">
        能投表示按公开条件建议报名，条件投需先满足列明条件。未公布限额不代表不限投。多地岗位只计一次。
      </p>
      {undoNode}
      <div className="gm-table">
        <div className="gm-row gm-label">
          <span>截止时间 ↑</span>
          <span>岗位与匹配理由</span>
          <span>建议与操作</span>
        </div>
        {visible.map(({ job: j, stamp, decision: d }) => (
          <div key={j.id} className="gm-row">
            <time>
              <b>{stamp.slice(0, 10) || "未公布"}</b>
              <br />
              {stamp.slice(11)}
              {stamp.endsWith(" 00:00:00") || stamp.endsWith(" 00:00") ? (
                <small>前一日内办理</small>
              ) : null}
              <small>{j.location}</small>
            </time>
            <div>
              <button className="gm-job" onClick={() => openJob(j)}>
                <b>{j.role}</b>
                <small>{j.company}</small>
              </button>
              <button onClick={() => open("jobs", j)}>编辑岗位</button>
              <div className="gc-reason">{d.reason}</div>
              <small>限投 · {d.quota}</small>
              <small>
                简历 · {j.role_category || "见岗位详情"}　{d.reviewed} 核实
              </small>
            </div>
            <div className="gc-tools">
              <div>
                <b data-result={d.label}>{d.label}</b>　
                <a href={safeUrl(j.job_link)} target="_blank" rel="noreferrer">
                  岗位原文 ↗
                </a>
              </div>
              <ArchiveButtons
                job={j}
                {...archiveProps}
                toggle={
                  ["能投", "条件投"].includes(d.label) || j.gpSelected
                    ? archiveProps.toggle
                    : null
                }
              />
            </div>
          </div>
        ))}
        {!visible.length && (
          <p>
            当前筛选下没有岗位。已申请、已排除、已归档和已截止的职位不在此页展示。
          </p>
        )}
      </div>
      <ImportReviews {...{ state, mutate, notify }} />
    </section>
  );
}
