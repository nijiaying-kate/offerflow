import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";

const settingsDir = join(
  homedir(),
  "Library",
  "Application Support",
  "OfferFlow",
);
const endpoint = "https://api.cloudflare.com/client/v4/graphql";
const day = 86400000;
const offset = 9 * 3600000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 19) + "Z";
const japanDate = (ms) => iso(ms + offset).slice(0, 10);
const messages = {
  not_configured: "首次使用需要在本机连接一次 Cloudflare 只读令牌。",
  auth: "令牌无效或账户权限不足。请检查 Account Analytics 读取权限。",
  unavailable: "无法取得 Cloudflare 统计。请稍后重试。",
  config: "未找到网站统计配置。请检查本机的 OfferBloom 站点设置。",
  keychain: "无法访问登录钥匙串。请检查本机的钥匙串及统计助手。",
  cancelled: "已取消连接，未保存令牌。",
  limit: "Cloudflare 请求过于频繁，请稍后重试。",
};
class Problem extends Error {
  constructor(code) {
    super(messages[code]);
    this.code = code;
  }
}
async function configuration() {
  try {
    const { account, tag, site, trackingSince } = JSON.parse(
      await readFile(join(settingsDir, "website.json"), "utf8"),
    );
    if (
      [account, tag].every(
        (v) => typeof v === "string" && /^[a-f0-9]{32}$/.test(v),
      ) &&
      typeof site === "string" &&
      /^[a-z0-9.-]+\.[a-z]+$/.test(site)
    )
      return { account, tag, site, trackingSince };
  } catch {}
  throw new Problem("config");
}

// Only the helper sees secure input. Use pipes, never command line arguments.
function keychain(action, site, input = "") {
  return new Promise((resolve, reject) => {
    const proc = execFile(
      join(
        settingsDir,
        "OfferFlowKeychain.app",
        "Contents",
        "MacOS",
        "OfferFlowKeychain",
      ),
      [action, site],
      {
        encoding: "utf8",
        timeout: action === "prompt" ? 180000 : 15000,
        maxBuffer: 4096,
      },
      (err, out) => {
        if (err)
          return reject(
            new Problem(
              { 2: "cancelled", 3: "not_configured" }[err.code] || "keychain",
            ),
          );
        resolve(out.trim());
      },
    );
    proc.stdin.on("error", () => {});
    proc.stdin.end(input);
  });
}

const groups = {
  paths: "requestPath",
  sources: "refererHost",
  countries: "countryName",
  devices: "deviceType",
};
const query = `query Portfolio($accountTag: string!, $filter: AccountRumPageloadEventsAdaptiveGroupsFilter_InputObject!){
 viewer {accounts(filter:{accountTag:$accountTag}){
 series: rumPageloadEventsAdaptiveGroups(limit:1000,filter:$filter){
   dimensions{datetimeHour} sum{visits} count
 }
 ${Object.entries(groups)
   .map(
     ([
       name,
       dim,
     ]) => `${name}:rumPageloadEventsAdaptiveGroups(limit:100,filter:$filter,orderBy:[${name === "sources" ? "sum_visits_DESC" : "count_DESC"}]){
   dimensions{${dim}} ${name === "sources" ? "sum{visits}" : "count"}
 }`,
   )
   .join("\n")}
 }}
}`;

