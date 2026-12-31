import { useSyncExternalStore } from "react";

function subscribe(sync) {
  window.addEventListener("hashchange", sync);
  return () => window.removeEventListener("hashchange", sync);
}
export function useQueueTarget(jobs) {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  const [, marker, id] = hash.split("/");
  return (
    marker === "queue" && jobs.find((job) => encodeURIComponent(job.id) === id)
  );
}
export function QueueFocus({ target }) {
  if (!target) return null;
  return (
    <div className="sectionLinks">
      <strong>
        来自投递队列 · {target.company} · {target.role}
      </strong>
      <button
        onClick={() => {
          window.location.hash = window.location.hash.split("/")[0];
        }}
      >
        取消定位
      </button>
      <button
        onClick={() => {
          window.location.hash = "#plan/queue/all";
        }}
      >
        返回投递队列
      </button>
    </div>
  );
}
