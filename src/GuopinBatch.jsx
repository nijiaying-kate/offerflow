import { useMemo, useState } from "react";
import { gpPreview, gpRows, importGP } from "./deskRules.js";
export default function GuopinBatch({
  jobs,
  rules,
  queue,
  setQueue,
  mutate,
  select,
  search,
  notify,
}) {
  const [raw, setRaw] = useState(""),
    [omit, skip] = useState([]),
    [busy, lock] = useState(false),
    [msg, say] = useState("");
  const pasted = !queue.length;
  const rows = useMemo(
    () => (pasted ? gpRows(raw) : queue),
    [raw, pasted, queue],
  );
  const preview = useMemo(() => gpPreview(rows, jobs, undefined, rules), [rows, jobs, rules]);
  const choices = preview.filter((x) => !x.problem),
    picked = new Set(
      choices.filter((x) => !omit.includes(x.i)).map((x) => x.i),
    );
  async function save() {
    lock(true);
    try {
      await mutate((s) => importGP(s, rows, picked));
      const rest = rows.filter(
        (x, i) => !picked.has(i) && preview[i].problem !== "重复" && !preview[i].blocked,
      );
      if (pasted) {
        if (!rest.length) setRaw("");
      } else setQueue(rest);
      skip([]);
      select("全部");
      search("");
      const summary = "已保存到待评估 " + picked.size + " · 重复 " +
        preview.filter(x => x.problem === "重复").length + " · 已排除 " +
        preview.filter(x => x.blocked).length + " · 待核对或未选 " + rest.length;
      say(summary);
      notify(summary);
    } catch (e) {
      say(e.message);
    } finally {
      lock(false);
    }
  }
  if (!pasted && rows.length < 2) return null;
  return (
    <details className="gp-batch" open={!pasted || undefined}>
      <summary>
        {pasted
          ? "批量粘贴国聘岗位"
          : "批量核对 " + rows.length + " 条 · 可一次保存"}
      </summary>
      {pasted && (
        <>
          <p>
            从表格粘贴，每行一个岗位，按 Tab 分列。前三列必填，日期用
            YYYY-MM-DD。同一个限报范围请填相同批次名。
          </p>
          <textarea
            rows={4}
            aria-label="国聘批量岗位"
            placeholder="链接　单位　岗位　地点　截止日期　职位要求　招聘批次　限报数"
            value={raw}
            onChange={(e) => {
              setRaw(e.target.value);
              skip([]);
              say("");
            }}
          />
        </>
      )}
      {preview.length > 0 && (
        <>
          <p>
            共 {preview.length} · 可保存 {choices.length} · 重复{" "}
            {preview.filter((x) => x.problem === "重复").length} · 限报提示{" "}
            {choices.filter((x) => x.job.desk.limit).length}
          </p>
          <div className="gp-previews">
            {preview.map(({ job, problem, i, rating }) => (
              <label key={i}>
                <input
                  type="checkbox"
                  disabled={!!problem || busy}
                  checked={picked.has(i)}
                  onChange={() =>
                    skip((o) =>
                      o.includes(i) ? o.filter((n) => n !== i) : [...o, i],
                    )
                  }
                />
                {i + 1}. {rows[i].company} {rows[i].role} ·{" "}
                {problem || rating.bucket}{" "}
                {job?.desk.limit ? " · 限报 " + job.desk.limit : ""}
              </label>
            ))}
          </div>
          <button
            disabled={busy || !choices.length}
            onClick={() => skip(omit.length ? [] : choices.map((c) => c.i))}
          >
            {omit.length ? "全选可保存" : "取消全选"}
          </button>{" "}
          <button
            className="gp-main"
            disabled={!picked.size || busy}
            onClick={save}
          >
            批量保存到待评估（{picked.size}）
          </button>
        </>
      )}
      <div role="status">{msg}</div>
    </details>
  );
}
