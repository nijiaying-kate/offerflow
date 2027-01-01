import { useState } from "react";
import { candidate, needsReceipt } from "./lifecycle";
import { directCountry } from "./directChannels";

export function PlatformActions({
  job,
  mutate,
  notify,
  openJob,
  bucket,
  disabled,
}) {
  const [busy, setBusy] = useState(false);
  const japan = directCountry(job) === "JP";
  const deferred = bucket
    ? bucket === "暂缓"
    : (job.desk?.later ??
      ((japan && /^【暂缓】/.test(job.notes)) ||
        ["暂缓", "备选"].includes(job.guopin?.decision?.label)));
  const canDefer = candidate(job) && !needsReceipt(job) && bucket !== "不考虑";
  async function save(favorite) {
    setBusy(true);
    try {
      await mutate((s) => {
        const current = s.jobs.find((j) => j.id === job.id);
        if (
          !current ||
          current.updated_at !== job.updated_at ||
          current.is_archived ||
          (!favorite && (!candidate(current) || needsReceipt(current)))
        )
          throw Error("岗位已更新，请重新核对");
        const patch = favorite
          ? { local_favorite: !job.local_favorite }
          : { desk: { ...current.desk, later: !deferred } };
        const updated = {
          ...current,
          ...patch,
          updated_at: new Date().toISOString(),
        };
        return { ...s, jobs: s.jobs.map((j) => (j === current ? updated : j)) };
      });
      notify(
        favorite
          ? job.local_favorite
            ? "已取消本地收藏"
            : "已在本地收藏"
          : deferred
            ? "已恢复，按当前条件重新归类"
            : "已移至暂缓，截止提醒仍保留",
      );
    } catch (e) {
      notify(e.message, true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="platformActions">
      <button type="button" onClick={() => openJob(job)}>
        岗位详情
      </button>
      {!bucket && !japan && !job.is_archived && job.source !== "R-Agent" && (
        <button
          type="button"
          aria-pressed={!!job.local_favorite}
          disabled={busy || disabled}
          onClick={() => save(true)}
        >
          {job.local_favorite ? "★ 已收藏" : "☆ 本地收藏"}
        </button>
      )}
      {canDefer && (
        <button
          type="button"
          disabled={busy || disabled}
          aria-pressed={!!deferred}
          onClick={() => save(false)}
        >
          {deferred ? "恢复处理" : "暂缓处理"}
        </button>
      )}
    </div>
  );
}
