import { agents, owner } from "./agents";
import { localTime } from "./lifecycle";

export const modes = { save: "节省", normal: "均衡", deep: "深度" };
const key = "offerflow.taskMeter";
const event = "offerflow-task-update";
export const dayKey = () => localTime(Date.now()).slice(0, 10);
const valid = new Set(
  Object.values(agents).flatMap((agent) => Object.keys(agent.tasks)),
);
export function readMeter(strict = false) {
  let old = {};
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (raw) old = JSON.parse(raw) || {};
  } catch {
    if (strict) throw Error("任务记录不可用，已暂停。请先检查浏览器存储。");
  }
  const day = dayKey();
  return {
    mode:
      typeof old.mode === "string" && Object.hasOwn(modes, old.mode)
        ? old.mode
        : "normal",
    limit: Number.isInteger(old.limit) ? old.limit : 0,
    totals:
      old.day === day && old.totals && typeof old.totals === "object"
        ? old.totals
        : {},
    day,
    count: old.day === day && Number.isInteger(old.count) ? old.count : 0,
    reused: old.day === day && Number.isInteger(old.reused) ? old.reused : 0,
    rows: Array.isArray(old.rows)
      ? old.rows.filter(
          (r) =>
            valid.has(r?.kind) &&
            typeof r.status === "string" &&
            typeof r.at === "number" &&
            (!r.reason || typeof r.reason === "string") &&
            (!r.elapsed || typeof r.elapsed === "number"),
        )
      : [],
  };
}
function update(fn) {
  if (!globalThis.localStorage) return;
  const transaction = () => {
    const state = readMeter(true);
    if (fn(state) === false) return;
    localStorage.setItem(key, JSON.stringify(state));
    window.dispatchEvent(new Event(event));
  };
  return globalThis.navigator?.locks
    ? navigator.locks.request(key, transaction)
    : transaction();
}
export function watchMeter(fn) {
  window.addEventListener(event, fn);
  window.addEventListener("storage", fn);
  const timer = setInterval(fn, 60000);
  return () => {
    window.removeEventListener(event, fn);
    window.removeEventListener("storage", fn);
    clearInterval(timer);
  };
}
export function changeSettings(next) {
  return update((state) => {
    if (Object.hasOwn(modes, next.mode)) state.mode = next.mode;
    if (Number.isInteger(next.limit) && next.limit >= 0 && next.limit <= 999)
      state.limit = next.limit;
  });
}
export function recordReuse(kind) {
  return update((s) => {
    s.reused++;
    s.rows = [{ kind, status: "复用", at: Date.now() }, ...s.rows].slice(0, 60);
  });
}
export async function metered(kind, signal, run) {
  owner(kind);
  signal?.throwIfAborted();
  if (!globalThis.localStorage) return run();
  const id = crypto.randomUUID(),
    at = Date.now();
  await update((s) => {
    signal?.throwIfAborted();
    if (s.limit && s.count >= s.limit)
      throw Error("已达到今日调用上限，请调整任务中心的上限或明天继续。");
    s.count++;
    const name = owner(kind).name;
    s.totals[name] = (Number(s.totals[name]) || 0) + 1;
    s.rows = [{ id, kind, at, status: "运行中" }, ...s.rows].slice(0, 60);
  });
  let status = "完成",
    reason;
  try {
    return await run();
  } catch (e) {
    status = e.name === "AbortError" ? "已停止" : "失败";
    reason =
      status === "失败"
        ? e.message.includes("另一个")
          ? "任务占用"
          : e.message.includes("来源")
            ? "来源不足"
            : e.message.includes("完整")
              ? "结果不全"
              : "调用或校验失败"
        : undefined;
    throw e;
  } finally {
    try {
      await update((s) => {
        const row = s.rows.find((r) => r.id === id);
        if (!row) return false;
        Object.assign(row, { status, reason, elapsed: Date.now() - at });
      });
    } catch {
      /* A usage log failure must never discard a completed response. */
    }
  }
}
