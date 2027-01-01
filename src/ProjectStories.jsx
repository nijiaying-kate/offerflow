import { useState } from "react";
import { Panel, useCall } from "./Assist";
import { tracks, angle } from "./positioning";
import { redact } from "./knowledge";
import { languages, metricReview } from "./writing";
import { useLocalDraft } from "./useLocalDraft";
const questions = [
  "你独立负责了哪些工作？",
  "最困难的技术问题和约束是什么？",
  "为什么选这个方法，做过哪些对照？",
  "相较基线改善了什么，如何验证？",
  "可以解决什么业务问题？注明已落地或设想。",
];
const formats = [
  "简历精简版",
  "简历强化版",
  "200 字 ES",
  "400 字 ES",
  "600 字 ES",
  "STAR 面试故事",
  "30 秒口述",
  "1 分钟口述",
  "3 分钟口述",
  "技术深挖问答",
];
function Story({ item, ...props }) {
  const { draft, change, status, flush } = useLocalDraft(
    props,
    "projectStories",
    {
      id: item.id,
      title: item.title,
      answers: questions.map(() => ""),
      versions: [],
    },
  );
  const [role, choose] = useState(tracks[0][0]),
    [format, type] = useState(formats[1]),
    [language, lang] = useState("中文"),
    [text, set] = useState("");
  const api = useCall();
  const limit = format.includes("ES") ? format.split(" ")[0] : "";
  const profile = redact(
    [
      item.title,
      item.body,
      item.quantified_results,
      item.interview_phrasing,
      ...draft.answers.map((s, i) => (s ? questions[i] + " " + s : "")),
    ]
      .filter(Boolean)
      .join("\n"),
  ).slice(0, 16000);
  const input = {
    role,
    angle: angle({ role }),
    profile,
    language,
    format,
    limit,
  };
  const count = Array.from(text).length;
  const metrics = metricReview(text, profile);
  const disabled = api.busy || !!text;
  return (
    <>
      <details>
        <summary>
          挖掘个人贡献 · {draft.answers.filter((x) => x.trim()).length}/5
        </summary>
        <div className="assistContent">
          {questions.map((q, i) => (
            <label key={q}>
              {q}
              <textarea
                aria-label={q}
                disabled={disabled}
                value={draft.answers[i]}
                maxLength={2000}
                onChange={(e) =>
                  change({
                    answers: draft.answers.map((v, n) =>
                      n === i ? e.target.value : v,
                    ),
                    confirmed: false,
                    title: item.title,
                  })
                }
              />
            </label>
          ))}
          <label>
            <input
              type="checkbox"
              disabled={!draft.answers.slice(0, 4).some((x) => x.trim())}
              checked={!!draft.confirmed}
              onChange={(e) => change({ confirmed: e.target.checked })}
            />{" "}
            已核实前四项，允许用于后续求职材料检索
          </label>
        </div>
      </details>
      <div className="assistRow">
        {[
          ["故事方向", role, choose, tracks.map((t) => t[0])],
          ["故事格式", format, type, formats],
          ["故事语言", language, lang, languages.slice(1)],
        ].map(([name, value, update, options]) => (
          <select
            key={name}
            disabled={disabled}
            aria-label={name}
            value={value}
            onChange={(e) => update(e.target.value)}
          >
            {options.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        ))}
      </div>
      <small>
        进取型 · {tracks.find((t) => t[0] === role)[3]}
        。中日英独立选材，保留原素材。
      </small>
      <details>
        <summary>核对本次发送的项目与回答</summary>
        <pre>{profile}</pre>
      </details>
      <button
        type="button"
        disabled={disabled}
        onClick={() => api.call("story", input, (r) => set(r.document))}
      >
        生成项目故事 · 1 次调用
      </button>
      {api.status}
      {text && (
        <>
          <textarea
            aria-label="项目故事修订"
            value={text}
            onChange={(e) => set(e.target.value)}
          />
          <small>
            {count}
            {limit ? "/" + limit : ""} 字{" "}
            {metrics.length ? " · 请核对 " + metrics.join("、") : ""}
          </small>
          <div className="assistRow">
            <button
              type="button"
              disabled={!text.trim() || (!!limit && count > Number(limit))}
              onClick={() => {
                change({
                  title: item.title,
                  versions: [
                    {
                      at: new Date().toISOString(),
                      role,
                      format,
                      language,
                      body: text,
                    },
                    ...draft.versions,
                  ],
                });
                set("");
              }}
            >
              确认保存故事版本
            </button>
            <button type="button" onClick={() => set("")}>
              放弃本次生成
            </button>
          </div>
        </>
      )}
      <small role="status">
        {status}
        {status.startsWith("未保存") && <button onClick={flush}>重试</button>}
      </small>
      {draft.versions.map((v) => (
        <details key={v.at}>
          <summary>
            {v.role} · {v.language} · {v.format} · {v.at.slice(0, 10)}
          </summary>
          <pre>{v.body}</pre>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(v.body);
                props.notify("已复制");
              } catch {
                props.notify("请手动复制");
              }
            }}
          >
            复制故事
          </button>
        </details>
      ))}
    </>
  );
}
export default function ProjectStories(props) {
  const { state } = props;
  const [id, pick] = useState("");
  const item = state.materials.find((m) => m.id === id) || state.materials[0];
  return (
    <Panel label="项目故事库 · 个人贡献与多语版本">
      {item ? (
        <>
          <select
            aria-label="故事素材"
            value={item.id}
            onChange={(e) => pick(e.target.value)}
          >
            {state.materials.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
          <Story key={item.id} item={item} {...props} />
        </>
      ) : (
        <small>请先新增一段项目素材。</small>
      )}
      {state.projectStories
        ?.filter((x) => !state.materials.some((m) => m.id === x.id))
        .map((x) => (
          <details key={x.id}>
            <summary>原素材已移除 · {x.title}</summary>
            <pre>{x.answers.join("\n")}</pre>
            {x.versions.map((v) => (
              <pre key={v.at}>{v.body}</pre>
            ))}
          </details>
        ))}
    </Panel>
  );
}
