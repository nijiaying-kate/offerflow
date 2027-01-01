import { useState } from "react";
import { tracks, trackFor, skillsIn, angle } from "./positioning";
import { records, retrieve, redact } from "./knowledge";
import { postingOf } from "./jobPacket";
import { languages } from "./writing";
import { Panel, useCall } from "./Assist";

function Profile({ state }) {
  const [id, choose] = useState(""),
    [manual, select] = useState(""),
    [language, lang] = useState("中文");
  const job = state.jobs.find((j) => j.id === id);
  const track =
    tracks.find((t) => t[0] === manual) || trackFor(job) || tracks[0];
  const jd = job ? redact(postingOf(job).slice(0, 6000)) : "";
  const refs = retrieve(
    records(state),
    [job?.role, jd, track[0], track[5]].join(" "),
    4,
  );
  const profile = refs.map((r) => redact(r.title) + "\n" + r.text).join("\n\n");
  const known = skillsIn(profile);
  const gaps = skillsIn(jd).filter((w) => !known.includes(w));
  const input = {
    company: job?.company || "",
    role: job?.role || track[0],
    jd,
    angle: angle({ role: track[0] }),
    language,
    profile,
    format: "个人定位、简历摘要、30 秒自我介绍、申请动机、面试切入点",
    prompt: "分别给出五项。仅写有依据的优势和代表项目。公司未知时写方向动机。",
  };
  const { busy, status, call } = useCall();
  const [output, show] = useState(null);
  return (
    <>
      <div className="assistRow">
        <select
          aria-label="画像参考岗位"
          value={id}
          onChange={(e) => {
            choose(e.target.value);
            select("");
          }}
          disabled={busy}
        >
          <option value="">按求职方向预览</option>
          {state.jobs
            .filter((j) => !j.is_archived)
            .map((j) => (
              <option key={j.id} value={j.id}>
                {j.company} · {j.role}
              </option>
            ))}
        </select>
        <select
          aria-label="画像方向"
          value={manual}
          onChange={(e) => select(e.target.value)}
          disabled={busy}
        >
          <option value="">
            {trackFor(job)?.[0] || "研究方向示例"} · 自动
          </option>
          {tracks.map(([name]) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </div>
      <strong>
        {track[0]} · {track[2]}
      </strong>
      <div>
        {track[3]}。面试准备 · {track[4]}？
      </div>
      <div>
        素材关键词 ·{" "}
        {known.join("、") ||
          [...new Set(refs.flatMap((r) => r.hits))].slice(0, 6).join("、") ||
          "暂无匹配"}
      </div>
      {!!gaps.length && <div>待补证据 · {gaps.join("、")}</div>}
      {refs.map((r) => (
        <details key={r.kind + r.id}>
          <summary>
            {r.kind} · {r.title}
          </summary>
          <pre>{r.text}</pre>
        </details>
      ))}
      {!refs.length ? (
        <small>补充相关项目素材，或在长期记忆中允许引用已核实的事实。</small>
      ) : (
        <>
          <small>
            仅预览。确认后发送上方匹配片段、方向、岗位与
            JD，生成摘要、自我介绍、动机和面试切入点。
          </small>
          <div className="assistRow">
            <select
              aria-label="画像语言"
              value={language}
              disabled={busy}
              onChange={(e) => lang(e.target.value)}
            >
              {languages.slice(1).map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                call("compose", input, (r) =>
                  show({ key: JSON.stringify(input), text: r.document }),
                )
              }
            >
              生成定位稿 · 1 次调用
            </button>
          </div>
          {output?.key === JSON.stringify(input) && <pre>{output.text}</pre>}
        </>
      )}
      {status}
    </>
  );
}
export default function CareerProfile(props) {
  return (
    <Panel label="求职画像 · 方向与代表项目">
      <Profile {...props} />
    </Panel>
  );
}
