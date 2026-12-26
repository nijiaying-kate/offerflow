import { useEffect, useState } from "react";
import { changeState } from "./storage";
import { jobTodos } from "./todoLink";
import { validDate } from "./model";

export function planKey(j) {
  return "job:" + j.id + ":" + j.action;
}
export function flowRows(s) {
  const rows = [
    ...s.tasks.map((t) => ({
      key: "task:" + t.id,
      title: t.title,
      deadline: t.deadline,
      path: "#plan",
      done: t.status === "done",
    })),
    ...jobTodos(s).map((j) => ({
      key: planKey(j),
      title: j.title,
      deadline: j.deadline,
      path: "#plan",
      when: j.when,
    })),
  ];
  return rows.map((r) => {
    const plan = s.bloomPlans?.[r.key];
    return {
      ...r,
      d: plan?.d || r.when?.slice(0, 10) || "",
      time: plan?.time ?? r.when?.slice(11, 16) ?? "",
      done: r.done ?? plan?.done ?? false,
      doneAt: plan?.doneAt || 0,
      scheduledAt: plan?.scheduledAt || 0,
    };
  });
}
export function setDone(state, key, done, at = Date.now()) {
  const prior = state.bloomPlans?.[key];
  const plan = { ...prior, done, doneAt: at };
  const tasks = state.tasks.map((t) =>
    "task:" + t.id === key
      ? {
          ...t,
          status: done ? "done" : "todo",
          completed: done ? new Date(at).toISOString() : null,
          updated_at: new Date().toISOString(),
        }
      : t,
  );
  return { ...state, tasks, bloomPlans: { ...state.bloomPlans, [key]: plan } };
}
export function receive(s, rows) {
  const permitted = new Set(flowRows(s).map((x) => x.key));
  let result = s;
  const validTime = (n) =>
    Number.isSafeInteger(n) && n > 0 && n <= Date.now() + 60000;
  for (const r of rows) {
    if (!r || !permitted.has(r.key)) continue;
    const plan = result.bloomPlans?.[r.key];
    if (
      validTime(r.scheduledAt) &&
      r.scheduledAt > (plan?.scheduledAt || 0) &&
      typeof r.d === "string" &&
      validDate(r.d) &&
      typeof r.time === "string" &&
      /^(?:|(?:[01]\d|2[0-3]):[0-5]\d)$/.test(r.time)
    ) {
      result = {
        ...result,
        bloomPlans: {
          ...result.bloomPlans,
          [r.key]: {
            ...plan,
            d: r.d,
            time: r.time,
            scheduledAt: r.scheduledAt,
          },
        },
      };
    }
    if (
      validTime(r.doneAt) &&
      r.doneAt > (plan?.doneAt || 0) &&
      typeof r.done === "boolean"
    )
      result = setDone(result, r.key, r.done, r.doneAt);
  }
  return result;
}

const outgoing = "offerflow.actions.v1";
const incoming = "bloom.schedule.v1";
const enabled = "offerflow.bloom.enabled.v1";
export function useBloom(state) {
  const [available, setAvailable] = useState(false);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState(false);
  const local = location.hostname === "127.0.0.1";
  const active = () => localStorage.getItem(enabled) === "1";

  useEffect(() => {
    if (!local) return;
    let closed = false;
    const check = async () => {
      let found = false;
      try {
        const res = await fetch("/__bloom_status", { cache: "no-store" });
        found =
          res.ok &&
          res.headers.get("content-type")?.includes("application/json") &&
          (await res.json()).available === true;
      } catch {}
      if (!closed) {
        setAvailable(!!found);
        try {
          setConnected(active());
        } catch {
          setError(true);
        }
      }
    };
    const onStorage = (e) => {
      if (!e.key || e.key === enabled) check();
    };
    check();
    window.addEventListener("focus", check);
    window.addEventListener("storage", onStorage);
    return () => {
      closed = true;
      window.removeEventListener("focus", check);
      window.removeEventListener("storage", onStorage);
    };
  }, [local]);

  function toggle() {
    try {
      localStorage.removeItem(enabled);
      localStorage.removeItem(incoming);
      localStorage.removeItem(outgoing);
      if (!connected && available) localStorage.setItem(enabled, "1");
      setConnected(active());
      setError(false);
    } catch {
      setError(true);
    }
  }

  useEffect(() => {
    if (!state || !connected || !available) return;
    let stopped = false;
    async function sync() {
      try {
        if (stopped || !active()) return;
        const rows = JSON.parse(localStorage.getItem(incoming) || "[]");
        if (!Array.isArray(rows)) throw Error();
        if (receive(state, rows) !== state) {
          await changeState((s) => (active() ? receive(s, rows) : s));
          return;
        }
        const data = JSON.stringify(flowRows(state));
        if (localStorage.getItem(outgoing) !== data)
          localStorage.setItem(outgoing, data);
        if (!stopped) setError(false);
      } catch {
        if (!stopped) setError(true);
      }
    }
    function onChange(e) {
      if (e.key === incoming) sync();
    }
    window.addEventListener("storage", onChange);
    sync();
    return () => {
      stopped = true;
      window.removeEventListener("storage", onChange);
    };
  }, [state, connected, available]);
  return { available, connected, toggle, error };
}
