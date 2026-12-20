import { useShortlist } from "./Shortlist";
import { canFavorite, ready, inJobView, jobViews } from "./mypage";
import { useState, useEffect, useRef, useMemo } from "react";
import { analyze, importRagent, weights } from "./ragent";
import { upsert } from "./model";
import "./ragent.css";

export default function RAgent({ state, mutate, notify }) {
  const list = useShortlist();
  const [interest, setInterest] = useState({});
  useEffect(() => {
    function receive({ detail }) {
      if (detail.summary) {
        setMessage(detail.summary);
        return;
      }
      if (detail.pending) setMessage("正在核对官网收藏…");
      if (detail.saved) setMessage("官网已确认收藏");
      setInterest((prev) => ({ ...prev, [detail.id]: detail }));
      if (detail.saved) localStorage.setItem("ragent-star-" + detail.id, "1");
      if (detail.error) setMessage(detail.error);
    }
    window.addEventListener("offerflow-interest", receive);
    return () => window.removeEventListener("offerflow-interest", receive);
  }, []);
  const [profile] = useState(() => {
    try {
      return {
        ...import.meta.env.EXPERIENCE_DEFAULTS,
        ...JSON.parse(localStorage.getItem("offerflow-ragent-profile") || "{}"),
      };
    } catch {
      return {};
    }
  });
  const lastKey = "offerflow-filtered-last-search";
  const [last, setLast] = useState(() => localStorage.getItem(lastKey));
  const dateKey = () =>
    new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
  const [pageIds, setPageIds] = useState(
    () =>
      new Set(
        JSON.parse(localStorage.getItem("ragent-new-" + dateKey()) || "[]"),
      ),
  );

  const [fullIds, setFullIds] = useState(() => {
    const ids = localStorage.getItem("ragent-full-ids");
    return ids ? new Set(JSON.parse(ids)) : null;
  });
  const [filter, setFilter] = useState("today");
  const [selected, setSelected] = useState([]);

  const [confirm, setConfirm] = useState(false);
  const previousSelection = useRef([]);
  function preview(ids) {
    previousSelection.current = selected;
    setSelected(ids);
    setConfirm(true);
  }
  const [message, setMessage] = useState("");
  const [expandLow, setExpandLow] = useState(false);
  const [declined, setDeclined] = useState(null);
  const [preferences, setPreferences] = useState(() =>
    JSON.parse(localStorage.getItem("ragent-preferences") || "{}"),
  );
  const verified = useMemo(
    () =>
      new Set(
        list?.rows.filter((r) => r.observed === "requested").map((r) => r.id),
      ),
    [list],
  );
  const jobs = useMemo(
    () =>
      state.jobs
        .filter((j) => j.source === "R-Agent")
        .map((j) => {
          const analysis = analyze(j, profile, weights);
          return {
            ...j,
            analysis,
            r_agent: j.r_agent
              ? {
                  ...j.r_agent,
                  analysis,
                  observed: verified.has(j.r_agent.platform_id)
                    ? "requested"
                    : j.r_agent.observed,
                }
              : undefined,
          };
        }),
    [state.jobs, profile, verified],
  );

  function remember(reason) {
    const key = declined.company + "|" + declined.role;
    const next = { ...preferences, [key]: reason };
    setPreferences(next);
    localStorage.setItem("ragent-preferences", JSON.stringify(next));
    setDeclined(null);
  }
  function downrank(j) {
    return Object.entries(preferences).some(([key, reason]) => {
      const [company, title] = key.split("|");
      if (reason === "公司") return company === j.company;
      if (reason === "方向")
        return [
          "営業",
          "管理職",
          "マネージャー",
          "インフラ",
          "コンサル",
          "品質",
          "生産",
          "データ基盤",
        ].some((t) => title.includes(t) && j.role.includes(t));
      return false;
    })
      ? 1
      : 0;
  }
  const [legacy, setLegacy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const applying = useRef(false);
  const importing = useRef(false);
  const snapshotKey = "ragent-snapshot-time";
  function poll(refresh = false) {
    if (applying.current || importing.current) return;
    window.dispatchEvent(
      new CustomEvent("offerflow-poll", {
        detail: {
          type: refresh || "status",
          time: Number(localStorage.getItem(snapshotKey)),
        },
      }),
    );
  }
  function sync(type) {
    setSelected([]);
    setMessage("已请求刷新，若无响应请重新加载扩展");
    poll(type);
  }
  useEffect(() => {
    let day = dateKey();
    async function receive({ detail }) {
      if (importing.current || applying.current) return;
      if (!detail.progress && !detail.error) {
        setLegacy(!detail.manualOnly);
        if (!detail.manualOnly) {
          setSyncing(false);
          return;
        }
      }
      setSyncing(!!detail.progress);
      if (detail.error || detail.progress) {
        setMessage(detail.error || detail.progress);
        return;
      }
      const data = detail.snapshot;
      if (
        !data ||
        data.date !== dateKey() ||
        data.time <= Number(localStorage.getItem(snapshotKey))
      )
        return;
      importing.current = true;
      try {
        const { rows, groups, errors, time } = data;
        if (groups) {
          await mutate((s) => importRagent(s, rows, profile, weights).state);
          const ids = rows
            .filter(
              (r) => r.isNew && (!data.started || data.started === data.date),
            )
            .map((r) => r.platform_id);
          localStorage.setItem("ragent-new-" + data.date, JSON.stringify(ids));
          setPageIds(new Set(ids));
          const scope = new Set(rows.map((r) => r.platform_id));
          if (data.full || localStorage.getItem("ragent-full-ids")) {
            if (!data.full)
              for (const id of JSON.parse(
                localStorage.getItem("ragent-full-ids") || "[]",
              ))
                scope.add(id);
            localStorage.setItem("ragent-full-ids", JSON.stringify([...scope]));
            setFullIds(scope);
          }
          setExpandLow(!!data.full);
          setFilter(data.full ? "screened" : "today");
          setSelected([]);
          setConfirm(false);
          const stamp =
            data.date +
            " " +
            new Date(time).toLocaleTimeString("ja-JP", {
              timeZone: "Asia/Tokyo",
            });
          localStorage.setItem(lastKey, stamp);
          setLast(stamp);
        }
        const summary =
          (data.full ? "全量搜索 " : "新着搜索 ") +
          groups +
          "/" +
          (data.total || 15) +
          " 组，薪资排除 " +
          (data.salaryExcluded || 0) +
          " 条，去重筛选后 " +
          rows.length +
          " 条，停止招聘 " +
          rows.filter((r) => r.observed === "closed").length +
          " 条" +
          (errors.length
            ? "，" + errors.length + " 项未完成，请手动重试。" + errors[0]
            : "");
        setMessage(summary);
        localStorage.setItem("ragent-summary-" + data.date, summary);
        localStorage.setItem(snapshotKey, String(time));
      } catch (e) {
        setMessage(e.message);
      } finally {
        importing.current = false;
      }
    }
    window.addEventListener("offerflow-result", receive);
    setMessage(localStorage.getItem("ragent-summary-" + day) || "");
    function tick() {
      if (day !== dateKey()) {
        day = dateKey();
        setPageIds(new Set());
        setExpandLow(false);
        setFilter("today");
        setSelected([]);
        setConfirm(false);
        setMessage("");
      }
      poll();
    }
    tick();
    const interval = setInterval(tick, 5000);
    return () => {
      clearInterval(interval);
      window.removeEventListener("offerflow-result", receive);
    };
  }, [profile]);
  function applyBatch() {
    if (syncing || applying.current || importing.current || !batch.length)
      return;
    const rows = batch.map((j) => ({
      platform_id: j.r_agent.platform_id,
      job_link: j.job_link,
      description: j.r_agent.description,
    }));
    const pending = new Set(rows.map((r) => r.platform_id));
    applying.current = true;
    setSyncing(true);
    setConfirm(false);
    setSelected([]);
    let count = 0,
      review = 0,
      problem = "",
      chain = Promise.resolve();
    function receive({ detail }) {
      clearTimeout(timeout);
      if (detail.error) problem = detail.error;
      if (detail.done) {
        window.removeEventListener("offerflow-manual-result", receive);
        chain.finally(() => {
          applying.current = false;
          setSyncing(false);
          setMessage(
            problem ||
              (detail.cancel
                ? "已取消"
                : "官网显示已应募 " +
                  count +
                  " 条，待核实 " +
                  review +
                  " 条，未处理 " +
                  pending.size +
                  " 条。请核对保留的官网页面。"),
          );
        });
        return;
      }
      if (!pending.delete(detail.id)) return;
      if (detail.observed === "requested") count++;
      if (detail.observed === "review") review++;
      setMessage("正在逐一核实，剩余 " + pending.size + " 条");
      chain = chain
        .then(() =>
          mutate((s) => ({
            ...s,
            jobs: s.jobs.map((j) =>
              j.r_agent?.platform_id === detail.id
                ? {
                    ...j,
                    r_agent: {
                      ...j.r_agent,
                      observed: detail.observed,
                      analysis_hash: "",
                    },
                  }
                : j,
            ),
          })),
        )
        .catch((e) => {
          problem = e.message;
        });
    }
    const timeout = setTimeout(
      () =>
        receive({
          detail: {
            done: true,
            error: "请在 Chrome 扩展管理页重新加载 OfferFlow R-Agent Extension v1.4.6，再刷新本页",
          },
        }),
      6000,
    );
    window.addEventListener("offerflow-manual-result", receive);
    window.dispatchEvent(
      new CustomEvent("offerflow-manual-v2", { detail: rows }),
    );
  }
  const [savedLists] = useState(() => {
    const result = {};
    for (const pair of ["23", "45", "67"]) {
      try {
        const data = JSON.parse(localStorage.getItem("ragent-list-" + pair));
        if (Array.isArray(data?.rows)) result[pair] = data;
      } catch {}
    }
    return result;
  });
  const scopes = Object.entries(savedLists).map(([pair, data]) => {
    const ids = new Set(data.rows.map((r) => r.id));
    const available = new Set(
      jobs
        .filter((j) => ids.has(j.r_agent?.platform_id) && ready(j))
        .map((j) => j.r_agent.platform_id),
    );
    return { pair, data, available };
  });
  const current = scopes.find((s) => filter === "credit" + s.pair);
  const special = current?.data || (filter === "shortlist" && list);
  const scope = current?.available || new Set(list?.rows.map((r) => r.id));
  const ranked = jobs
    .filter((j) =>
      special
        ? scope.has(j.r_agent?.platform_id)
        : inJobView(j, filter, pageIds) &&
          (filter !== "screened" ||
            !fullIds ||
            fullIds.has(j.r_agent?.platform_id)),
    )
    .sort(
      (a, b) =>
        b.analysis.score - a.analysis.score ||
        downrank(a) - downrank(b) ||
        b.created_at.localeCompare(a.created_at),
    );
  const fold = ["today", "screened"].includes(filter);
  const lowCount = fold
    ? ranked.filter((j) => j.analysis.grade === "D").length
    : 0;
  const visible =
    fold && !expandLow
      ? ranked.filter((j) => j.analysis.grade !== "D")
      : ranked;
  async function update(job, changes) {
    try {
      await mutate((s) => upsert(s, "jobs", { ...job, ...changes }));
    } catch (e) {
      notify(e.message, true);
    }
  }
  async function decline(job) {
    await update(job, { status: "abandoned" });
    setDeclined(job);
    setSelected((ids) => ids.filter((id) => id !== job.id));
  }
  const nextQueued = visible.find((j) => j.status === "to_apply" && ready(j));
  const batch = visible.filter((j) => ready(j) && selected.includes(j.id));
  const allEligible = visible.filter((j) => ready(j));
  const cAndAbove = allEligible.filter((j) =>
    ["S", "A", "B", "C"].includes(j.analysis.grade),
  );
  const saving = Object.values(interest).some((v) => v.pending);
  const groupFor = (id) =>
    savedLists["23"]?.rows.find((row) => row.id === id)?.group ||
    list?.rows.find((row) => row.id === id)?.group;
  const abc = allEligible.filter((j) =>
    ["A", "B", "C"].includes(j.analysis.grade),
  );
  const unsaved = visible.filter(
    (j) =>
      canFavorite(j) &&
      !interest[j.r_agent.platform_id]?.saved &&
      !localStorage.getItem("ragent-star-" + j.r_agent.platform_id),
  );
  const selectedStars = unsaved.filter((j) => selected.includes(j.id));
  const sStars = new Set(
    unsaved
      .filter(
        (j) =>
          j.analysis.grade === "S" &&
          !j.is_archived &&
          ["to_review", "to_apply"].includes(j.status),
      )
      .map((j) => j.id),
  );
  const gradeBridge =
    document.documentElement.dataset.offerflowInterest === "3";
  function checkCollector() {
    if (document.documentElement.dataset.offerflowInterest !== "3")
      setMessage("请重载 OfferFlow R-Agent Extension v1.4.6 扩展并刷新页面");
  }
  async function queueBatch() {
    const ids = new Set(batch.map((j) => j.id));
    try {
      await mutate((s) => ({
        ...s,
        jobs: s.jobs.map((j) =>
          ids.has(j.id) &&
          ready(j) &&
          !["applied", "abandoned", "rejected"].includes(j.status) &&
          j.status !== "to_apply"
            ? {
                ...j,
                status: "to_apply",
                updated_at: new Date().toISOString(),
                events: [
                  ...j.events,
                  { status: "to_apply", at: new Date().toISOString() },
                ],
              }
            : j,
        ),
      }));
      setConfirm(false);
      setSelected([]);

      setMessage(
        "已加入应募队列。请在 R-Agent 官网完成操作，并核实「応募依頼済み」及后续状态。",
      );
    } catch (e) {
      notify(e.message, true);
    }
  }

  return (
    <div className="ragent">
      <h1>R-Agent 岗位筛选</h1>
      <div className="ragent-controls">
        <span>{visible.length} 个岗位</span>
        {!special &&
          !syncing &&
          (filter === "today" ? (
            <small>
              {dateKey()} 新着共 {pageIds.size} 条（含已处理）
            </small>
          ) : (
            last && <small>更新于 {last}</small>
          ))}
        <button
          disabled={syncing || legacy}
          onClick={() => sync("refresh-new")}
        >
          刷新新着
        </button>
        <button disabled={syncing || legacy} onClick={() => sync("refresh")}>
          {applying.current ? "应募处理中…" : syncing ? "搜索中…" : "全量刷新"}
        </button>
        <select
          aria-label="岗位筛选"
          value={filter}
          onChange={(e) => {
            setSelected([]);
            setConfirm(false);
            setExpandLow(false);
            setFilter(e.target.value);
          }}
        >
          {scopes.map(({ pair, available }) => (
            <option key={pair} value={"credit" + pair}>
              第 0{pair[0]}、0{pair[1]} 组（{available.size}）
            </option>
          ))}
          {list && (
            <option value="shortlist">
              第 01、02 组（{list.rows.length}）
            </option>
          )}
          {jobViews.map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>

        {selected.length > 0 && (
          <button onClick={() => setSelected([])}>清空选择</button>
        )}
      </div>
      {special && (
        <p>
          {special.name} · {special.date} ·{" "}
          {["S", "A", "B", "C", "D"]
            .map(
              (g) =>
                g + " " + ranked.filter((j) => j.analysis.grade === g).length,
            )
            .join("　")}
        </p>
      )}
      {legacy ? (
        <p>
          当前仍连接旧版扩展，正在显示本地记录。请在 Chrome 扩展管理页重新加载
          OfferFlow R-Agent Extension v1.4.6，再刷新本页以启用手动搜索。
        </p>
      ) : (
        message &&
        !(special && /^(新着|全量)搜索 .*组，薪资排除/.test(message)) && (
          <p>{message}</p>
        )
      )}
      {declined && (
        <div>
          已跳过 {declined.company}。同分时降低类似岗位的排名？
          <button onClick={() => remember("公司")}>同公司</button>
          <button onClick={() => remember("方向")}>类似职务</button>
          <button onClick={() => setDeclined(null)}>不调整</button>
        </div>
      )}
      {lowCount > 0 && (
        <button
          onClick={() => {
            setSelected([]);
            setExpandLow(!expandLow);
          }}
        >
          {expandLow ? "收起" : "展开"}低匹配岗位（{lowCount}）
        </button>
      )}
      <div className="ragent-scroll">
        <table>
          <thead>
            <tr>
              <th></th>
              <th>等级 / 分数</th>
              <th>公司 / 岗位</th>
              <th>年薪</th>
              <th>地点</th>
              <th>必須</th>
              <th>技能</th>
              <th>经验</th>
              <th>英语</th>
              <th>中文</th>
              <th>日语</th>
              <th>状态</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((j) => (
              <tr
                key={j.id}
                data-favorite-grade={sStars.has(j.id) ? "S" : undefined}
              >
                <td>
                  <input
                    type="checkbox"
                    disabled={
                      saving || syncing || (!ready(j) && !canFavorite(j))
                    }
                    checked={selected.includes(j.id)}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, j.id]
                          : selected.filter((id) => id !== j.id),
                      )
                    }
                  />
                </td>
                <td
                  title={Object.entries({
                    relevance: "工作内容",
                    skills: "技术技能",
                    requirements: "必須",
                    experience: "工作及研究经验",
                    finance: "金融",
                    doctorate: "博士",
                    english: "英语",
                    chinese: "中文",
                    japanese: "日语",
                  })
                    .map(
                      ([k, label]) =>
                        label + " " + j.analysis.points[k] + "/" + weights[k],
                    )
                    .join("\n")}
                >
                  {j.analysis.grade} / {j.analysis.score}
                </td>
                <td>
                  <strong>{j.company}</strong>
                  <br />
                  {j.role}
                  <div style={{ color: "#146452", whiteSpace: "normal" }}>
                    {j.analysis.reasons.join(" · ")}
                  </div>
                  <div style={{ color: "#915214", whiteSpace: "normal" }}>
                    {j.analysis.risks.join(" · ")}
                  </div>
                  <div style={{ color: "#915214", whiteSpace: "normal" }}>
                    {j.r_agent?.review_note}
                  </div>
                </td>
                <td>{j.r_agent?.salary || "未明确"}</td>
                <td>{j.location || "未明确"}</td>
                <td>{j.analysis.points.requirements}/20</td>
                <td>{j.analysis.points.skills}/20</td>
                <td>{j.analysis.points.experience}/15</td>
                <td>{j.analysis.points.english}/3</td>
                <td>{j.analysis.points.chinese}/1</td>
                <td>
                  {j.analysis.japaneseExcluded
                    ? "日语排除"
                    : j.analysis.points.japanese + "/2"}
                </td>
                <td>
                  {{
                    requested: "官网已应募",
                    closed: "已关闭",
                    review: "需核实",
                  }[j.r_agent?.observed] ||
                    {
                      to_apply: "待官网提交",
                      to_review: j.r_agent?.observed ? "待决定" : "待补详情",
                      abandoned: "不应募",
                      applied: "已投递",
                    }[j.status] ||
                    j.status}
                </td>
                <td>
                  {ready(j) && j.status === "to_apply" && (
                    <button
                      onClick={() =>
                        update(j, {
                          r_agent: { ...j.r_agent, observed: "requested" },
                        })
                      }
                    >
                      已核实応募手続き完了
                    </button>
                  )}
                  {j.job_link && (
                    <a href={j.job_link} target="_blank" rel="noreferrer">
                      原始岗位
                    </a>
                  )}
                  {canFavorite(j) &&
                    (() => {
                      const id = j.r_agent.platform_id;
                      const result = interest[id];
                      const saved =
                        result?.saved ||
                        localStorage.getItem("ragent-star-" + id) === "1";
                      return (
                        <button
                          className="ragent-star"
                          data-interest-id={id}
                          data-group={groupFor(id)}
                          title="收藏到 R-Agent「気になる」，招聘方可能看到你的兴趣"
                          disabled={
                            syncing ||
                            saved ||
                            Object.values(interest).some((v) => v.pending)
                          }
                          onClick={checkCollector}
                        >
                          {saved
                            ? "★ 已收藏"
                            : result?.pending
                              ? "收藏中…"
                              : "★ 感兴趣"}
                        </button>
                      );
                    })()}
                  {ready(j) && (
                    <button
                      disabled={syncing || saving}
                      onClick={() => {
                        preview([j.id]);
                      }}
                    >
                      应募
                    </button>
                  )}
                  <button
                    disabled={
                      !["to_review", "to_apply"].includes(j.status) ||
                      j.r_agent?.observed === "requested"
                    }
                    onClick={() => decline(j)}
                  >
                    不应募
                  </button>
                  {j.status === "abandoned" && (
                    <button onClick={() => update(j, { status: "to_review" })}>
                      恢复
                    </button>
                  )}
                  {j.r_agent?.observed === "requested" &&
                    j.status !== "applied" && (
                      <button
                        onClick={() =>
                          window.confirm(
                            "已核实顾问向企业提交简历？仅官网应募完成请取消。",
                          ) && update(j, { status: "applied" })
                        }
                      >
                        企业投递已核实
                      </button>
                    )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="ragent-bottom">
        <button
          type="button"
          className="ragent-star-batch"
          data-interest-batch={gradeBridge ? "grade-s" : undefined}
          disabled={saving || syncing || !sStars.size}
          onClick={checkCollector}
          title="收藏当前列表中未收藏且未应募的 S 级岗位，不受勾选影响"
        >
          ★ 一键收藏S级岗位（{sStars.size}）
        </button>
        <button
          type="button"
          className="ragent-abc"
          disabled={saving || syncing || !abc.length}
          onClick={() => preview(abc.map((j) => j.id))}
        >
          一键投递A级～C级岗位（{abc.length}）
        </button>
        <button
          type="button"
          className="ragent-star-batch"
          data-interest-batch="selected"
          disabled={syncing || saving || !selectedStars.length}
          onClick={checkCollector}
        >
          ★ 一键收藏已选（{selectedStars.length}）
        </button>
        <button
          type="button"
          disabled={syncing || saving || !cAndAbove.length}
          onClick={() => {
            preview(cAndAbove.map((j) => j.id));
          }}
        >
          C 级及以上一键应募（{cAndAbove.length}）
        </button>
        {nextQueued && (
          <button
            onClick={() =>
              window.open(nextQueued.job_link, "_blank", "noopener,noreferrer")
            }
          >
            打开下一条 · 官网确认
          </button>
        )}
        {batch.length > 0 && (
          <button
            disabled={syncing || saving}
            onClick={() => preview(selected)}
          >
            应募已选（{batch.length}）
          </button>
        )}
        <button
          disabled={syncing || saving || !allEligible.length}
          onClick={() => {
            preview(allEligible.map((j) => j.id));
          }}
        >
          一键全部应募（{allEligible.length}）
        </button>
      </div>
      {confirm && (
        <div className="ragent-modal">
          <div>
            <h2>确认应募岗位</h2>
            <p>
              选择了 {batch.length} 个岗位。请逐一核实原始
              JD、简历版本和网站实际状态。
            </p>
            <ul>
              {batch.map((j) => (
                <li key={j.id}>
                  {j.company} — {j.role}{" "}
                  {state.resumes
                    .filter((r) => r.job_id === j.id)
                    .map((r) => r.name)
                    .join(" / ") || "简历版本待核实"}
                  {ready(j) && j.status === "to_apply" && (
                    <button
                      onClick={() =>
                        update(j, {
                          r_agent: { ...j.r_agent, observed: "requested" },
                        })
                      }
                    >
                      已核实応募手続き完了
                    </button>
                  )}
                  {j.job_link && (
                    <a href={j.job_link} target="_blank" rel="noreferrer">
                      打开
                    </a>
                  )}
                </li>
              ))}
            </ul>
            <p>
              官网应募会使用 R-Agent
              当前简历，逐个点击「応募する」及最终同意按钮，真实提交申请。遇到追加问题或未确认的结果会保留官网页面，请勿重复提交。仅加入队列不会提交。
            </p>
            <button disabled={syncing || !batch.length} onClick={applyBatch}>
              确认在官网应募（{batch.length}）
            </button>
            <button onClick={queueBatch}>仅加入本地队列</button>
            <button
              onClick={() => {
                setSelected(previousSelection.current);
                setConfirm(false);
              }}
            >
              取消
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
