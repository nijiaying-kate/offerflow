import { useState } from "react";
import { Panel, useCall } from "./Assist";
import { newResume } from "./model";
import { postingOf } from "./jobPacket";
import { languages, metricReview } from "./writing";
import {
  angle,
  diagnose,
  languageOf,
  paragraphsOf,
  replacePart,
} from "./positioning";
import { redact } from "./knowledge";
const goals = [
  "突出个人贡献",
  "突出业务价值",
  "突出研发创新",
  "深化技术细节",
  "日企表达",
  "匹配 JD",
  "精简字数",
];
function Editor({ r, job, create, change }) {
  const [at, pick] = useState(0),
    [goal, set] = useState(goals[0]),
    [limit, cap] = useState(""),
    [proposal, show] = useState(null);
  const body = r.resume_draft;
  const parts = paragraphsOf(body);
  const p = parts[at] || parts[0];
  const locks = (r.lockedParagraphs || []).filter((l) =>
    parts.some((q) => l.start === q.start && l.text === q.text),
  );
  const locked = locks.some((l) => l.start === p?.start);
  const [manual, lang] = useState("");
  const language = manual || r.draftLanguage || languageOf(body);
  const jd = (job && postingOf(job)) || r.job_description;
  const company = job?.company || r.target_company,
    role = job?.role || r.target_role;
  const { call, busy, status } = useCall();
  const input = {
    company,
    role,
    jd: redact(jd.slice(0, 18000)),
    goal,
    language,
    limit,
    angle: angle(job || { role, linkedin_jd: jd }),
    excerpt: redact(p?.text || ""),
  };
  const key = JSON.stringify([input, p, body]);
  const revised = proposal?.key === key ? proposal.text : "";
  const numbers = metricReview(revised, p?.text);
  const invalid =
    limit &&
    (!/^[1-9]\d{0,4}$/.test(limit) ||
      Array.from(revised).length > Number(limit));
  function accept() {
    const offset = revised.length - p.text.length;
    create({
      ...newResume(job),
      name: r.name + " · " + goal + " · " + language,
      job_id: r.job_id,
      target_role: role,
      target_company: company,
      job_description: jd,
      job_link: r.job_link,
      role_category: r.role_category,
      job_description_keywords: r.job_description_keywords,
      resume_tab: r.resume_tab,
      resume_draft: replacePart(body, p, revised),
      draftLanguage: language,
      lockedParagraphs: locks.map((l) =>
        l.start > p.start ? { ...l, start: l.start + offset } : l,
      ),
      matched_material_ids: r.matched_material_ids,
      fact_links: r.fact_links,
      revision_notes:
        "由 " + r.name + " 局部改写 · " + goal + " · 请复核事实与版式",
    });
  }
  return (
    <>
      <div className="assistGrid">
        {diagnose(body, jd, company, r.job_description_keywords).map((s) => (
          <details key={s.title}>
            <summary>
              {s.title} <b>{s.value ?? "—"}</b>
            </summary>
            {s.note}
          </details>
        ))}
      </div>
      <small>
        点击查看规则。按正文非空行统计，短于 8 字的行不计入行比例。缺少依据显示
        —，分数不能预测录用。
      </small>
      {p && (
        <>
          <select
            aria-label="选择改写段落"
            value={parts.indexOf(p)}
            disabled={busy}
            onChange={(e) => pick(Number(e.target.value))}
          >
            {parts.map((q, i) => (
              <option key={q.start} value={i}>
                {i + 1} · {q.text.slice(0, 46)}
              </option>
            ))}
          </select>
          <pre>{p.text}</pre>
          {!r.captured_at && (
            <label>
              <input
                type="checkbox"
                checked={locked}
                onChange={() =>
                  change({
                    lockedParagraphs: locked
                      ? locks.filter((l) => l.start !== p.start)
                      : [...locks, p],
                  })
                }
              />{" "}
              锁定此段，不参与局部改写
            </label>
          )}
          {!locked && (
            <>
              <div className="assistRow">
                <select
                  aria-label="改写重点"
                  disabled={busy}
                  value={goal}
                  onChange={(e) => set(e.target.value)}
                >
                  {goals.map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                </select>
                <select
                  aria-label="改写语言"
                  disabled={busy}
                  value={language}
                  onChange={(e) => lang(e.target.value)}
                >
                  {languages.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
                <input
                  aria-label="改写字数上限"
                  inputMode="numeric"
                  placeholder="最多字数"
                  maxLength={5}
                  disabled={busy}
                  value={limit}
                  onChange={(e) => cap(e.target.value)}
                />
              </div>
              <small>
                仅发送本段、目标公司、岗位和
                JD。采纳后另存为文本草稿，原文件和快照保留。混合语言请逐段核对。
              </small>
              {input.excerpt !== p.text ? (
                <small>本段可能含联系方式，请在可编辑副本中移除后再试。</small>
              ) : (
                <button
                  type="button"
                  disabled={
                    busy ||
                    !!(limit && !/^[1-9]\d{0,4}$/.test(limit)) ||
                    (goal === "精简字数" && !limit)
                  }
                  onClick={() =>
                    call("rewrite", input, (r) =>
                      show({ key, text: r.paragraph.trim() }),
                    )
                  }
                >
                  改写本段 · 1 次调用
                </button>
              )}
              {revised && (
                <>
                  <textarea
                    aria-label="改写预览"
                    value={proposal.text}
                    onChange={(e) => show({ key, text: e.target.value })}
                  />
                  <small>
                    {Array.from(revised).length} 字{" "}
                    {invalid ? " · 超出上限" : ""}
                    {/[\r\n]/.test(revised) ? " · 请合为一段" : ""}
                    {numbers.length ? " · 请核对 " + numbers.join("、") : ""}
                  </small>
                  <button
                    type="button"
                    disabled={
                      busy ||
                      !!invalid ||
                      /[\r\n]/.test(revised) ||
                      !revised.trim() ||
                      revised === p.text
                    }
                    onClick={accept}
                  >
                    采纳并另存新版
                  </button>
                </>
              )}
            </>
          )}
          {status}
        </>
      )}
    </>
  );
}
export default function ParagraphStudio(props) {
  return props.r.resume_draft.trim() ? (
    <Panel label="简历诊断与局部改写">
      <Editor {...props} />
    </Panel>
  ) : null;
}