function metric(value) {
  if (!Number.isFinite(value) || value < 0) throw new Problem("unavailable");
  return value;
}
function ranking(rows, name) {
  const values = new Map();
  for (const row of rows) {
    const label = (row.dimensions[groups[name]] || "")
      .split(/[?#]/, 1)[0]
      .slice(0, 240);
    const n = metric(name === "sources" ? row.sum.visits : row.count);
    if (n) values.set(label, (values.get(label) || 0) + n);
  }
  return [...values]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 100);
}
async function fetchWindow({ account, tag, site }, token, start, now, send) {
  const filter = {
    siteTag: tag,
    requestHost: site,
    datetime_geq: iso(start),
    datetime_leq: iso(now),
  };
  const response = await send(endpoint, {
    method: "POST",
    redirect: "error",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query, variables: { accountTag: account, filter } }),
    signal: AbortSignal.timeout(15000),
  });
  if ([401, 403].includes(response.status)) throw new Problem("auth");
  if (response.status === 429) throw new Problem("limit");
  if (!response.ok) throw new Problem("unavailable");
  const { data, errors } = await response.json();
  if (errors?.length) {
    if (
      errors.some(
        (e) =>
          /auth|permission|forbidden|access denied|invalid token/i.test(
            e.message,
          ) || [9109, 9106, 10000].includes(e.code),
      )
    )
      throw new Problem("auth");
    throw new Problem("unavailable");
  }
  const rows = data?.viewer?.accounts?.[0];
  if (!rows) throw new Problem("auth");
  return rows;
}
export async function queryWebsite(
  config,
  token,
  days,
  now = Date.now(),
  send = fetch,
) {
  if (![1, 7, 30].includes(days)) throw new Problem("config");
  if (!/^[A-Za-z0-9_.=-]{20,500}$/.test(token)) throw new Problem("auth");
  const { site, trackingSince } = config;
  const start =
    Math.floor((now + offset) / day) * day - offset - (days - 1) * day;
  const first =
    trackingSince == null
      ? start
      : Math.max(start, Date.parse(trackingSince + "T00:00:00+09:00"));
  if (!Number.isFinite(first) || first > now) throw new Problem("config");
  const daily = Array.from({ length: days }, (_, i) => ({
    date: japanDate(start + i * day),
    visits: start + i * day < first ? null : 0,
    views: start + i * day < first ? null : 0,
  }));

  // Query short, disjoint windows. A long adaptive query can miss sparse traffic.
  // Match the latest seven days exactly, even in the monthly report.
  const windows = [];
  let end = now;
  for (let cursor = start + days * day; cursor > first; cursor -= 7 * day) {
    const from = Math.max(first, cursor - 7 * day);
    windows.push(fetchWindow(config, token, from, end, send));
    end = from - 1000;
  }
  const responses = await Promise.allSettled(windows);
  // Never return a partial total or mask denied access with a cached report.
  const failures = responses.filter((item) => item.status === "rejected");
  if (failures.length) {
    const denied = failures.find((item) => item.reason?.code === "auth");
    throw (denied ?? failures[0]).reason;
  }
  const parts = responses.map((item) => item.value);
  const rows = Object.fromEntries(
    ["series", ...Object.keys(groups)].map((name) => [
      name,
      parts.flatMap((part) => part[name]),
    ]),
  );
  for (const point of rows.series) {
    const time = Date.parse(point.dimensions.datetimeHour);
    const i = Math.floor((time - start) / day);
    if (!daily[i] || time < first || time > now)
      throw new Problem("unavailable");
    daily[i].views += metric(point.count);
    daily[i].visits += metric(point.sum.visits);
  }
  const result = {
    days,
    site,
    daily,
    stale: false,
    fetchedAt: new Date(now).toISOString(),
  };
  for (const name in groups) result[name] = ranking(rows[name], name);
  return result;
}

const loopback = ["127.0.0.1", "::1", "::ffff:127.0.0.1"];
export function websiteAnalytics({
  getConfig = configuration,
  vault = keychain,
  queryData = queryWebsite,
} = {}) {
  const cache = new Map(),
    inFlight = new Map();
  let settingUp = false;
  return async (req, res) => {
    const { host, origin } = req.headers;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const reply = (status, data) => {
      res.statusCode = status;
      res.end(JSON.stringify(data));
    };
    if (
      req.method !== "POST" ||
      !loopback.includes(req.socket.remoteAddress) ||
      !/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host) ||
      origin !== "http://" + host ||
      req.headers["x-offerflow"] !== "website" ||
      req.headers["content-type"] !== "application/json" ||
      (req.headers["sec-fetch-site"] &&
        req.headers["sec-fetch-site"] !== "same-origin")
    )
      return reply(403, {});
    let payload;
    try {
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 100) return reply(413, {});
      }
      payload = JSON.parse(body);
      if (
        !payload ||
        Object.keys(payload).length !== 1 ||
        !(payload.setup === true || [1, 7, 30].includes(payload.days))
      )
        return reply(400, {});
    } catch {
      return reply(400, {});
    }
    let config, prior;
    try {
      config = await getConfig();
      const days = payload.days || 7,
        now = Date.now();
      const key = [
        config.account,
        config.site,
        config.tag,
        config.trackingSince,
        days,
        japanDate(now),
      ].join(":");
      if (payload.setup) {
        if (settingUp)
          return reply(409, { error: "请先完成已打开的连接窗口。" });
        settingUp = true;
        try {
          const token = await vault("prompt", config.site);
          const test = await queryData(config, token, days);
          await vault("save", config.site, token);
          cache.clear();
          cache.set(key, test);
          return reply(200, { ok: true });
        } finally {
          settingUp = false;
        }
      }
      for (const [id, entry] of cache)
        if (now - Date.parse(entry.fetchedAt) > day) cache.delete(id);
      prior = cache.get(key);
      if (prior && now - Date.parse(prior.fetchedAt) < 15000)
        return reply(200, prior);
      if (!inFlight.has(key)) {
        const load = async () =>
          queryData(config, await vault("read", config.site), days);
        inFlight.set(
          key,
          load().finally(() => inFlight.delete(key)),
        );
      }
      const result = await inFlight.get(key);
      cache.set(key, result);
      reply(200, result);
    } catch (e) {
      const code = e instanceof Problem ? e.code : "unavailable";
      if (["auth", "not_configured"].includes(code)) cache.clear();
      if (prior && ["unavailable", "limit"].includes(code))
        return reply(200, { ...prior, stale: true, warning: messages[code] });
      reply(503, {
        code: code === "cancelled" ? "not_configured" : code,
        setup: payload.setup === true,
        error: messages[code],
        site: config?.site,
      });
    }
  };
}
