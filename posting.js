import { lookup } from "node:dns/promises";
import https from "node:https";
import { BlockList } from "node:net";
const reserved = new BlockList();
for (const range of [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.0.2.0/24",
  "192.88.99.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "198.51.100.0/24",
  "203.0.113.0/24",
  "224.0.0.0/3",
]) {
  const [ip, bits] = range.split("/");
  reserved.addSubnet(ip, +bits);
}
async function download(url, hops = 0, attempt = 0) {
  if (
    hops > 3 ||
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    !url.hostname.includes(".")
  )
    throw Error();
  const { address } = await lookup(url.hostname, { family: 4 });
  if (reserved.check(address)) throw Error();
  const response = await new Promise((resolve, reject) =>
    https
      .get(
        url,
        {
          agent: false,
          family: 4,
          lookup: (_, opts, cb) => cb(null, address, 4),
          signal: AbortSignal.timeout(20000),
        },
        resolve,
      )
      .on("error", reject),
  );
  if (response.statusCode !== 200) {
    response.destroy();
    if ([429, 503].includes(response.statusCode)) {
      const delay = retryDelay(response.headers["retry-after"], attempt);
      if (attempt < 2 && delay <= 15000) {
        await new Promise((resolve) => setTimeout(resolve, delay));
        return download(url, hops, attempt + 1);
      }
      throw Object.assign(Error("limited"), { limited: true });
    }
    if (
      response.statusCode >= 300 &&
      response.statusCode < 400 &&
      response.headers.location
    )
      return download(
        new URL(response.headers.location, url),
        hops + 1,
        attempt,
      );
    throw Error();
  }
  if (!response.headers["content-type"]?.includes("text/html")) {
    response.destroy();
    throw Error();
  }
  let html = "";
  response.setEncoding("utf8");
  for await (const chunk of response) {
    html += chunk;
    if (html.length > 2500000) throw Error();
  }
  return html;
}
function plain(s = "") {
  return String(s)
    .replace(/<(script|style|nav|footer|header)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s*\n\s*/g, "\n")
    .trim()
    .slice(0, 30000);
}
// Zoho serializes the posting as a JS string containing JSON. Decode escapes
// as data, without evaluating any part of the remote script.
function zohoPosting(html, url) {
  const id = url.pathname.match(/\/jobs\/[^/]+\/(\d+)(?:\/|$)/)?.[1];
  if (!id) return;
  const raw = html.match(
    /\bvar\s+jobs\s*=\s*JSON\.parse\(\s*'([^\r\n]*?)'\s*\)\s*;/,
  )?.[1];
  if (!raw) return;
  const json = raw.replace(
    /\\(?:x([\da-f]{2})|u([\da-f]{4})|(.))/gi,
    (_, hex, unicode, char) =>
      char ?? String.fromCharCode(parseInt(hex || unicode, 16)),
  );
  const job = JSON.parse(json).find((x) => String(x.id) === id);
  if (!job?.Job_Description || job.Publish === false) return { jd: "" };
  const company = plain(
    html.match(
      /<meta\b[^>]*property=["']og:site_name["'][^>]*content=["']([^"']*)["']/i,
    )?.[1],
  );
  const role = plain(job.Posting_Title || job.Job_Opening_Name);
  const text = plain(job.Job_Description)
    .replace(/&nbsp;|&#160;/gi, " ")
    .trim();
  if (text.length < 60) return { jd: "" };
  const fields = [
    "City",
    "Country1",
    "Job_Type",
    "Work_Style",
    "Industry",
    "Japanese_Level",
    "English_Level",
    "Salary",
  ];
  const info = fields
    .filter((k) => typeof job[k] === "string" && job[k])
    .map((k) => k.replaceAll("_", " ") + ": " + plain(job[k]));
  return { company, role, deadline: "", jd: [...info, text].join("\n") };
}
// Workday may keep the page live after an individual selection round ends.
function closingDate(job, url) {
  const end = job.validThrough?.slice(0, 10) || "";
  if (!url?.hostname.endsWith(".myworkdayjobs.com")) return end;
  const text = plain(job.description).normalize("NFKC");
  const match = text.match(
    /(?:エントリーシート提出|応募)締(?:め)?切(?:り)?(?:日)?[^\d年月]{0,10}(?:第?\d+期選考[:\s]*)?(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日(?:\s*\(([日月火水木金土])\))?/,
  );
  if (!match) return end;
  const [, year, m, d, day] = match;
  const start = job.datePosted?.slice(0, 10);
  const suffix = "-" + m.padStart(2, "0") + "-" + d.padStart(2, "0");
  if (!year && !/^\d{4}-\d{2}-\d{2}$/.test(start)) return "";
  const y = year || Number(start.slice(0, 4)) + Number(start.slice(4) > suffix);
  const date = y + suffix;
  const value = new Date(date + "T00:00:00Z");
  if (
    !Number.isFinite(+value) ||
    value.toISOString().slice(0, 10) !== date ||
    (day && "日月火水木金土"[value.getUTCDay()] !== day) ||
    date < start ||
    (date > end && end)
  )
    return "";
  return date;
}
export function retryDelay(header, attempt) {
  const seconds = header?.trim();
  if (seconds && /^\d+$/.test(seconds))
    return Math.max(1000, Number(seconds) * 1000);
  const date = Date.parse(seconds);
  return Number.isFinite(date)
    ? Math.max(1000, date - Date.now())
    : 5000 * (attempt + 1);
}
export function extract(html, url) {
  if (url?.hostname.endsWith(".zohorecruit.com")) {
    try {
      const result = zohoPosting(html, url);
      if (result) return result;
    } catch {
      return { jd: "" };
    }
  }

  for (const m of html.matchAll(
    /<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      const data = JSON.parse(m[1]);
      const job = [data["@graph"] || data]
        .flat()
        .find((x) => [x["@type"]].flat().includes("JobPosting"));
      if (job?.description)
        return {
          company: job.hiringOrganization?.name || "",
          role: job.title || "",
          jd: plain(job.description),
          deadline: closingDate(job, url),
        };
    } catch {}
  }
  return {
    jd: plain(html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] || html),
  };
}
export async function readPosting(req, res) {
  try {
    if (
      req.method !== "POST" ||
      !/^127\.0\.0\.1:\d+$|^localhost:\d+$/.test(req.headers.host) ||
      req.headers.origin !== "http://" + req.headers.host ||
      req.headers["x-offerflow"] !== "1"
    )
      throw Error();
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 4096) throw Error();
    }
    const url = new URL(body);
    const result = extract(await download(url), url);
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(result));
  } catch (error) {
    res.statusCode = error.limited
      ? 429
      : error.name === "TimeoutError"
        ? 504
        : 422;
    res.end();
  }
}
