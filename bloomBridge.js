import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Only the static shell, with a loopback Host. Never serve a planner data directory.
export function bloomBridge(server) {
  const shell = resolve(server.config.root, "../life-in-bloom/index.html");
  server.middlewares.use((req, res, next) => {
    const path = req.url.split("?")[0];
    if (path !== "/bloom/" && path !== "/__bloom_status") return next();
    if (
      !["GET", "HEAD"].includes(req.method) ||
      !/^127\.0\.0\.1:\d+$/.test(req.headers.host || "")
    )
      return res.writeHead(403).end();
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    let html;
    try {
      html = readFileSync(shell, "utf8");
    } catch {
      html = "";
    }
    const available = html.includes('name="bloom-bridge" content="1"');
    if (path === "/__bloom_status") {
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ available }));
    }
    if (!available)
      return res
        .writeHead(404)
        .end("Install or update Life in Bloom beside OfferFlow.");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(html);
  });
}
