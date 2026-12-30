import { pendingJobs } from "./pendingJobs";
import { isMynavi } from "./mynavi";
import { isLinked, market } from "./linkedinJobs";
import { useState, useMemo, useEffect } from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  Plus,
  Table2,
  Link2,
  ChevronRight,
} from "lucide-react";
import { markets, stages, getPlatforms, summarize, urgency } from "./channels";
import { newJob, newResume, safeUrl, upsert, today } from "./model";
import { useShortlist } from "./Shortlist";
import { directCountry, directQueue, deadlineText, hiringText } from "./directChannels";
import "./applications.css";

export function Cell({
  value,
  label,
  onSave,
  type = "text",
  required = false,
  placeholder = "—",
  ...rest
}) {
  const [draft, set] = useState(null);
  const [error, warn] = useState("");
  async function save(raw) {
    if (raw === null) return;
    let v = raw.trim();
    if (type === "url" && v && !v.includes("://")) v = "https://" + v;
    if (type === "number") v = v === "" ? null : Number(v);
    if (
      (required && !v) ||
      (type === "url" && v && !safeUrl(v)) ||
      (type === "number" && v !== null && (!Number.isSafeInteger(v) || v < 0))
    ) {
      warn("请检查输入");
      return;
    }
    if (String(value ?? "") === String(v ?? "")) {
      set(null);
      warn("");
      return;
    }
    try {
      await onSave(v);
      set((d) => (d === raw ? null : d));
      warn("");
    } catch {
      warn("未保存，请重试");
    }
  }
  return (
    <>
      <input
        aria-label={label}
        value={draft ?? value ?? ""}
        type={type}
        min={type === "number" ? 0 : undefined}
        placeholder={placeholder}
        onChange={(e) => {
          set(e.target.value);
          warn("");
        }}
        onBlur={() => save(draft)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            set(null);
            warn("");
          }
        }}
        {...rest}
      />
      {error && <small role="alert">{error}</small>}
    </>
  );
}
function Site({ url, save, label }) {
  const [edit, toggle] = useState(false);
  return edit || !url ? (
    <Cell
      label={label + " 网址"}
      type="url"
      value={url}
      placeholder="粘贴网址"
      onSave={async (v) => {
        await save(v);
        toggle(false);
      }}
    />
  ) : (
    <div className="hub-tools">
      <a href={safeUrl(url)} title={url} target="_blank" rel="noreferrer">
        打开
        <ArrowUpRight size={13} />
      </a>
      <button
        aria-label={label + " 修改网址"}
        title="修改网址"
        onClick={() => toggle(true)}
      >
        <Link2 size={13} />
      </button>
    </div>
  );
}
function Add({ direct, country, save, close }) {
  const [busy, set] = useState(false);
  return (
    <form
      className="hub-add"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const name = f.get("name").trim(),
          role = f.get("role")?.trim(),
          region = f.get("country");
        let url = f.get("url").trim();
        if (url && !url.includes("://")) url = "https://" + url;
        if (!name || (direct && !role) || (url && !safeUrl(url))) return;
        set(true);
        try {
          await save(
            direct
              ? newJob({
                  company: name,
                  role,
                  job_link: url,
                  source: "公司官网",
                  direct_country: region,
                })
              : {
                  id: crypto.randomUUID(),
                  country: region,
                  name,
                  url,
                  phase: "待启动",
                },
          );
          close();
        } catch {
          set(false);
        }
      }}
    >
      <select
        name="country"
        aria-label="投递国家"
        defaultValue={country === "all" ? "JP" : country}
      >
        {Object.entries(markets).map(([v, k]) => (
          <option key={v} value={v}>
            {k}
          </option>
        ))}
      </select>
      <input
        autoFocus
        required
        name="name"
        aria-label={direct ? "公司名称" : "平台名称"}
        placeholder={direct ? "公司名称" : "平台名称"}
      />
      {direct && (
        <input
          required
          name="role"
          aria-label="申请岗位"
          placeholder="申请岗位"
        />
      )}
      <input name="url" aria-label="申请网址" placeholder="网址（选填）" />
      <button disabled={busy} className="hub-primary">
        保存
      </button>
      <button type="button" onClick={close}>
        取消
      </button>
    </form>
  );
}
export default function Applications({
  state,
  mutate,
  notify,
  goJobs,
  goAgent,
  goGuopin,
  goJapan,
  goLinked,
  goMynavi,
  goResume,
}) {
  const list = useShortlist();
  const [country, choose] = useState("JP"),
    [adding, add] = useState(""),
    [archive, show] = useState(false);
  const [now, setNow] = useState(today);
  useEffect(() => {
    const id = setInterval(() => setNow(today()), 30000);
    return () => clearInterval(id);
  }, []);
  const include = (c) => country === "all" || c === country;
  const agent = useMemo(
    () =>
      summarize(
        state.jobs.filter((j) => j.source === "R-Agent"),
        new Set(
          (list?.rows || [])
            .filter((x) => x.observed === "requested")
            .map((x) => x.id),
        ),
        now,
      ),
    [state.jobs, list, now],
  );
  const pending = useMemo(() => pendingJobs(state.jobs, now, country, list?.rows), [state.jobs, now, country, list]);
  const linked = state.jobs.filter(isLinked);
  const guopin = state.jobs.filter(j => j.source === "国聘网");
  const mynavi = state.jobs.filter(isMynavi);
  const platforms = getPlatforms(state).filter((p) => include(p.country));
  const jobs = state.jobs.filter((j) => {
    const region = directCountry(j);
    return region && include(region);
  });
  const direct = jobs.filter((j) => j.is_archived === archive);
  const total = summarize(
    [
      ...jobs,
      ...guopin.filter(j => !j.direct_country && include("CN")),
      ...mynavi.filter((j) => !j.direct_country && include("JP")),
      ...linked.filter((j) => !j.direct_country && include(market(j))),
      ...(include("JP")
        ? state.jobs.filter((j) => j.source === "R-Agent")
        : []),
    ],
    new Set(
      (list?.rows || [])
        .filter((x) => x.observed === "requested")
        .map((x) => x.id),
    ),
    now,
  );
  for (const p of platforms) {
    if (
      p.id === "guopin-cn" ||
      p.id === "mynavi-jp" ||
      p.id === "r-agent" ||
      p.id.startsWith("linkedin-")
    )
      continue;
    for (const key of ["companies", "roles", "interviews", "offers"])
      total[key] += p[key] || 0;
    if (!p.archived && ["soon", "urgent"].includes(urgency(p.deadline, now)))
      total.due++;
  }
  async function commit(fn) {
    try {
      await mutate(fn);
    } catch (e) {
      notify(e.message, true);
      throw e;
    }
  }
  function platform(p, changes) {
    return commit((s) => {
      const old = getPlatforms(s).find((x) => x.id === p.id);
      const next = { ...(old || p), ...changes };
      if (
        getPlatforms(s).some(
          (x) =>
            x.id !== p.id &&
            x.country === next.country &&
            x.name.trim().toLowerCase() === next.name.trim().toLowerCase(),
        )
      )
        throw Error("该地区已有同名平台");
      return {
        ...s,
        platforms: [
          ...(s.platforms || []).filter((x) => x.id !== p.id),
          next,
        ].sort((a, b) => (a.order || 0) - (b.order || 0)),
      };
    });
  }
  const job = (j, changes) =>
    commit((s) => {
      const old = s.jobs.find((x) => x.id === j.id);
      if (!old) throw Error("岗位已删除");
      return upsert(s, "jobs", { ...old, ...changes });
    });
  const action = (fn) => () => fn().catch(() => {});
  function title(d) {
    const key = d ? "company" : "site";
    return (
      <>
        <div className="hub-line">
          <div className="hub-tools">
            <h2>{d ? "公司官网投递" : "招聘平台 / 猎头"}</h2>
            {d && include("JP") && <button onClick={goJapan}>查看日本官网岗位 <ChevronRight size={14}/></button>}
          </div>
          {!archive && (
            <button onClick={() => add(key)}>
              <Plus size={15} />
              {d ? "添加企业" : "添加平台"}
            </button>
          )}
        </div>
        {adding === key && (
          <Add
            country={country}
            direct={d}
            close={() => add("")}
            save={(item) =>
              d
                ? commit((s) => upsert(s, "jobs", item))
                : platform({ ...item, order: Date.now() }, {})
            }
          />
        )}
      </>
    );
  }
  function arch(fn) {
    return (
      <button
        aria-label={archive ? "恢复" : "归档"}
        title={archive ? "恢复" : "归档"}
        onClick={action(fn)}
      >
        {archive ? <ArchiveRestore size={15} /> : <Archive size={15} />}
      </button>
    );
  }
  function region(value, save) {
    return (
      <select
        aria-label="地区"
        value={value}
        onChange={(e) => save(e.target.value).catch(() => {})}
      >
        {Object.entries(markets).map(([v, k]) => (
          <option key={v} value={v}>
            {k}
          </option>
        ))}
      </select>
    );
  }
  return (
    <div className="hub">
      <div className="hub-line">
        <h1>平台总览与官网投递</h1>
        <button onClick={goJobs}>
          <Table2 size={16} />
          全部岗位 <ChevronRight size={14} />
        </button>
      </div>
      <div className="hub-line hub-filters">
        <div className="hub-tools">
          {Object.entries({ ...markets, all: "全部" }).map(([id, name]) => (
            <button
              key={id}
              aria-pressed={country === id}
              onClick={() => {
                choose(id);
                add("");
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <button
          aria-pressed={archive}
          onClick={() => {
            show(!archive);
            add("");
          }}
        >
          <Archive size={14} />
          {archive ? "返回当前" : "已归档"}
        </button>
      </div>
      {!archive && (
        <details className="hub-pending">
          <summary>三平台待投递 · {pending.length} 个岗位</summary>
          {!pending.length && <p>当前地区没有待投递岗位。选择「全部」可查看所有地区。</p>}
          {pending.map(({ job, channel }) => (
            <div className="hub-line" key={job.id}>
              <span>{channel} · {job.company} · <strong>{job.role}</strong></span>
              <div className="hub-tools">
                <span>{job.deadline === now ? "今天截止" : job.deadline ? job.deadline + " 截止" : "截止时间待核实"}</span>
                {safeUrl(job.job_link) && <a href={safeUrl(job.job_link)} target="_blank" rel="noopener noreferrer">查看职位 ↗</a>}
              </div>
            </div>
          ))}
        </details>
      )}
      <div className="hub-summary">
        {Object.entries({
          companies: "已投公司",
          roles: "已投岗位",
          interviews: "面试公司",
          offers: "Offer 公司",
          due: "7 天内截止",
        }).map(([k, v]) => (
          <div key={k}>
            <span>{v}</span>
            <strong>{total[k]}</strong>
          </div>
        ))}
      </div>
      <section>
        {title(false)}
        <div className="hub-scroll">
          <table aria-label="招聘平台">
            <thead>
              <tr>
                {[
                  "平台",
                  "地区",
                  "网址",
                  "已投公司",
                  "岗位",
                  "面试公司",
                  "Offer",
                  "最近投递",
                  "截止日期",
                  "状态",
                  "",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {platforms
                .filter((p) => !!p.archived === archive)
                .map((p) => {
                  const li = p.id.startsWith("linkedin-"),
                    my = p.id === "mynavi-jp",
                    gp = p.id === "guopin-cn",
                    auto = gp || my || li || p.id === "r-agent",
                    counts = gp ? summarize(guopin) : my
                      ? summarize(mynavi)
                      : li
                        ? summarize(
                            linked.filter((j) => market(j) === p.country),
                          )
                        : auto
                          ? agent
                          : p,
                    save = (k, v) => platform(p, { [k]: v });
                  return (
                    <tr key={p.id}>
                      <td>
                        {auto ? (
                          <button
                            className="hub-agent"
                            onClick={gp ? goGuopin : my ? goMynavi : li ? goLinked : goAgent}
                          >
                            {p.name} <ChevronRight size={15} />
                          </button>
                        ) : (
                          <Cell
                            label={p.name + " 名称"}
                            required
                            value={p.name}
                            onSave={(v) => save("name", v)}
                          />
                        )}
                      </td>
                      <td>
                        {auto
                          ? markets[p.country]
                          : region(p.country, (c) => save("country", c))}
                      </td>
                      <td>
                        <Site
                          label={p.name}
                          url={p.url}
                          save={(v) => save("url", v)}
                        />
                      </td>
                      {["companies", "roles", "interviews", "offers"].map(
                        (k) => (
                          <td key={k}>
                            {auto ? (
                              <b>{counts[k]}</b>
                            ) : (
                              <Cell
                                label={p.name + " " + k}
                                type="number"
                                value={p[k]}
                                onSave={(v) => save(k, v)}
                              />
                            )}
                          </td>
                        ),
                      )}
                      <td>
                        {auto ? (
                          counts.last || (counts.roles ? "日期待补" : "—")
                        ) : (
                          <Cell
                            label={p.name + " 最近投递"}
                            type="date"
                            max={now}
                            value={p.last}
                            onSave={(v) => save("last", v)}
                          />
                        )}
                      </td>
                      <td
                        className={urgency(
                          auto ? counts.deadline : p.deadline,
                          now,
                        )}
                      >
                        {auto ? (
                          counts.deadline || "—"
                        ) : (
                          <Cell
                            label={p.name + " 截止日期"}
                            type="date"
                            value={p.deadline}
                            onSave={(v) => save("deadline", v)}
                          />
                        )}
                      </td>
                      <td>
                        <select
                          aria-label={p.name + " 状态"}
                          value={
                            (gp || li || my) &&
                            !state.platforms?.some((x) => x.id === p.id) &&
                            (gp ? guopin.length : my
                              ? mynavi.length
                              : linked.some((j) => market(j) === p.country))
                              ? "使用中"
                              : p.phase
                          }
                          onChange={(e) =>
                            save("phase", e.target.value).catch(() => {})
                          }
                        >
                          {["待启动", "使用中", "暂停", "已结束"].map((x) => (
                            <option key={x}>{x}</option>
                          ))}
                        </select>
                      </td>
                      <td>{arch(() => save("archived", !archive))}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
        {include("JP") && (
          <p>
            R-Agent 自动统计已应募岗位，其中 {agent.submitted}{" "}
            个标记为企业已投递。最近投递仅显示有日期的记录。LinkedIn
            自动汇总，官网跳转只计一次。
          </p>
        )}
      </section>
      <section>
        {title(true)}
        <div className="hub-scroll">
          <table aria-label="官网投递">
            <thead>
              <tr>
                {[
                  "企业",
                  "地区",
                  "岗位",
                  "My Page",
                  "截止日期",
                  "当前进度",
                  "下一步",
                  "简历",
                  "",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {direct.map((j) => {
                const linked = state.resumes.filter((r) => r.job_id === j.id);
                const save = (k, v) => job(j, { [k]: v });
                return (
                  <tr key={j.id}>
                    <td>
                      <Cell
                        required
                        label={j.company + " 企业"}
                        value={j.company}
                        onSave={(v) => save("company", v)}
                      />
                      {isMynavi(j) && <small>{j.source}</small>}
                      {isLinked(j) && <small>LinkedIn</small>}
                      {directQueue(j) === "receipt" && <small>提交结果未确认，请勿重投</small>}
                    </td>
                    <td>
                      {region(directCountry(j), (v) =>
                        save("direct_country", v),
                      )}
                    </td>
                    <td>
                      <Cell
                        required
                        label={j.company + " 岗位"}
                        value={j.role}
                        onSave={(v) => save("role", v)}
                      />
                      {directCountry(j)==="JP" && <div className="muted">{hiringText(j)}{j.direct_cohort && " · " + j.direct_cohort}</div>}
                    </td>
                    <td>
                      <Site
                        url={
                          isLinked(j) || isMynavi(j)
                            ? j.external_url || ""
                            : j.job_link
                        }
                        label={j.company}
                        save={(v) =>
                          save(
                            isLinked(j) || isMynavi(j)
                              ? "external_url"
                              : "job_link",
                            v,
                          )
                        }
                      />
                    </td>
                    <td className={urgency(j.deadline, now)}>
                      <Cell
                        label={j.company + " 截止日期"}
                        type="date"
                        value={j.deadline}
                        onSave={(v) => save("deadline", v)}
                      />
                      {directCountry(j)==="JP" && (!j.deadline || j.direct_cutoff_time) &&
                        <div className="muted">{j.deadline ? j.direct_cutoff_time + " JST" : deadlineText(j)}</div>}
                    </td>
                    <td>
                      <select
                        aria-label={j.company + " 进度"}
                        value={
                          j.registering && j.status === "to_apply"
                            ? "registering"
                            : j.status
                        }
                        onChange={(e) => {
                          const x = e.target.value;
                          job(j, {
                            registering: x === "registering",
                            status: x === "registering" ? "to_apply" : x,
                          }).catch(() => {});
                        }}
                      >
                        {Object.entries(stages).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <Cell
                        label={j.company + " 下一步"}
                        value={j.next_action}
                        onSave={(v) => save("next_action", v)}
                      />
                    </td>
                    <td>
                      <select
                        value=""
                        aria-label={j.company + " 简历"}
                        onChange={async (e) => {
                          const id = e.target.value;
                          if (linked.some((r) => r.id === id))
                            return goResume(id);
                          const base = state.resumes.find((r) => r.id === id);
                          const r = {
                            ...newResume(j),
                            tailored: true,
                            resume_draft: base?.resume_draft || "",
                            name: j.company + " · " + (base?.name || j.role),
                          };
                          try {
                            await commit((s) => upsert(s, "resumes", r));
                            goResume(r.id);
                          } catch {}
                        }}
                      >
                        <option value="" disabled>
                          {linked.length
                            ? linked.length + " 份简历"
                            : "＋ 简历"}
                        </option>
                        {linked.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                        <option value="blank">新建空白简历</option>
                        {state.resumes
                          .filter(
                            (r) => !r.job_id && !r.tailored && !r.captured_at,
                          )
                          .map((r) => (
                            <option key={r.id} value={r.id}>
                              复制 · {r.name}
                            </option>
                          ))}
                      </select>
                    </td>
                    <td>{arch(() => save("is_archived", !archive))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!direct.length && <p>暂无{archive ? "已归档" : ""}官网申请。</p>}
      </section>
      <p>
        点击单元格编辑，离开时保存。汇总含历史记录，手填平台按渠道相加。红色表示
        3 天内截止，橙色表示 7 天内截止。
      </p>
    </div>
  );
}
