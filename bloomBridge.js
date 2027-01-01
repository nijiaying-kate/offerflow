import { readFileSync, statSync } from "node:fs";
import { loadEnv } from "vite";
import { careerRows } from "./bloomOrders.js";

export function bloomBridge(server) {
  const file = loadEnv(
    server.config.mode,
    server.config.root,
    "BLOOM_CAREER_FILE",
  ).BLOOM_CAREER_FILE;
  server.middlewares.use((req, res, next) => {
    const path = req.url.split("?")[0];
    if (path === "/__bloom_career") {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      res.setHeader("Content-Type", "application/json");
      if (
        req.method !== "POST" ||
        ![5173, 5174].includes(req.socket.localPort) ||
        req.headers.host !== "127.0.0.1:" + req.socket.localPort ||
        req.headers.origin !== "http://" + req.headers.host ||
        req.headers["sec-fetch-site"] !== "same-origin" ||
        req.socket.remoteAddress !== "127.0.0.1"
      )
        return res.writeHead(403).end("{}");
      try {
        if (!file) return res.writeHead(404).end("{}");
        const updated = statSync(file).mtimeMs;
        const rows = careerRows(JSON.parse(readFileSync(file, "utf8")));
        return res.end(JSON.stringify({ updated, rows }));
      } catch {
        return res.writeHead(503).end("{}");
      }
    }
    next();
  });
}
