import { useState, useRef, useEffect } from "react";
import { jobId, mergePosting, isLinked } from "./linkedinJobs";
export default function LinkedInCapture({
  jobs,
  mutate,
  country,
  setCountry,
  onImport,
}) {
  const [message, setMessage] = useState("");
  const [active, setActive] = useState(false);
  const stop = useRef(null);
  useEffect(() => () => stop.current?.(), []);
  function start() {
    if (!document.documentElement.dataset.offerflowLinkedin) {
      setMessage(
        "请在 chrome://extensions 重新加载 OfferFlow 插件，允许访问 www.linkedin.com，然后刷新本页。",
      );
      return;
    }
    let added = 0,
      filled = 0,
      skipped = 0,
      missing = 0,
      done = false,
      queue = Promise.resolve();
    const summary = () =>
      "新增 " +
      added +
      " · 补充 " +
      filled +
      " · 跳过 " +
      skipped +
      " · 缺 JD " +
      missing;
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
        setMessage((reason || "本页完成") + " · " + summary());
        if (added) onImport();
      });
    }
    function timeout() {
      clearTimeout(timer);
      timer = setTimeout(() => finish("连接超时，请刷新插件和页面"), 45000);
    }
    function receive({ detail: data }) {
      timeout();
      if (data.done) return finish(data.error);
      if (data.skip) skipped++;
      if (data.progress) setMessage(data.progress + " · " + summary());
      if (data.row)
        queue = queue
          .then(async () => {
            let kind;
            await mutate((s) => {
              const result = mergePosting(s, data.row, country);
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
      new CustomEvent("offerflow-li-start", { detail: known }),
    );
  }
  return (
    <div className="li-panel">
      <div className="li-bar">
        <span>
          <a
            href="https://www.linkedin.com/jobs/search/"
            target="_blank"
            rel="noreferrer"
          >
            LinkedIn 职位搜索 ↗
          </a>
          　读取最近查看的搜索页，自动保存岗位与 JD
        </span>
        <div>
          <select
            aria-label="抓取地区"
            value={country}
            disabled={active}
            onChange={(e) => setCountry(e.target.value)}
          >
            <option value="JP">日本</option>
            <option value="CN">中国</option>
          </select>
          <button
            className="li-main"
            onClick={() => (active ? stop.current?.() : start())}
          >
            {active ? "停止抓取" : "抓取当前搜索页"}
          </button>
        </div>
      </div>
      {message && <div role="status">{message}</div>}
    </div>
  );
}
