import { useState, useMemo } from "react";
import { Panel } from "./Assist";
import { reviewFor, recordReview, changesBetween } from "./reviewGate";
import { jobFacts } from "./lifecycle";
import { safeUrl, sameData } from "./model";
import { kitChannel, exportPack } from "./kitRules";
import { officialLink } from "./directChannels";

const names = {
  draft: "准备材料",
  review: "等待你审核",
  revise: "待修改",
  changed: "材料有改动 · 重新交审",
  ready: "审核通过 · 待本人提交",
  blocked: "需重新核对",
  submitted: "已记录投递",
};
function Delta({ a, b }) {
  const d = changesBetween(a, b);
  return (
    <>
      {d.removed.length > 0 && <pre>原文移除{"\n" + d.removed.join("\n")}</pre>}
      {d.added.length > 0 && <pre>本版新增{"\n" + d.added.join("\n")}</pre>}
      {!d.added.length && !d.removed.length && (
        <small>{d.reordered ? "段落顺序有调整" : "正文无逐行差异"}</small>
      )}
    </>
  );
}
export function Compare({ resumes, current }) {
  const [id, select] = useState("");
  const other = resumes.find((x) => x.id === id);
  if (!current?.resume_draft) return null;
  return (
    <details>
      <summary>简历版本对比</summary>
      <div className="assistContent">
        <select
          aria-label="选择对照简历"
          value={id}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">选择原版或历史版本</option>
          {resumes
            .filter((x) => x.id !== current.id && x.resume_draft)
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} · {x.updated_at?.slice(0, 10)}
              </option>
            ))}
        </select>
        {other && <Delta a={other.resume_draft} b={current.resume_draft} />}
        <small>只比较正文。请单独核对排版与附件。</small>
      </div>
    </details>
  );
}
function Review({
  state,
  job: j,
  observed,
  mutate,
  notify,
  openJob,
  disabled,
}) {
  const r = useMemo(() => reviewFor(state, j, observed), [state, j, observed]);
  const [note, write] = useState(r.old?.note || ""),
    [busy, lock] = useState(false);
  async function decide(phase) {
    if (
      phase === "ready" &&
      !window.confirm(
        "本人已核对岗位、申请材料、原件及志愿限制，确认此版本审核通过？只保存本地结论，不会投递。",
      )
    )
      return;
    try {
      lock(true);
      await mutate((s) => recordReview(s, j.id, r, phase, note, observed));
      notify(names[phase]);
    } catch (e) {
      notify(e.message, true);
    } finally {
      lock(false);
    }
  }
  const link = safeUrl(officialLink(j)) || safeUrl(j.job_link);
  const prior = r.old?.files || [];
  return (
    <div className="assistContent">
      <strong>
        {j.company} · {j.role} · {kitChannel(j)}
      </strong>
      <b>
        {names[r.phase]} · 进取型 · {r.emphasis}
      </b>
      <small>
        简历 · {r.cv?.name || "未指定"} · 共 {r.files.length} 份材料
      </small>
      <details>
        <summary>岗位要求与材料匹配</summary>
        <pre>{r.jd || j.notes || "未录入岗位原文"}</pre>
        <div>正文覆盖 · {r.hit.join("、") || "未识别"}</div>
        <div>需核对 · {r.missing.join("、") || "暂无缺失关键词"}</div>
        {j.journey?.ai?.evidence && <pre>{j.journey.ai.evidence}</pre>}
        <small>仅核对本机正文，匹配结果不代表已满足资格。</small>
      </details>
      {r.files.map((f, i) => (
        <details key={f.name}>
          <summary>{f.name}</summary>
          {f.body ? (
            <pre>{f.body}</pre>
          ) : (
            <span>{f.original?.name} · 请打开核对实际文件</span>
          )}
          {prior[i] && !sameData(prior[i], f) && f.body && (
            <Delta a={prior[i].body} b={f.body} />
          )}
        </details>
      ))}
      {r.old && (
        <details>
          <summary>上次交审版本 · {r.old.at.slice(0, 10)}</summary>
          <p>
            {r.old.cv} · {r.old.emphasis} · {r.old.note}
          </p>
          {prior.map((f, i) => (
            <div key={i}>
              {f.name} ·{" "}
              {!r.files[i]
                ? "已移出"
                : sameData(f, r.files[i])
                  ? "一致"
                  : "已变化，请对照"}
            </div>
          ))}
          <button
            type="button"
            onClick={() => exportPack({ ...j, files: prior }, notify)}
          >
            下载上次交审材料
          </button>
        </details>
      )}
      <Compare resumes={state.resumes} current={r.cv} />
      {r.blocked.map((x) => (
        <strong key={x}>{x}</strong>
      ))}
      {r.warnings.map((x) => (
        <div key={x}>{x}</div>
      ))}
      {!!r.others.length && (
        <details>
          <summary>重复申请与同公司志愿 · {r.others.length}</summary>
          {r.others.map((o) => (
            <div key={o.job.id}>
              {o.source} · {o.job.company} · {o.job.role} ·{" "}
              {o.submitted ? "已有投递" : "核实限制"}
            </div>
          ))}
        </details>
      )}
      {openJob && (
        <button type="button" onClick={() => openJob(j, "pack")}>
          {r.phase === "submitted" ? "查看回执与留档" : "打开岗位申请包"}
        </button>
      )}
      {r.phase !== "submitted" && (
        <>
          <textarea
            aria-label="审核意见"
            value={note}
            onChange={(e) => write(e.target.value)}
            maxLength={2000}
            placeholder="审核意见或需要修改的内容"
          />
          <div className="assistRow">
            {r.phase !== "ready" && (
              <button
                type="button"
                disabled={busy || disabled || !!r.blocked.length}
                onClick={() =>
                  decide(r.phase === "review" ? "ready" : "review")
                }
              >
                {r.phase === "review" ? "本人确认审核通过" : "放入待审核"}
              </button>
            )}
            {r.old && (
              <button
                type="button"
                disabled={busy || disabled}
                onClick={() => decide("revise")}
              >
                退回修改
              </button>
            )}
            {r.phase === "ready" && link && (
              <a href={link} target="_blank" rel="noreferrer">
                前往平台核对并自行提交
              </a>
            )}
          </div>
          <small>
            审核只保存在本机。实际提交后从原平台登记投递和回执，再确认留档。
          </small>
        </>
      )}
    </div>
  );
}
export function PackReview(props) {
  const [open, set] = useState(false);
  return (
    <details onToggle={(e) => set(e.currentTarget.open)}>
      <summary>审核本次材料</summary>
      {open && <Review {...props} observed={props.observations} />}
    </details>
  );
}
function Desk(props) {
  const { state, observed } = props;
  const [q, search] = useState(""),
    [selected, pick] = useState(""),
    [filter, choose] = useState("");
  const tickets = new Map(
    (state.applicationReviews || []).map((t) => [t.id, t]),
  );
  const packs = new Set((state.applicationForms || []).map((x) => x.jobId));
  const stages = (j) =>
    jobFacts(j, observed.get(j.r_agent?.platform_id)).submitted
      ? "submitted"
      : tickets.has(j.id)
        ? reviewFor(state, j, observed).phase
        : "draft";
  const list = useMemo(
    () =>
      state.jobs
        .filter(
          (j) =>
            (!j.is_archived || tickets.has(j.id)) &&
            (j.company + " " + j.role + " " + kitChannel(j))
              .toLowerCase()
              .includes(q.toLowerCase()),
        )
        .map((job) => ({ job, phase: stages(job) }))
        .filter((a) => !filter || a.phase === filter)
        .sort((a, b) => rank(b) - rank(a)),
    [state, observed, q, filter],
  );
  function rank({ job, phase }) {
    return phase === "review"
      ? 5
      : phase === "changed" || phase === "blocked"
        ? 4
        : phase === "submitted"
          ? 0
          : tickets.has(job.id)
            ? 3
            : packs.has(job.id)
              ? 2
              : 1;
  }
  const [size, extend] = useState(60);
  const shown = list.slice(0, size);
  const item = shown.find((r) => r.job.id === selected) || shown[0];
  return (
    <>
      <div className="assistRow">
        <input
          placeholder="企业、岗位或渠道"
          aria-label="检索审核岗位"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="审核阶段"
          value={filter}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">全部阶段</option>
          {Object.entries(names).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </div>
      {item ? (
        <>
          <select
            aria-label="审核岗位"
            value={item.job.id}
            onChange={(e) => pick(e.target.value)}
          >
            {shown.map(({ job, phase }) => (
              <option key={job.id} value={job.id}>
                {names[phase]} · {job.company} · {job.role} · {kitChannel(job)}
              </option>
            ))}
          </select>
          {list.length > size && (
            <button type="button" onClick={() => extend(size + 60)}>
              显示更多岗位 · {size}/{list.length}
            </button>
          )}
          <Review key={item.job.id} {...props} job={item.job} />
        </>
      ) : (
        <small>暂无匹配岗位</small>
      )}
    </>
  );
}
export default function ReviewCenter(props) {
  return (
    <Panel label="申请审核中心 · 全平台">
      <Desk {...props} />
    </Panel>
  );
}
