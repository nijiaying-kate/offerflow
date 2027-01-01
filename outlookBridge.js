import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFileSync, statSync } from "node:fs";
import { isAbsolute } from "node:path";
import { loadEnv } from "vite";
import { z } from "zod";
import { extractMailActions } from "./src/mailDates.js";

const reader = fileURLToPath(new URL("./outlookReader.jxa", import.meta.url));
const limit = 100;
const errors = {
  account: "Outlook 脚本未能识别指定收件箱。新版客户端可能只在界面中显示账号。",
  closed: "请先打开 Mac 上的 Outlook，待收件箱更新后再试。",
  denied: "macOS 未授权读取 Outlook。请检查系统设置中的自动化权限。",
  unavailable:
    "无法读取收件箱。当前 Outlook 版本可能不支持 Mac 脚本，或读取已超时。",
};
const resultSchema = z.object({
  email: z.string(),
  truncated: z.boolean(),
  messages: z
    .array(
      z.object({
        id: z.string().regex(/^-?\d+-\d+$/),
        subject: z.string().max(1024),
        from: z.string().max(512),
        body: z.string().max(30000),
        receivedAt: z.string().datetime(),
      }),
    )
    .max(limit),
});

function readOutlook(request) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      "/usr/bin/osascript",
      ["-l", "JavaScript", reader],
      {
        timeout: 25000,
        maxBuffer: 20 * 1024 * 1024,
        encoding: "utf8",
        env: { PATH: "/usr/bin:/bin" },
      },
      (error, output) => {
        if (error) return reject(new Error("unavailable"));
        try {
          resolve(JSON.parse(output));
        } catch {
          reject(new Error("unavailable"));
        }
      },
    );
    child.stdin.on("error", () => reject(new Error("unavailable")));
    child.stdin.end(JSON.stringify(request));
  });
}

// Optional, explicitly configured, local summaries made from desktop mail clients.
// The browser cannot select a file path or supply a mailbox identity.
const digestSchema = z.object({
  email: z.string().email(),
  updated: z.string().datetime(),
  messages: z
    .array(
      z.object({
        id: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
        subject: z.string().trim().min(1).max(1024),
        from: z.string().max(512),
        receivedAt: z.string().datetime().or(z.literal("")),
        body: z.string().max(4000),
      }),
    )
    .max(200),
});
function readDigest(file, email) {
  if (!file || !isAbsolute(file) || !email) return;
  try {
    if (statSync(file).size > 2000000) return;
    const digest = digestSchema.parse(JSON.parse(readFileSync(file, "utf8")));
    if (digest.email.toLowerCase() === email) return digest;
  } catch {
    /* An incomplete or invalid file is never imported. */
  }
}

export function outlookBridge(server) {
  if (server.config.mode !== "development" || server.config.isPreview) return;
  const env = loadEnv(server.config.mode, server.config.root, "OFFERFLOW_MAIL");
  const target = env.OFFERFLOW_MAILBOX?.trim().toLowerCase() || "";
  const email = z.string().email().max(254).safeParse(target).success
    ? target
    : "";
  const status = { email, configured: !!email };
  const domestic = env.OFFERFLOW_MAIL_GUOPIN?.trim().toLowerCase() || "";
  const guopinEmail =
    domestic.endsWith("@163.com") &&
    z.string().email().max(254).safeParse(domestic).success
      ? domestic
      : "";
  function guopinDigest() {
    const data = readDigest(env.OFFERFLOW_MAIL_GUOPIN_DIGEST, guopinEmail);
    if (data?.messages.every((m) => m.subject.startsWith("【国聘】")))
      return data;
  }
  let busy = false;
  server.middlewares.use(async (req, res, next) => {
    if (req.url.split("?")[0] !== "/__outlook") return next();
    const send = (code, data) => {
      res.writeHead(code, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "Cross-Origin-Resource-Policy": "same-origin",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(JSON.stringify(data));
    };
    const { host, origin } = req.headers;
    if (
      req.method !== "POST" ||
      req.headers["x-offerflow"] !== "1" ||
      req.headers["sec-fetch-site"] !== "same-origin" ||
      req.socket.remoteAddress !== "127.0.0.1" ||
      ![5173, 5174].includes(req.socket.localPort) ||
      host !== "127.0.0.1:" + req.socket.localPort ||
      origin !== "http://" + host
    )
      return send(403, { error: "仅可从本机 OfferBloom 访问邮箱。" });
    let action;
    try {
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 128) return send(413, { error: "请求过长。" });
      }
      const data = JSON.parse(body);
      if (Object.keys(data).length === 1) action = data.action;
    } catch {}
    if (action === "guopin") {
      const data = guopinDigest();
      if (!data)
        return send(404, { error: "国聘摘要缺失、格式有误或邮箱不匹配。" });
      return send(200, { ...data, email: guopinEmail });
    }
    if (action === "status" || action === "digest") {
      const data = readDigest(env.OFFERFLOW_MAIL_DIGEST, email);
      if (action === "status") {
        const info = { ...status };
        if (data)
          info.digest = { updated: data.updated, count: data.messages.length };
        if (guopinEmail) {
          const file = guopinDigest();
          info.guopin = {
            email: guopinEmail,
            updated: file?.updated ?? null,
            count: file?.messages.length ?? null,
          };
        }
        return send(200, info);
      }
      if (!data)
        return send(404, { error: "未找到与求职邮箱匹配的本地摘要。" });
      return send(200, { ...status, messages: data.messages });
    }
    if (action !== "sync") return send(400, { error: "无效的邮箱操作。" });
    if (!email)
      return send(409, {
        error: "请在本机 .env.local 设置 OFFERFLOW_MAILBOX 后重启 OfferBloom。",
      });
    if (busy) return send(409, { error: "正在读取 Outlook，请稍后再试。" });
    const unavailable = (code) =>
      send(503, {
        error:
          (Object.hasOwn(errors, code) ? errors[code] : errors.unavailable) +
          " 也可导入 EML 或粘贴邮件。",
      });
    busy = true;
    try {
      const until = Date.now();
      const since = until - 30 * 86400000;
      const data = await readOutlook({ email, since, until, limit });
      if (data.error) return unavailable(data.error);
      const result = resultSchema.parse(data);
      if (result.email !== email) return unavailable("account");
      const messages = result.messages.filter((message) => {
        const at = Date.parse(message.receivedAt);
        return (
          at >= since && at <= until && extractMailActions(message).length > 0
        );
      });
      return send(200, { ...status, messages, truncated: result.truncated });
    } catch {
      return unavailable("unavailable");
    } finally {
      busy = false;
    }
  });
}
