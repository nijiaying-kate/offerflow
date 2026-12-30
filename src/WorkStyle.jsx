import { useState } from "react";
import { ChevronRight, Copy } from "lucide-react";
import {
  situations,
  readWorkStyle,
  saveWorkStyle,
  interviewText,
} from "./workStyle.js";
import "./workStyle.css";

function Situation({ scene, library = [], mutate, notify }) {
  const [draft, edit] = useState(null);
  const [busy, lock] = useState(false);
  const saved = readWorkStyle(library, scene);
  const current = draft || saved;
  const option = scene.options.find(([id]) => id === current.choice);
  const answer = interviewText(scene, current);
  const change = (patch) => edit({ base: library, ...current, ...patch });

  async function save(remove = false) {
    if (remove && !window.confirm("删除这个情境下的自评和经历？")) return;
    lock(true);
    try {
      await mutate((state) =>
        saveWorkStyle(
          state,
          scene,
          remove ? {} : current,
          draft?.base || library,
        ),
      );
      edit(null);
      notify(remove ? "已删除自评" : "自评已保存到本机");
    } catch (error) {
      notify(error.message, true);
    } finally {
      lock(false);
    }
  }

  return (
    <details className="personal-card" open={scene === situations[0]}>
      <summary>
        <ChevronRight size={16} aria-hidden="true" />
        <strong>{scene.question}</strong>
        <span>
          {option?.[2] || "待选择"}
          {draft ? " · 未保存" : option && !answer ? " · 待补案例" : ""}
        </span>
      </summary>
      <fieldset disabled={busy}>
        <legend>选最接近你实际做法的一项</legend>
        <div className="style-choices">
          {scene.options.map(([id, action]) => (
            <label key={id}>
              <input
                type="radio"
                name={scene.id}
                checked={current.choice === id}
                onChange={() => change({ choice: id })}
              />
              {action}
            </label>
          ))}
        </div>
        {option && (
          <>
            <div className="style-evidence">
              <label>
                哪次经历能体现你的{option[2]}？
                <textarea
                  rows={3}
                  maxLength={3000}
                  value={current.example}
                  placeholder="当时遇到了什么问题？你如何处理，结果怎样？"
                  onChange={(event) => change({ example: event.target.value })}
                />
              </label>
              <label>
                {option[3]}
                <textarea
                  rows={3}
                  maxLength={3000}
                  value={current.adjustment}
                  placeholder="选填，写下你的应对方式或下一次会做的调整"
                  onChange={(event) =>
                    change({ adjustment: event.target.value })
                  }
                />
              </label>
            </div>
            {answer && (
              <div className="style-answer">
                <strong>面试表达</strong>
                <p>{answer}</p>
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(answer);
                      notify("已复制面试表达");
                    } catch {
                      notify("请选中上方内容手动复制", true);
                    }
                  }}
                >
                  <Copy size={14} />
                  复制面试表达
                </button>
              </div>
            )}
          </>
        )}
        <div className="personal-actions">
          {saved.choice && <button onClick={() => save(true)}>删除自评</button>}
          {draft && <button onClick={() => edit(null)}>撤销编辑</button>}
          {option && (
            <button
              className="style-save"
              disabled={!draft}
              onClick={() => save()}
            >
              {draft ? "保存自评" : "已保存"}
            </button>
          )}
        </div>
      </fieldset>
    </details>
  );
}

export default function WorkStyle(props) {
  return (
    <section className="work-style" aria-label="性格分析">
      <h2>我的工作方式</h2>
      <p>
        用真实经历核对自己的工作偏好，整理成面试回答。自评仅供个人参考，不用于自动填表或 AI 分析。
      </p>
      {situations.map((scene) => (
        <Situation key={scene.id} scene={scene} {...props} />
      ))}
    </section>
  );
}
