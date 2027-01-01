import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  RefreshCw,
  KeyRound,
  Globe2,
  MonitorSmartphone,
  Signpost,
  Files,
} from "lucide-react";
import "./websiteAnalytics.css";

const periods = [
  [1, "今天"],
  [7, "近 7 天"],
  [30, "近 30 天"],
];
const format = new Intl.NumberFormat("zh-CN").format;
const regions = new Intl.DisplayNames(["zh-CN"], {
  type: "region",
  fallback: "none",
});
const devices = {
  desktop: "电脑",
  tablet: "平板",
  mobile: "手机",
  phone: "手机",
  other: "其他",
};
const updated = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Tokyo",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const shortDate = (day) => day.slice(5).replace("-", "/");
const minute = 60_000;

async function request(payload, signal) {
  const response = await fetch("/_websiteAnalytics", {
    method: "POST",
    headers: { "X-OfferFlow": "website", "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
    signal,
  });
  const data = await response.json();
  if (!response.ok || data.error) throw data;
  return data;
}

function Traffic({ daily }) {
  const [focus, setFocus] = useState(null);
  const peak = Math.max(1, ...daily.flatMap((d) => [d.visits, d.views]));
  const metrics = [
    ["visits", "访问次数"],
    ["views", "页面浏览量"],
  ];
  const firstMeasured = daily.find((d) => d.views !== null);
  const detail = daily.find((d) => d.date === focus);
  return (
    <section className="wa-panel" aria-label="访问趋势">
      <div className="wa-row">
        <div className="wa-counts">
          {metrics.map(([key, title]) => (
            <div key={key}>
              <span>
                <i className={key} />
                {title}
              </span>
              <strong>{format(daily.reduce((s, d) => s + d[key], 0))}</strong>
            </div>
          ))}
        </div>
        <span className="wa-caption" aria-live="polite">
          {detail
            ? detail.views === null
              ? shortDate(detail.date) + " · 未采集"
              : shortDate(detail.date) +
                " · " +
                format(detail.visits) +
                " 次访问 · " +
                format(detail.views) +
                " 次浏览"
            : daily.length > 1
              ? shortDate(daily[0].date) +
                " – " +
                shortDate(daily.at(-1).date) +
                " · 日本时间"
              : "日本时间"}
        </span>
      </div>
      {daily.length > 1 && (
        <div className="wa-chart" onMouseLeave={() => setFocus(null)}>
          {daily.map(({ date, visits, views }, i) => (
            <button
              key={date}
              type="button"
              className={views === null ? "wa-unmeasured" : undefined}
              aria-label={
                views === null
                  ? date + "，未采集"
                  : date + "，访问 " + visits + " 次，浏览 " + views + " 次"
              }
              onFocus={() => setFocus(date)}
              onMouseEnter={() => setFocus(date)}
              onClick={() => setFocus(date)}
              onBlur={() => setFocus(null)}
            >
              <span className="wa-columns">
                <i
                  className="visits"
                  style={{
                    height: visits
                      ? "max(3px," + (visits / peak) * 100 + "%)"
                      : "0",
                  }}
                />
                <i
                  className="views"
                  style={{
                    height: views
                      ? "max(3px," + (views / peak) * 100 + "%)"
                      : "0",
                  }}
                />
              </span>
              {(!i ||
                i === daily.length - 1 ||
                (daily.length <= 7 ? i % 2 === 0 : i % 6 === 0)) && (
                <small>{shortDate(date)}</small>
              )}
            </button>
          ))}
        </div>
      )}
      <p className="wa-caption">
        {daily[0].views === null && firstMeasured && (
          <span className="wa-start">
            {shortDate(firstMeasured.date)} 开始统计，斜线区域未采集数据。
          </span>
        )}
        同一人可多次访问，每次访问可浏览多个页面。Cloudflare Web Analytics
        数据可能延迟几分钟。
      </p>
    </section>
  );
}

function labelOf(kind, raw) {
  const v = String(raw || "").trim();
  if (kind === "paths") return v.split(/[?#]/)[0] || "/";
  if (kind === "sources")
    return /^(?:|none|direct|\(direct\))$/i.test(v)
      ? "直接访问或来源未知"
      : v.split(/[?#]/)[0];
  if (!v || /^(?:unknown|xx|zz)$/i.test(v)) return "未知";
  if (kind === "countries" && /^[a-z]{2}$/i.test(v))
    return regions.of(v.toUpperCase()) || v;
  return kind === "devices" ? devices[v.toLowerCase()] || v : v;
}

function Ranking({ title, icon: Icon, kind, rows = [] }) {
  const [showAll, toggle] = useState(false);
  const items = rows
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value);
  return (
    <section className="wa-panel">
      <div className="wa-row">
        <h2>
          <Icon size={17} />
          {title}
        </h2>
        <span className="wa-caption">
          {kind === "sources" ? "访问次数" : "浏览量"}
        </span>
      </div>
      {items.length ? (
        <ol>
          {(showAll ? items : items.slice(0, 5)).map(({ label, value }, i) => (
            <li key={i}>
              <span dir="auto" title={labelOf(kind, label)}>
                {labelOf(kind, label)}
              </span>
              <span className="wa-meter" aria-hidden="true">
                <i style={{ width: (value / items[0].value) * 100 + "%" }} />
              </span>
              <b>{format(value)}</b>
            </li>
          ))}
        </ol>
      ) : (
        <p className="wa-caption">此时段暂无记录</p>
      )}
      {items.length > 5 && (
        <button
          type="button"
          className="wa-more"
          aria-expanded={showAll}
          onClick={() => toggle(!showAll)}
        >
          {showAll ? "收起" : "查看全部 " + items.length + " 项"}
        </button>
      )}
    </section>
  );
}

function Connection({ failure, setup, saving }) {
  const canSetup =
    failure.setup === true || ["not_configured", "auth"].includes(failure.code);
  return (
    <section className="wa-panel wa-connection">
      <h2>
        {canSetup ? "连接 Cloudflare Web Analytics" : "暂时无法读取访问数据"}
      </h2>
      <p role="status">{failure.error}</p>
      {canSetup && (
        <>
          <ol>
            <li>
              打开{" "}
              <a
                href="https://dash.cloudflare.com/profile/api-tokens"
                target="_blank"
                rel="noreferrer"
              >
                Cloudflare API Tokens <ArrowUpRight size={14} />
              </a>
              ，创建自定义令牌。
            </li>
            <li>
              权限选择 <b>Account → Account Analytics → Read</b>
              ，资源只选网站所在账户。
            </li>
            <li>点击下方按钮，在 Mac 系统弹窗中粘贴令牌，存入本机钥匙串。</li>
          </ol>
          <button className="wa-connect" disabled={saving} onClick={setup}>
            <KeyRound size={16} />
            {saving ? "等待系统确认…" : "连接只读令牌"}
          </button>
        </>
      )}
    </section>
  );
}

export default function WebsiteAnalytics() {
  const [days, select] = useState(7);
  const [data, setData] = useState(null);
  const [failure, fail] = useState(null);
  const [pending, setPending] = useState("");
  const active = useRef(null);
  const load = useCallback(
    async (setup = false) => {
      if (active.current) return;
      const controller = new AbortController();
      active.current = controller;
      setPending(setup ? "setup" : "read");
      try {
        if (setup) await request({ setup: true }, controller.signal);
        const result = await request({ days }, controller.signal);
        if (
          !Array.isArray(result.daily) ||
          !Number.isFinite(Date.parse(result.fetchedAt))
        )
          throw Error();
        if (controller.signal.aborted) return;
        setData(result);
        fail(null);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (["auth", "not_configured"].includes(error?.code)) setData(null);
        fail(
          error?.error
            ? error
            : { error: "请确认 OfferBloom 本地服务已启动，然后刷新重试。" },
        );
      } finally {
        if (active.current === controller) {
          active.current = null;
          setPending("");
        }
      }
    },
    [days],
  );

  useEffect(() => {
    load();
    const refresh = () => {
      if (!document.hidden) load();
    };
    const timer = setInterval(refresh, 5 * minute);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      active.current?.abort();
      active.current = null;
    };
  }, [load]);
  const report = data?.days === days ? data : null;
  const site = report?.site || failure?.site;
  return (
    <div className="wa" aria-busy={!!pending}>
      <div className="wa-row">
        <div>
          <h1>网站访问</h1>
          {site && (
            <a
              className="wa-link"
              target="_blank"
              rel="noreferrer"
              href={"https://" + site}
            >
              {site}
              <ArrowUpRight size={14} />
            </a>
          )}
        </div>
        <div className="wa-tools">
          <div role="group" aria-label="统计时段">
            {periods.map(([d, text]) => (
              <button
                key={d}
                disabled={pending === "setup"}
                aria-pressed={days === d}
                onClick={() => {
                  if (d !== days) {
                    fail(null);
                    select(d);
                  }
                }}
              >
                {text}
              </button>
            ))}
          </div>
          <button
            className="wa-refresh"
            onClick={() => load()}
            disabled={!!pending}
          >
            <RefreshCw size={15} />
            {pending === "read" ? "更新中" : "刷新"}
          </button>
        </div>
      </div>
      {report && (
        <div className="wa-caption" role="status">
          {report.stale || failure ? "上次成功更新 " : "更新于 "}
          {updated.format(new Date(report.fetchedAt))} JST · 页面打开时每 5
          分钟刷新
        </div>
      )}
      {failure && (
        <Connection
          failure={failure}
          setup={() => load(true)}
          saving={pending === "setup"}
        />
      )}
      {!report && !failure && <p role="status">正在读取网站统计…</p>}
      {report && (
        <>
          {(report.stale || report.warning) && (
            <p className="wa-warning" role="status">
              {report.warning || "暂时无法同步，正在显示上次获取的数据。"}
            </p>
          )}
          <Traffic daily={report.daily} key={days} />
          <div className="wa-grid" key={"groups" + days}>
            <Ranking
              icon={Files}
              title="热门页面"
              kind="paths"
              rows={report.paths}
            />
            <Ranking
              icon={Signpost}
              title="访问来源"
              kind="sources"
              rows={report.sources}
            />
            <Ranking
              icon={Globe2}
              title="国家和地区"
              kind="countries"
              rows={report.countries}
            />
            <Ranking
              icon={MonitorSmartphone}
              title="设备类型"
              kind="devices"
              rows={report.devices}
            />
          </div>
        </>
      )}
    </div>
  );
}
