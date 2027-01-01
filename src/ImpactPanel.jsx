import { useMemo } from "react";
import { resumeImpact } from "./resumeImpact";

export function Impact({ state, previous, next, observed, preview = false }) {
  const change = useMemo(
    () => resumeImpact(state, previous, next, observed),
    [state, previous, next, observed],
  );
  return (
    <details className="ofAssist impact">
      <summary>
        新版影响 · {change.affected.length} 个岗位待核对 ·{" "}
        {change.frozen.length} 条投递记录保留
      </summary>
      <div className="assistContent">
        <small>
          对比 {previous.name} · 新增 {change.added.length} 行，移除{" "}
          {change.removed.length} 行。按关联版本和旧句原文查找，不自动替换材料。
        </small>
        {!!change.projects.length && (
          <strong>涉及项目 · {change.projects.join("、")}</strong>
        )}
        {change.added.length > 0 && (
          <pre>新版新增{"\n" + change.added.join("\n")}</pre>
        )}
        {change.removed.length > 0 && (
          <pre>原版移除{"\n" + change.removed.join("\n")}</pre>
        )}
        {change.affected.map(({ job: j, reasons, sent }) => (
          <div key={j.id}>
            <b>
              {j.company} · {j.role}
            </b>
            <div>{reasons.join(" · ")}</div>
            {!preview && (
              <a
                href={
                  "#" +
                  (sent ? "interview/" : "journey/") +
                  encodeURIComponent(j.id) +
                  (sent ? "" : "/pack")
                }
              >
                {sent ? "查看面试准备" : "核对申请包"}
              </a>
            )}
          </div>
        ))}
        {change.frozen.map((j) => (
          <small key={j.id}>
            {j.company} · {j.role} · 保留原始投递记录
          </small>
        ))}
        <small>同语种正文比较，未关联的改写和附件需单独确认。</small>
      </div>
    </details>
  );
}
