import { QueueButton } from "./GuopinShortlist.jsx";
import { exclusionReason } from "./guopinExclusions";
import React, { useState } from "react";
import {
  applyDecisions,
  archiveTargets,
  decisionGroup,
  decisionGroups,
  previewDecisions,
  reviewable,
} from "./guopinDecisions.js";
import { safeUrl } from "./model";

export function DecisionImport({ jobs, mutate, notify, select }) {
  const [preview, show] = useState([]);
  const [issue, warn] = useState("");
  const [busy, lock] = useState(false);
  async function read(e) {
    const file = e.target.files[0];
    e.target.value = "";
    show([]);
    warn("");
    if (!file) return;
    lock(true);
    try {
      if (file.size > 2 * 1024 * 1024) throw Error("文件过大");
      show(previewDecisions(jobs, JSON.parse(await file.text())));
    } catch (err) {
      warn(
        err instanceof SyntaxError ? "请选择有效的 JSON 文件。" : err.message,
      );
    } finally {
      lock(false);
    }
  }
  async function save() {
    lock(true);
    try {
      await mutate((s) => applyDecisions(s, preview));
      show([]);
      select(decisionGroup(preview[0].decision));
      notify("已在本机同步 " + preview.length + " 个岗位的核实结果");
    } catch (err) {
      warn(err.message);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="gp-import">
      <label>
        同步本机核实结果（JSON）
        <input type="file" accept=".json" disabled={busy} onChange={read} />
      </label>
      {issue && <p role="alert">{issue}</p>}
      {!!preview.length && (
        <>
          <p>
            只更新已有国聘岗位的建议与限报说明，保留投递状态。
            {decisionGroups
              .map(
                (g) =>
                  g +
                  " " +
                  preview.filter(
                    ({ decision }) => decisionGroup(decision) === g,
                  ).length,
              )
              .join(" · ")}
          </p>
          <ol>
            {preview.map(({ job, decision: d }) => (
              <li key={job.id}>
                {d.label} · {job.company} · {job.role} · {d.reason} {d.quota}
              </li>
            ))}
          </ol>
          <button className="gp-main" disabled={busy || !!issue} onClick={save}>
            同步到本机（{preview.length}）
          </button>{" "}
          <button disabled={busy} onClick={() => show([])}>
            取消
          </button>
        </>
      )}
    </div>
  );
}

export function ArchiveButtons({ job, jobs, change, saving, rules, toggle }) {
  if (job.is_archived) {
    if (!reviewable(job)) return null;
    const blocked = exclusionReason(job, rules);
    if (blocked) return <small className="gp-optout">{blocked}</small>;
    return (
      <button
        className="gp-restore"
        disabled={saving}
        onClick={() => change([job], false)}
      >
        恢复岗位
      </button>
    );
  }
  const single = archiveTargets(jobs, job);
  if (!single.length) return null;
  const company = archiveTargets(jobs, job, true);
  return (
    <div className="gp-decline">
      <QueueButton {...{job, toggle, saving}} />
      <button
        disabled={saving}
        onClick={() => change(single, true, "job")}
        title="仅排除这个岗位，仍推荐同公司其他岗位"
      >
        不投递此岗位
      </button>
      <button
        disabled={saving || !company.length}
        onClick={() => change(company, true, "company")}
        title={
          job.company +
          " · 归档本单位当前未投的 " +
          company.length +
          " 岗，今后也不再推荐该公司"
        }
      >
        不投递此公司<small aria-hidden="true">{company.length}</small>
      </button>
    </div>
  );
}

export function DecisionDetails({ job, decision: d }) {
  return (
    <div className="gp-decision" data-kind={d.label}>
      <div>
        <b>{d.label}</b> {job.role_category} <small>· {d.reviewed} 核实</small>
      </div>
      <div>{d.reason}</div>
      <div className="gp-limit">
        限报 · {d.quota}{" "}
        {d.portal && (
          <a target="_blank" rel="noreferrer" href={safeUrl(d.portal)}>
            招聘官网 ↗
          </a>
        )}
      </div>
    </div>
  );
}

export function ExclusionList({ rules, change, saving }) {
  if (!rules.length) return null;
  return (
    <section className="gp-exclusions" aria-label="以后不再推荐">
      <h3>以后不再推荐</h3>
      <p>解除排除会恢复这次归档的岗位，其他单独排除的岗位仍保留。</p>
      {rules.map((r) => (
        <div key={r.id}>
          <b>{r.scope === "company" ? "整家公司" : "仅此岗位"}</b>
          <span>
            {r.company}
            {r.scope === "job" &&
              " · " +
                [r.role, r.location, r.posting && "编号 " + r.posting]
                  .filter(Boolean)
                  .join(" · ")}
          </span>
          <button
            type="button"
            disabled={saving}
            onClick={() => change([], false, r.id)}
          >
            {r.scope === "company" ? "解除公司排除" : "解除岗位排除"}
          </button>
        </div>
      ))}
    </section>
  );
}
