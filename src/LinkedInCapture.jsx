import LinkedInPlan from "./LinkedInPlan";
import { conflictsWithFullTime, planForSearch } from "./linkedinProfile";
import { useState, useRef, useEffect } from "react";
import { jobId, mergePosting, isLinked } from "./linkedinJobs";
export default function LinkedInCapture({
  jobs,
  mutate,
  country,
  setCountry,
  onImport,
  plans,
  change,
}) {
  const [message, setMessage] = useState("");
  const [active, setActive] = useState(false);
  const stop = useRef(null);
  useEffect(() => () => stop.current?.(), []);
  const [expanded, expand] = useState(false);
  const [both, setBoth] = useState(false);
  const plan = plans[country];
  const selected = both ? Object.values(plans) : [plan];
  const groups = selected.reduce(
    (n, p) => n + planForSearch(p, false).groups.length,
    0,
  );
  function start(mode) {
    if (
      mode &&
      document.documentElement.dataset.offerflowLinkedin !== "1.6.0"
    ) {
      setMessage("请重新加载 OfferBloom 插件 v1.6.0 并刷新本页。");
      return;
    }
    const requests = mode
      ? selected.map((p) => planForSearch(p, mode === "full"))
      : null;
    let excluded = 0;
    const warnings = new Set();
    if (!document.documentElement.dataset.offerflowLinkedin) {
      setMessage(
        "请在 chrome://extensions 重新加载 OfferBloom 插件，允许访问 www.linkedin.com，然后刷新本页。",
      );
      return;
    }
    let added = 0,
      filled = 0,
      skipped = 0,
      missing = 0,
      done = false,
      queue = Promise.resolve();
    let stage = "";
    const summary = () =>
      "新增 " +
      added +
      " · 补充 " +
      filled +
      " · 跳过 " +
      skipped +
      " · 缺 JD " +
      missing +
      " · 排除 " +
      excluded +
      " " +
      [...warnings].join("；");
    setActive(true);
    setMessage("正在连接 Chrome 插件…");
    let timer;
    function finish(reason) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      window.removeEventListener("offerflow-li-result", receive);
      window.dispatchEvent(new Event("offerflow-li-stop"));
      stop.current = null;
      queue.then(() => {
        setActive(false);
        setMessage(
          (reason || (mode ? "搜索完成" : "本页完成")) + " · " + summary(),
        );
        if (added) onImport(!!mode);
      });
    }
    function timeout() {
      clearTimeout(timer);
      timer = setTimeout(() => finish("连接超时，请刷新插件和页面"), 45000);
    }
    function receive({ detail: data }) {
      timeout();
      if (data.done) return finish(data.error);
      if (data.warning) warnings.add(data.warning);
      if (data.excluded) excluded++;
      if (data.skip) skipped++;
      if (data.progress) stage = data.progress;
      if (stage) setMessage(stage + " · " + summary());
      if (
        data.row &&
        requests &&
        conflictsWithFullTime(
          data.row.role || "",
          requests.find((p) => p.country === data.row.country),
        )
      ) {
        excluded++;
        return;
      }
      if (data.row)
        queue = queue
          .then(async () => {
            let kind;
            await mutate((s) => {
              const result = mergePosting(
                s,
                data.row,
                requests ? data.row.country : country,
              );
              kind =
                result === s
                  ? "skip"
                  : result.jobs.length > s.jobs.length
                    ? "add"
                    : "fill";
              return result;
            });
            if (kind === "skip") skipped++;
            else {
              if (kind === "add") added++;
              else filled++;
              if (!data.row.jd) missing++;
              if (!done && stage) setMessage(stage + " · " + summary());
            }
          })
          .catch((e) => finish("保存失败 " + e.message));
    }
    stop.current = () => finish("已停止");
    window.addEventListener("offerflow-li-result", receive);
    timeout();
    const known = jobs
      .filter(
        (j) =>
          !isLinked(j) ||
          (j.linkedin_jd &&
            j.company !== "待补充" &&
            !j.role.startsWith("LinkedIn #")),
      )
      .map((j) => jobId(j.job_link))
      .filter(Boolean);
    window.dispatchEvent(
      new CustomEvent("offerflow-li-start", {
        detail: requests ? { known, plans: requests } : known,
      }),
    );
  }
  return (
    <div className="li-panel">
      <div className="li-bar">
        <div>
          <button aria-expanded={expanded} onClick={() => expand(!expanded)}>
            搜索条件 {expanded ? "▴" : "▾"}
          </button>
          <select
            aria-label="抓取地区"
            value={country}
            disabled={active}
            onChange={(e) => setCountry(e.target.value)}
          >
            <option value="JP">日本</option>
            <option value="CN">中国</option>
          </select>
          <label>
            <input
              disabled={active}
              type="checkbox"
              checked={both}
              onChange={(e) => setBoth(e.target.checked)}
            />{" "}
            两国
          </label>
          <span>
            　{groups} 组 ·{" "}
            {selected
              .map((p) => p.days + " 天 / " + p.limit + " 条")
              .join("、")}
          </span>
        </div>
        <div>
          {active ? (
            <button className="li-main" onClick={() => stop.current?.()}>
              停止抓取
            </button>
          ) : (
            <>
              <button
                className="li-main"
                disabled={!groups}
                onClick={() => start("new")}
              >
                搜索新岗位
              </button>
              <button disabled={!groups} onClick={() => start("full")}>
                完整搜索
              </button>
              <button disabled={both} onClick={() => start()}>
                抓取当前搜索页
              </button>
            </>
          )}
        </div>
      </div>
      {expanded && (
        <LinkedInPlan plan={plan} change={change} disabled={active} />
      )}
      <div className="li-hint">
        <a
          href="https://www.linkedin.com/jobs/search/"
          target="_blank"
          rel="noreferrer"
        >
          LinkedIn 职位搜索 ↗
        </a>
        　主动搜索进入新发现，当前页抓取进入待投递。搜索时请留在此页。
      </div>
      {message && <div role="status">{message}</div>}
    </div>
  );
}
