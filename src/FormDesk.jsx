import { useState } from "react";
import {
  parseForm,
  countAnswer,
  tooLong,
  checkField,
  suggestions,
  addAnswer,
} from "./formRules";
import { languages, formats } from "./writing";
import { Panel } from "./Assist";
export function LimitControls({ rule, change, disabled }) {
  return (
    <div className="assistRow">
      <input
        aria-label="答案上限"
        inputMode="numeric"
        disabled={disabled}
        placeholder="上限"
        maxLength={7}
        value={rule.limit || ""}
        onChange={(e) => {
          const n = e.target.value;
          if (/^\d*$/.test(n)) change({ limit: Number(n) || undefined });
        }}
      />
      <select
        aria-label="计数方式"
        value={rule.unit}
        disabled={disabled}
        onChange={(e) => change({ unit: e.target.value })}
      >
        {["字", "UTF-8", "UTF-16", "词"].map((x) => (
          <option value={x} key={x}>
            {x}
            {{ "UTF-8": " 字节", "UTF-16": " 码元", 词: "（空格分隔）" }[x]}
          </option>
        ))}
      </select>
      <select
        aria-label="换行计数"
        disabled={disabled}
        value={rule.breaks}
        onChange={(e) => change({ breaks: e.target.value })}
      >
        {["LF", "CRLF", "忽略"].map((x) => (
          <option key={x} value={x}>
            换行 · {x}
          </option>
        ))}
      </select>
    </div>
  );
}
export function AnswerActions({ row, mutate, show }) {
  const bad = !row.body.trim() || tooLong(row.body, row);
  return (
    <div className="assistRow">
      <span>
        {countAnswer(row.body, row)}
        {row.limit ? "/" + row.limit : ""} {row.unit || "字"}{" "}
        {tooLong(row.body, row) ? " · 超出上限" : ""}
      </span>
      <button
        type="button"
        disabled={bad}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(row.body);
            show("已复制");
          } catch {
            show("请手动复制正文");
          }
        }}
      >
        复制正文
      </button>
      <button
        type="button"
        disabled={bad}
        onClick={async () => {
          try {
            await mutate((s) => addAnswer(s, row));
            show("已加入个人资料库 · 申请答案");
          } catch (e) {
            show(e.message);
          }
        }}
      >
        确认收录答案
      </button>
    </div>
  );
}
export function AnswerBank({ state, mutate, notify }) {
  const list = state.answerBank || [];
  if (!list.length) return null;
  return (
    <Panel label={"已确认的申请答案 · " + list.length}>
      {list.map((a) => (
        <details key={a.id}>
          <summary>
            {a.format} · {a.language} · {a.company || a.prompt} ·{" "}
            {a.at.slice(0, 10)}
          </summary>
          {a.prompt}
          <pre>{a.body}</pre>
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm("从复用库移除此答案？原申请稿会保留。"))
                return;
              try {
                await mutate((s) => ({
                  ...s,
                  answerBank: s.answerBank.filter((x) => x.id !== a.id),
                }));
              } catch (e) {
                notify(e.message, true);
              }
            }}
          >
            移出复用库
          </button>
        </details>
      ))}
    </Panel>
  );
}
import { useLocalDraft } from "./useLocalDraft";
import { formFor, exportPack } from "./kitRules";
export function FormDesk(props) {
  const { state, notify } = props;
  const [id, select] = useState("");
  const job = state.jobs.find((j) => j.id === id);
  const orphan = (state.applicationForms || []).find(
    (x) => !x.jobId && x.id === id,
  );
  const init = orphan || formFor(job);
  return (
    <Panel label="网申助手 · 粘贴题目与填表检查">
      <select
        aria-label="关联申请包"
        value={id}
        onChange={(e) => select(e.target.value)}
      >
        <option value="">独立草稿</option>
        {state.jobs
          .filter(
            (j) =>
              !j.is_archived ||
              state.applicationForms?.some((f) => f.jobId === j.id),
          )
          .map((j) => (
            <option key={j.id} value={j.id}>
              {j.company} · {j.role} · {j.source}
            </option>
          ))}
        {state.applicationForms
          ?.filter((f) => !f.jobId && f.id !== "personal")
          .map((f) => (
            <option key={f.id} value={f.id}>
              已解除关联 · {f.company}
            </option>
          ))}
      </select>
      <SavedForm key={init.id} {...props} init={init} />
      {job && (
        <button type="button" onClick={() => props.openJob(job, "pack")}>
          查看完整申请包
        </button>
      )}
      {state.packHistory
        ?.filter((p) => !p.jobId)
        .map((p) => (
          <button
            type="button"
            key={p.id}
            onClick={() => exportPack(p, notify)}
          >
            历史申请包 · {p.company} · {p.at.slice(0, 10)}
          </button>
        ))}
    </Panel>
  );
}
function SavedForm({ init, ...props }) {
  const save = useLocalDraft(props, "applicationForms", init);
  return <FormFields {...props} {...save} />;
}
export function FormFields({
  state,
  mutate,
  notify,
  draft,
  change,
  status,
  flush,
}) {
  const { raw, rows, company, step } = draft;
  const source =
    draft.jobId &&
    !raw &&
    !rows.length &&
    state.applicationForms?.find(
      (x) => x.id === "personal" && (x.rows.length || x.raw.trim()),
    );
  const checks = rows.map((r) => checkField(r, rows));
  return (
    <>
      {status && (
        <small role="status">
          {status}
          {status.startsWith("未保存") && <button onClick={flush}>重试</button>}
        </small>
      )}
      <small>
        每行一题，含必填标记和限制。按平台页面核对计数方式。答案只填入本地草稿，核对公司和措辞后自行提交。
      </small>
      {source && (
        <button
          type="button"
          onClick={() =>
            change({ raw: source.raw, rows: source.rows, step: source.step })
          }
        >
          复制独立草稿到此岗位 · {source.company || "请核对公司和回答"}
        </button>
      )}
      {!rows.length ? (
        <>
          <textarea
            aria-label="网申题目"
            value={raw}
            onChange={(e) => change({ raw: e.target.value })}
            maxLength={16000}
            placeholder="志望動機（必須・400文字以内）"
          />
          <button
            type="button"
            disabled={!raw.trim()}
            onClick={() => change({ rows: parseForm(raw), step: 0 })}
          >
            识别题目
          </button>
        </>
      ) : (
        <>
          <input
            aria-label="填表公司或平台"
            value={company}
            disabled={!!draft.jobId}
            onChange={(e) => change({ company: e.target.value })}
            placeholder="公司或平台（可选）"
          />
          <strong>
            共 {rows.length} 题 · {checks.filter(Boolean).length} 项待核对
          </strong>
          {rows.map((r, i) => {
            const update = (patch) =>
              change({
                rows: rows.map((x) => (x === r ? { ...x, ...patch } : x)),
                step: i,
              });
            const options = suggestions(state, r);
            return (
              <details key={i} open={i === step}>
                <summary>
                  {r.body.trim() && !checks[i] ? "✓ " : ""}
                  {r.prompt} {r.copies > 1 && " · 重复 " + r.copies + " 次"}{" "}
                  {checks[i]}
                </summary>
                <div className="assistContent">
                  <div className="assistRow">
                    <select
                      aria-label="题目语言"
                      value={r.language}
                      onChange={(e) => update({ language: e.target.value })}
                    >
                      {languages.map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                    <select
                      aria-label="题目类型"
                      value={r.format}
                      onChange={(e) => update({ format: e.target.value })}
                    >
                      {formats.map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                    <label>
                      <input
                        type="checkbox"
                        checked={r.required}
                        onChange={(e) => update({ required: e.target.checked })}
                      />{" "}
                      必填
                    </label>
                  </div>
                  <LimitControls rule={r} change={update} />
                  {!!options.length && (
                    <details>
                      <summary>可复用答案 · {options.length}</summary>
                      {options.map((a) => (
                        <div key={a.id}>
                          {a.label}
                          <pre>{a.body}</pre>
                          <button
                            type="button"
                            onClick={() => {
                              if (
                                !r.body ||
                                window.confirm("替换此题的本地草稿？")
                              )
                                update({ body: a.body });
                            }}
                          >
                            填入本题
                          </button>
                        </div>
                      ))}
                    </details>
                  )}
                  <textarea
                    aria-label={"本地答案 " + (i + 1)}
                    value={r.body}
                    onChange={(e) => update({ body: e.target.value })}
                  />
                  <AnswerActions
                    row={{ ...r, company }}
                    mutate={mutate}
                    show={notify}
                  />
                </div>
              </details>
            );
          })}
          <small>草稿在本机自动保存。确认收录后才会进入答案库。</small>
          <button
            type="button"
            onClick={() => {
              if (
                !rows.some((r) => r.body) ||
                window.confirm("返回题目将清空本次未收录的答案，继续吗？")
              )
                change({ rows: [], step: 0 });
            }}
          >
            返回编辑题目
          </button>
        </>
      )}
    </>
  );
}
