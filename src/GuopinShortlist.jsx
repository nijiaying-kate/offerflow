import React, { useState, useMemo, useEffect } from "react";
import { ArrowLeft, ListChecks } from "lucide-react";
import { shortlist, prepareBatch, packet } from "./guopinShortlist.js";
import { ResumeFile } from "./ApplyDesk";
import "./guopinShortlist.css";

export function QueueButton({ job, toggle, saving }) {
  if (!toggle) return null;
  return (
    <button
      className="gs-toggle"
      disabled={saving}
      aria-pressed={!!job.gpSelected}
      onClick={() => toggle(job)}
    >
      {job.gpSelected ? "移出待投递" : "筛选后待投递"}
    </button>
  );
}
export function QueueLink({ count, onClick }) {
  return (
    <button type="button" className="gm-link" onClick={onClick}>
      <ListChecks size={16} aria-hidden="true" />
      筛选后待投递 {count}
    </button>
  );
}
const labels = {
  summary: "自我评价",
  motivation: "申请理由",
  research: "科研",
  results: "成果",
  papers: "论文",
  work: "工作经历",
  skills: "技能",
  projects: "项目",
  languages: "语言",
  education: "教育经历",
  certs: "证书",
  topic: "研究方向",
};
function Materials({ state, row }) {
  const { name, resume, answers } = packet(state, row);
  return (
    <details className="gs-packet">
      <summary>
        审核材料 · {name || "待匹配简历"} · {answers.length} 项回答与资料
      </summary>
      <div>
        <b>
          {resume?.name ||
            (row.url.startsWith("https://c.iguopin.com/apply?")
              ? "请在国聘专属表单核对已选简历与附件"
              : "未匹配本地文件，请核对国聘在线简历")}
        </b>
        <ResumeFile r={resume} />
      </div>
      {row.j.guopin?.decision?.reason && <p>{row.j.guopin.decision.reason}</p>}
      {row.j.next_action && <p>{row.j.next_action}</p>}
      {row.flags.length > 0 && <p>核对事项 · {row.flags.join("、")}</p>}
      {!answers.length && <p>暂无匹配的中文资料，需补充后审核。</p>}
      {answers.map((r) => (
        <details key={r.key}>
          <summary>
            {r.label || labels[r.key] || r.key} ·{" "}
            {r.verified ? "已确认" : "草稿待审核"}
          </summary>
          <p>{r.value}</p>
        </details>
      ))}
    </details>
  );
}
function openJobs(rows) {
  const urls = rows.map((r) => r.url);
  if (document.documentElement.dataset.guopinBatch === "ready") {
    return new Promise((resolve) => {
      const request = crypto.randomUUID();
      function finish(n) {
        clearTimeout(timeout);
        window.removeEventListener("guopin-batch-result", receive);
        resolve(n);
      }
      function receive(e) {
        if (e.detail?.request === request) finish(e.detail.count || 0);
      }
      const timeout = setTimeout(() => finish(0), 30000);
      window.addEventListener("guopin-batch-result", receive);
      window.dispatchEvent(
        new CustomEvent("guopin-batch-open", { detail: { request, urls } }),
      );
    });
  }
  let count = 0;
  for (const url of urls) {
    try {
      const tab = window.open("about:blank", "_blank");
      if (!tab) break;
      tab.opener = null;
      tab.location.replace(url);
      count++;
    } catch {
      break;
    }
  }
  return count;
}
export default function GuopinShortlist({
  state,
  open, openJob,
  mutate,
  back,
  toggle,
  saving,
}) {
  const [busy, lock] = useState(false),
    [msg, report] = useState(""),
    [tick, refresh] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => refresh((x) => x + 1), 30000);
    return () => clearInterval(timer);
  }, []);
  const rows = useMemo(() => shortlist(state), [state, tick]);
  const eligible = rows.filter((r) => !r.reasons.length);
  async function prepare(n) {
    if (busy || saving) return;
    lock(true);
    const batch = eligible.slice(0, n);
    try {
      report("正在核对本批岗位与名额…");
      await mutate((s) => prepareBatch(s, batch, n));
      const opened = await openJobs(batch);
      report(
        "已整理 " +
          batch.length +
          " 岗的材料，已打开或复用 " +
          opened +
          " 个网页。" +
          (opened < batch.length
            ? "如遇弹窗拦截，可点「打开网页」或重新加载 OfferBloom 扩展并刷新此页。"
            : "") +
          "尚未提交。",
      );
    } catch (e) {
      report(e.message || "准备失败，请重试。");
    } finally {
      lock(false);
    }
  }
  return (
    <section className="gp gp-month gs">
      <button onClick={back}>
        <ArrowLeft size={15} />
        返回国聘网
      </button>
      <header>
        <div>
          <small>国聘网 · 投递前审核</small>
          <h2>筛选后待投递</h2>
          按优先城市、匹配度及投递建议排序，匹配相同时先看截止时间。
        </div>
        <strong>
          {eligible.length} 可准备 · {rows.length - eligible.length} 暂缓
        </strong>
      </header>
      {!rows.length && (
        <p className="gs-empty">
          在岗位右侧点击「筛选后待投递」，即可加入此页。已投递或已归档的岗位会自动移出。
        </p>
      )}
      {rows.map((row, i) => {
        const { j, reasons, end, limit, used, url } = row;
        return (
          <article key={j.id} className="gs-row">
            <span className="gs-index">{String(i + 1).padStart(2, "0")}</span>
            <button className="gs-title" onClick={() => openJob(j)}>
              <b>{j.role}</b>
              <small>
                {j.company} · {j.location || "地点待核实"}
              </small>
            </button>
            <div>
              <b>
                {reasons.length
                  ? "暂缓"
                  : j.gpPrepared
                    ? "材料待审核"
                    : "待准备"}
              </b>
              <small>
                {end} · {limit ? "已用 " + used + " / " + limit : "名额待核实"}
              </small>
              <button onClick={() => open("jobs", j)}>编辑岗位</button>
            </div>
            {url && !reasons.length && (
              <a href={url} target="_blank" rel="noreferrer">
                打开网页 ↗
              </a>
            )}
            <QueueButton {...{ job: j, toggle, saving: saving || busy }} />
            {reasons.length ? (
              <div className="gs-note">{reasons.join(" · ")}</div>
            ) : j.gpPrepared ? (
              <Materials {...{ row, state }} />
            ) : null}
          </article>
        );
      })}
      <footer>
        <div>
          <b>只准备材料和网页，等你确认后再投递</b>
          <small>按上方可准备顺序选取。特殊表单需核对，签名由本人完成。</small>
          <div role="status">{msg}</div>
        </div>
        <button
          data-prepare=""
          disabled={busy || saving || !eligible.length}
          onClick={() => prepare(10)}
        >
          投递前10个
        </button>
        <button
          className="gp-main"
          data-prepare=""
          disabled={busy || saving || !eligible.length}
          onClick={() => prepare(Infinity)}
        >
          全部投递
        </button>
      </footer>
    </section>
  );
}
