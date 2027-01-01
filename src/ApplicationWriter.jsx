import { LimitControls, AnswerActions } from "./FormDesk";
import { parseQuestion, suggestions, tooLong, countAnswer } from "./formRules";
import { angle, languageOf } from "./positioning";
import { contextFor } from "./knowledge";
import { updateAI } from "./pipeline";
import { useState } from "react";
import { formats, metricReview } from "./writing";
import { dispatchAgent } from "./agentWork";
import { sameData } from "./model";

export function ApplicationWriter({
  job,
  data,
  language,
  state,
  mutate,
  run,
  busy,
  base,
}) {
  const [format, select] = useState(formats[0]),
    [prompt, write] = useState(""),
    [msg, show] = useState("");
  const [settings, configure] = useState({});
  const rule = { ...parseQuestion(prompt), ...settings };
  const { unit, breaks, limit } = rule;
  const target =
    language && language !== "跟随岗位"
      ? language
      : rule.language === "跟随岗位"
        ? languageOf(job.journey.jd)
        : rule.language;
  const docs = job.journey.ai?.documents || [];
  const voice = state.memory?.voice;
  const [copy, edit] = useState(null);
  const options = suggestions(state, { ...rule, format, language: target });
  async function saveCopy() {
    try {
      await updateAI(
        mutate,
        job,
        { documents: [{ ...copy, at: new Date().toISOString() }, ...docs] },
        "申请材料 · 保存修订版",
        undefined,
        (_, j) => {
          if (!sameData(j.journey.ai?.documents || [], docs))
            throw Error("申请材料有更新，请重新核对。");
        },
      );
      edit(null);
      show("已保存为独立版本");
    } catch (e) {
      show(e.message);
    }
  }
  async function create(signal) {
    show("正在起草…");
    try {
      const { document } = await dispatchAgent(
        "compose",
        {
          company: job.company,
          role: job.role,
          jd: job.journey.jd.slice(0, 18000),
          profile: data.profile,
          language: target,
          angle: angle(job),
          format,
          prompt: limit
            ? prompt + "\n最终上限 " + limit + " " + unit + "，换行 " + breaks
            : prompt,
          voice,
        },
        signal,
      );
      const entry = {
        format,
        language: target,
        prompt,
        unit,
        breaks,
        limit,
        at: new Date().toISOString(),
        body: document,
      };
      await updateAI(
        mutate,
        job,
        { documents: [entry, ...docs] },
        "投递管理 Agent · " + format,
        undefined,
        (s, j) => {
          signal.throwIfAborted();
          if (
            !sameData(j.journey.ai?.documents || [], docs) ||
            s.memory?.voice !== voice ||
            contextFor(s, base, j).profile !== data.profile
          )
            throw Error("资料已更新，请重新核对。");
        },
      );
      show(
        tooLong(document, entry)
          ? "草稿超出上限，请修订副本后使用"
          : "已保存为独立版本",
      );
    } catch (e) {
      show(signal.aborted ? "已停止" : e.message);
      throw e;
    }
  }
  return (
    <details className="ofWriter">
      <summary>
        申请材料 · 进取型写作{docs.length ? " · " + docs.length + " 版" : ""}
      </summary>
      <div className="ofBar">
        <select
          aria-label="申请材料类型"
          value={format}
          onChange={(e) => select(e.target.value)}
          disabled={busy}
        >
          {formats.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <span>{target} · 独立保存</span>
      </div>
      <textarea
        aria-label="申请材料要求"
        placeholder="粘贴 ES 题目、字数或申请要求"
        maxLength={4000}
        value={prompt}
        onChange={(e) => {
          const text = e.target.value;
          write(text);
          configure({});
          const type = parseQuestion(text).format;
          if (type !== "平台申请问答") select(type);
        }}
        disabled={busy}
      />
      <LimitControls
        rule={rule}
        disabled={busy}
        change={(patch) => configure({ ...settings, ...patch })}
      />
      {!!options.length && !copy && (
        <details>
          <summary>参考已确认答案 · {options.length}</summary>
          {options.map((a) => (
            <div key={a.id}>
              {a.label}
              <pre>{a.body}</pre>
              <button
                type="button"
                onClick={() =>
                  edit({
                    body: a.body,
                    format,
                    language: target,
                    unit,
                    limit,
                    breaks,
                    prompt,
                  })
                }
              >
                用此答案起草本地副本
              </button>
            </div>
          ))}
        </details>
      )}
      {copy && (
        <div className="assistContent">
          <strong>
            本地修订 · {copy.format} · {copy.language}
          </strong>
          <small>{copy.prompt} · 请核对公司、语言和个人贡献</small>
          <textarea
            aria-label="申请稿本地修订"
            value={copy.body}
            onChange={(e) => edit({ ...copy, body: e.target.value })}
          />
          <div className="assistRow">
            <span>
              {countAnswer(copy.body, copy)}
              {copy.limit ? "/" + copy.limit : ""} {copy.unit || "字"}{" "}
              {tooLong(copy.body, copy) ? " · 超出上限" : ""}
            </span>
            <button
              type="button"
              disabled={busy || !copy.body.trim() || tooLong(copy.body, copy)}
              onClick={saveCopy}
            >
              保存独立版本
            </button>
            <button type="button" onClick={() => edit(null)}>
              取消修订
            </button>
          </div>
        </div>
      )}
      <p>
        仅在确认后发送公司、岗位、JD、题目、以下求职证据和已确认措辞。不会提交或改写原件。
      </p>
      <details>
        <summary>查看发送的个人资料</summary>
        <pre>
          {data.profile || "请先补充素材或选择基础简历"}
          {voice && "\n表达偏好 · " + voice}
        </pre>
      </details>
      <button
        type="button"
        disabled={busy || !data.profile}
        onClick={() => run(create, "正在生成申请材料")}
      >
        确认生成 · 1 次调用
      </button>
      <p role="status">{msg}</p>
      {docs.map((d, i) => (
        <details key={d.at} open={i === 0}>
          <summary>
            {d.format} · {d.language} · {new Date(d.at).toLocaleString()}
          </summary>
          {d.prompt && <p>{d.prompt}</p>}
          <pre>{d.body}</pre>
          {!!metricReview(d.body, data.profile).length && (
            <p>
              请核实这些数字 · {metricReview(d.body, data.profile).join("、")}
            </p>
          )}
          {!copy && (
            <button type="button" onClick={() => edit(d)}>
              修订副本
            </button>
          )}
          <AnswerActions
            row={{ ...d, company: job.company }}
            mutate={mutate}
            show={show}
          />
        </details>
      ))}
    </details>
  );
}
