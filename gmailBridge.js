import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import { loadEnv } from "vite";
import { htmlText } from "./src/eml.js";
import { extractMailActions } from "./src/mailDates.js";

const scope = "https://www.googleapis.com/auth/gmail.readonly";
const query =
  'newer_than:30d -in:sent -in:drafts {招聘 网申 报名 面试 笔试 测评 补交 补充材料 投递 录用 截止 採用 応募 選考 面談 面接 説明会 適性検査 内定 締切 エントリー WEBテスト application interview assessment recruiting recruitment candidate deadline "job offer"}';
const nonce = () => randomBytes(32).toString("base64url");
const reconnect = "请重新连接求职 Gmail。";
class MailError extends Error {}
const explain = (e) =>
  e instanceof MailError ? e.message : "无法访问 Gmail，请检查网络和 Gmail API 配置后重试。";

function desktopClient() {
  try {
    const file = join(homedir(), ".config", "offerflow", "gmail-client.json");
    const { client_id, client_secret } = JSON.parse(readFileSync(file, "utf8")).installed;
    if (
      typeof client_id === "string" &&
      client_id.endsWith(".apps.googleusercontent.com") &&
      typeof client_secret === "string" &&
      client_secret
    )
      return { client_id, client_secret };
  } catch {
    /* Optional until explicitly configured. */
  }
}

function header(part, key) {
  return part.headers?.find((h) => h.name.toLowerCase() === key)?.value || "";
}

