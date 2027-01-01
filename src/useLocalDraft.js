import { useState, useRef, useEffect } from "react";
import { sameData } from "./model";

// Serialize edits to one record, including the last keystroke when switching views.
export function useLocalDraft({ state, mutate, notify }, key, initial) {
  const current = state[key]?.find((x) => x.id === initial.id);
  const base = useRef(current),
    latest = useRef(current || initial),
    active = useRef(false),
    dirty = useRef(false),
    timer = useRef();
  const [draft, set] = useState(latest.current),
    [status, say] = useState("");
  useEffect(() => {
    if (
      !dirty.current &&
      !active.current &&
      current &&
      !sameData(current, base.current)
    ) {
      base.current = latest.current = current;
      set(current);
    }
  }, [current]);
  async function flush() {
    clearTimeout(timer.current);
    if (active.current || !dirty.current) return;
    active.current = true;
    const row = latest.current;
    let saved = false;
    try {
      const result = await mutate((s) => {
        const list = s[key] || [],
          prior = list.find((x) => x.id === row.id);
        if (!sameData(base.current, prior))
          throw Error("其他窗口已更新，请复制当前内容后重新打开。");
        if (row.jobId && !s.jobs.some((x) => x.id === row.jobId))
          throw Error("关联岗位已移除，请先复制草稿。");
        if (
          key === "projectStories" &&
          !s.materials.some((x) => x.id === row.id)
        )
          throw Error("项目已移除，请先复制内容。");
        return { ...s, [key]: [row, ...list.filter((x) => x.id !== row.id)] };
      });
      base.current = result[key].find((x) => x.id === row.id);
      saved = true;
      if (row === latest.current) {
        dirty.current = false;
        say("已在本机保存");
      }
    } catch (e) {
      say("未保存 · " + e.message);
      notify(e.message, true);
    } finally {
      active.current = false;
      if (saved && dirty.current) flush();
    }
  }
  useEffect(() => {
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);
  function change(patch) {
    latest.current = {
      ...latest.current,
      ...patch,
      updated: new Date().toISOString(),
    };
    dirty.current = true;
    set(latest.current);
    say("保存中…");
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 250);
  }
  return { draft, change, status, flush };
}
