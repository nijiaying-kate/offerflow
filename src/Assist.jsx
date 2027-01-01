import { useRef, useEffect, useState } from "react";
import { dispatchAgent } from "./agentWork";
import "./assist.css";

export function Panel({ label, children }) {
  const [seen, set] = useState(false);
  return (
    <details
      className="ofAssist"
      onToggle={(e) => {
        if (e.currentTarget.open) set(true);
      }}
    >
      <summary>{label}</summary>
      {seen && <div className="assistContent">{children}</div>}
    </details>
  );
}
export function useCall() {
  const active = useRef(null);
  const [busy, set] = useState(false),
    [message, say] = useState("");
  useEffect(() => () => active.current?.abort(), []);
  async function call(kind, input, receive) {
    if (active.current) return;
    const request = new AbortController();
    active.current = request;
    set(true);
    say("正在处理…");
    try {
      const result = await dispatchAgent(kind, input, request.signal);
      request.signal.throwIfAborted();
      say("");
      await receive(result);
    } catch (e) {
      say(request.signal.aborted ? "已停止" : e.message);
    } finally {
      active.current = null;
      set(false);
    }
  }
  return {
    call,
    busy,
    say,
    status: (
      <div role="status">
        {message}{" "}
        {busy && (
          <button type="button" onClick={() => active.current?.abort()}>
            停止
          </button>
        )}
      </div>
    ),
  };
}