// Return inert text only. Never load links, embedded resources or attachment parts.
function textOf(part, type) {
  if (
    part.filename ||
    part.body?.attachmentId ||
    /^attachment/i.test(header(part, "content-disposition"))
  )
    return "";
  if (part.mimeType?.startsWith("multipart/")) {
    for (const child of part.parts || []) {
      const content = textOf(child, type);
      if (content) return content;
    }
  }
  if (part.mimeType !== type || !part.body?.data) return "";
  const bytes = Buffer.from(part.body.data.slice(0, 262144), "base64url");
  const charset = header(part, "content-type").match(/charset=["']?([\w.-]+)/i)?.[1];
  let text;
  try {
    text = new TextDecoder(charset).decode(bytes);
  } catch {
    text = bytes.toString("utf8");
  }
  return (type === "text/html" ? htmlText(text) : text).trim();
}

async function google(session, url, options) {
  const signal = AbortSignal.any([session.abort.signal, AbortSignal.timeout(20000)]);
  signal.throwIfAborted();
  const response = await session.send(url, { ...options, redirect: "error", signal });
  if (response.status === 401 || (options.body && response.status === 400)) {
    session.token = null;
    throw new MailError(reconnect);
  }
  if (!response.ok) throw Error();
  return response.json();
}
function read(session, path, token = session.token.access) {
  return google(session, "https://gmail.googleapis.com/gmail/v1/users/me/" + path, {
    headers: { Authorization: "Bearer " + token },
  });
}

async function exchange(session, grant) {
  const data = await google(session, "https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ ...session.client, ...grant }),
  });
  if (
    !data.access_token ||
    !(data.expires_in > 0) ||
    (data.scope ?? (grant.refresh_token && scope)) !== scope
  ) {
    session.token = null;
    throw new MailError("请仅授权 Gmail 只读权限。");
  }
  const profile = await read(session, "profile?fields=emailAddress", data.access_token);
  if (profile.emailAddress?.toLowerCase() !== session.email) {
    session.token = null;
    throw new MailError("授权的邮箱与求职邮箱不一致，未读取邮件。请切换账号后重试。");
  }
  session.abort.signal.throwIfAborted();
  session.token = {
    access: data.access_token,
    refresh: data.refresh_token || grant.refresh_token,
    expires: Date.now() + (Number(data.expires_in) - 60) * 1000,
  };
}

async function sync(session) {
  if (Date.now() >= session.token.expires) {
    const refresh_token = session.token.refresh;
    if (!refresh_token) {
      session.token = null;
      throw new MailError(reconnect);
    }
    await exchange(session, { grant_type: "refresh_token", refresh_token });
  }
  const ids = new Set();
  const params = new URLSearchParams({
    q: query,
    maxResults: "30",
    fields: "messages(id),nextPageToken",
  });
  let next;
  for (let page = 0; page < 2; page++) {
    const result = await read(session, "messages?" + params);
    for (const m of result.messages || []) ids.add(m.id);
    next = result.nextPageToken;
    if (!next) break;
    params.set("pageToken", next);
  }
  const messages = [],
    list = [...ids].slice(0, 60);
  for (let i = 0; i < list.length; i += 5) {
    const group = await Promise.all(
      list.slice(i, i + 5).map(async (id) => {
        const { internalDate, payload, snippet, labelIds } = await read(
          session,
          "messages/" +
            encodeURIComponent(id) +
            "?format=full&fields=internalDate,snippet,payload,labelIds",
        );
        if (labelIds?.some((label) => ["DRAFT", "SENT", "SPAM", "TRASH"].includes(label))) return;
        return {
          id,
          receivedAt: new Date(Number(internalDate)).toISOString(),
          subject: header(payload, "subject").slice(0, 500),
          from: header(payload, "from").slice(0, 500),
          body: (textOf(payload, "text/plain") || textOf(payload, "text/html") || snippet || "").slice(
            0,
            30000,
          ),
        };
      }),
    );
    messages.push(...group.filter((message) => message && extractMailActions(message).length > 0));
  }
  session.abort.signal.throwIfAborted();
  return { messages, truncated: Boolean(next) || ids.size > list.length };
}

// The callback never reaches the Vite server or its logs.
async function authorize(session, createCallback) {
  const state = nonce(),
    code_verifier = nonce();
  let redirect_uri,
    claimed = false;
  const callback = createCallback(async (req, res) => {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    const params = new URLSearchParams(req.url.slice(2));
    if (
      claimed ||
      session.abort.signal.aborted ||
      req.method !== "GET" ||
      !req.url.startsWith("/?") ||
      "http://" + req.headers.host !== redirect_uri ||
      params.get("state") !== state
    )
      return res.writeHead(400).end("授权请求无效。");
    claimed = true;
    try {
      const code = params.get("code");
      if (!code || params.has("error")) throw new MailError("未完成 Google 授权。");
      await exchange(session, { grant_type: "authorization_code", code, code_verifier, redirect_uri });
      res.end("已连接求职 Gmail。请关闭此页，返回 OfferBloom。");
    } catch (e) {
      session.error = explain(e);
      res.writeHead(400).end(session.error);
    } finally {
      session.finish?.();
    }
  });
  const timer = setTimeout(() => {
    session.error = "Google 授权超时，请重新连接。";
    session.abort.abort();
  }, 300000);
  session.finish = () => {
    clearTimeout(timer);
    callback.close();
    session.finish = null;
  };
  session.abort.signal.addEventListener("abort", () => session.finish?.(), { once: true });
  await new Promise((resolve, reject) => {
    callback.once("error", reject);
    callback.listen(0, "127.0.0.1", resolve);
  });
  session.abort.signal.throwIfAborted();
  redirect_uri = "http://127.0.0.1:" + callback.address().port;
  return (
    "https://accounts.google.com/o/oauth2/v2/auth?" +
    new URLSearchParams({
      client_id: session.client.client_id,
      redirect_uri,
      response_type: "code",
      scope,
      login_hint: session.email,
      state,
      code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(code_verifier).digest("base64url"),
    })
  );
}

export function gmailHandler(
  email,
  { client = desktopClient, send = fetch, createCallback = createServer } = {},
) {
  let active;
  function close() {
    active?.abort.abort();
    active = null;
  }
  async function handler(req, res, next) {
    if (req.url !== "/__gmail") return next();
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    const port = req.socket.localPort,
      host = "127.0.0.1:" + port;
    if (
      req.method !== "POST" ||
      ![5173, 5174].includes(port) ||
      req.socket.remoteAddress !== "127.0.0.1" ||
      req.headers.host !== host ||
      req.headers.origin !== "http://" + host ||
      req.headers["sec-fetch-site"] !== "same-origin" ||
      req.headers["x-offerflow"] !== "1"
    )
      return res.writeHead(403).end("{}");
    let action;
    try {
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 512) throw Error();
      }
      const data = JSON.parse(raw);
      if (Object.keys(data).length !== 1) throw Error();
      action = data.action;
    } catch {
      return res.writeHead(400).end("{}");
    }
    const app = email && client();
    const cookie = "offerflow_mail_" + port + "=";
    let session =
      active && req.headers.cookie?.split(/;\s*/).includes(cookie + active.id) ? active : null;
    const reply = (extra, code = 200) =>
      res.writeHead(code).end(
        JSON.stringify({
          email,
          configured: !!app,
          pending: !!session?.finish,
          connected: !!session?.token,
          error: session?.error,
          ...extra,
        }),
      );
    try {
      if (action === "status") return reply();
      if (action === "disconnect") {
        if (session) close();
        session = null;
        res.setHeader("Set-Cookie", cookie + "; Max-Age=0; HttpOnly; SameSite=Strict; Path=/__gmail");
        return reply();
      }
      if (!app) return reply({ error: "请先配置求职邮箱和 Google 桌面应用客户端。" }, 409);
      if (action === "connect") {
        close();
        active = session = { id: nonce(), email, client: app, send, abort: new AbortController() };
        const url = await authorize(session, createCallback);
        res.setHeader("Set-Cookie", cookie + session.id + "; HttpOnly; SameSite=Strict; Path=/__gmail");
        return reply({ url });
      }
      if (action !== "sync") return reply({}, 400);
      if (!session?.token) return reply({ error: reconnect }, 401);
      session.sync ??= sync(session).finally(() => {
        session.sync = null;
      });
      const result = await session.sync;
      if (session !== active) return reply({ error: reconnect, connected: false }, 401);
      return reply(result);
    } catch (e) {
      if (action === "connect" && session === active) close();
      return reply({ error: explain(e), connected: session === active && !!session?.token }, 502);
    }
  }
  handler.close = close;
  return handler;
}

export function gmailBridge(server) {
  if (server.config.mode !== "development" || server.config.isPreview) return;
  const env = loadEnv(server.config.mode, server.config.root, "OFFERFLOW_MAILBOX");
  const email = env.OFFERFLOW_MAILBOX?.trim().toLowerCase() || "";
  const handler = gmailHandler(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? email : "");
  server.middlewares.use(handler);
  server.httpServer?.once("close", handler.close);
}
