import { useEffect, useState } from "react";
import { readMeter, changeSettings, watchMeter, modes } from "./taskMeter";
import { owner } from "./agents";
import { stageName } from "./conductor";
import "./copilot.css";
export function useMeter() {
  const [meter, set] = useState(readMeter);
  useEffect(() => watchMeter(() => set(readMeter())), []);
  return meter;
}
const labels = {
  identify: "识别链接",
  interview: "面试点评",
  audit: "交叉复核",
  story:"项目故事",
  correspondence:"沟通草稿",
  rewrite: "局部改写",
  debrief: "模拟面试复盘",
  compose: "申请文案",
  intent: "意图理解",
};
export function TaskCenter() {
  const meter = useMeter();
  const [draft, set] = useState(null),
    [error, fail] = useState("");
  async function save(next) {
    try {
      await changeSettings(next);
      fail("");
      if (next.limit !== undefined) set(null);
    } catch {
      fail("请检查浏览器存储，设置未保存。");
    }
  }
  return (
    <details className="ofTasks">
      <summary>
        任务中心 · {modes[meter.mode]} · 今日 {meter.count}
        {meter.limit ? "/" + meter.limit : ""} 次 · 复用 {meter.reused} 步
      </summary>
      <div className="ofBar">
        <label>
          运行策略{" "}
          <select
            value={meter.mode}
            onChange={(e) => save({ mode: e.target.value })}
          >
            {Object.entries(modes).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          每日调用上限{" "}
          <input
            type="number"
            min="0"
            max="999"
            value={draft ?? meter.limit}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <button
          type="button"
          disabled={!draft || !/^\d{1,3}$/.test(draft)}
          onClick={() => save({ limit: Number(draft) })}
        >
          保存上限
        </button>
      </div>
      <p>
        {
          {
            save: "智能安排优先只做匹配，材料按需单独生成。",
            normal: "按岗位进度调度，复用有效结果。",
            deep: "定制简历时增加人岗匹配复核，最多自动修订一轮。",
          }[meter.mode]
        }
        所有模式均采用进取型表达。
      </p>
      <small>
        0
        表示不限。按本机当日发起的请求计数，含失败和停止，跨标签页共享。这里无法读取
        Codex 账户余额和实际计费。
      </small>
      {meter.count > 0 && (
        <p>
          今日调用 ·{" "}
          {Object.entries(meter.totals)
            .map(([name, count]) => name + " " + count)
            .join(" / ")}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="ofHistory">
        {meter.rows.map((row, i) => (
          <div key={row.id || i}>
            <span>
              {new Date(row.at).toLocaleString("zh-CN", {
                month: "numeric",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}{" "}
              · {owner(row.kind).name} /{" "}
              {labels[row.kind] || stageName(row.kind)}
            </span>
            <span>
              {row.status === "运行中" && Date.now() - row.at > 370000
                ? "未收到结果"
                : row.status}{" "}
              {row.reason}{" "}
              {row.elapsed != null && (row.elapsed / 1000).toFixed(1) + "s"}
            </span>
          </div>
        ))}
      </div>
    </details>
  );
}
