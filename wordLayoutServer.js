import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { updatePackage, validateEdits } from "./src/wordPackage.js";
import { renderWordPdf } from "./officeRender.js";

// Only a local browser with a registered original can request conversion.
// No filenames, paths, executable options or arbitrary archives from requests.
function approvedProfile(digest) {
  try {
    const local = JSON.parse(
      readFileSync(
        new URL("./config/word-layout.json", import.meta.url),
        "utf8",
      ),
    );
    if (
      /^[a-f0-9]{64}$/.test(digest) &&
      ["latin", "cjk"].includes(local[digest])
    )
      return local[digest];
  } catch {
    /* No local templates installed. */
  }
}
let running = 0;
export async function wordLayoutServer(req, res) {
  const host = req.headers.host;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const fail = (code) => {
    res.statusCode = code;
    res.end();
  };
  if (
    req.method !== "POST" ||
    !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
      req.socket.remoteAddress,
    ) ||
    !/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host) ||
    req.headers.origin !== "http://" + host ||
    req.headers["x-offerflow-layout"] !== "1" ||
    req.headers["content-type"] !== "application/json"
  )
    return fail(403);
  let data, profile, original;
  try {
    let length = 0;
    const chunks = [];
    for await (const chunk of req) {
      length += chunk.length;
      if (length > 12000000) return fail(413);
      chunks.push(chunk);
    }
    data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    profile = typeof data.digest === "string" && approvedProfile(data.digest);
    if (!profile) return fail(403);
    if (data.probe === true) {
      res.statusCode = 204;
      res.end();
      return;
    }
    if (typeof data.source !== "string") return fail(400);
    original = Buffer.from(data.source, "base64");
    if (createHash("sha256").update(original).digest("hex") !== data.digest)
      return fail(403);
    validateEdits(data.changes);
  } catch {
    return fail(400);
  }
  if (running >= 2) return fail(429);
  running++;
  try {
    const result = await renderWordPdf(
      await updatePackage(original, data.changes),
      profile,
    );
    res.setHeader("Content-Type", "application/pdf");
    res.end(result);
  } catch {
    fail(422);
  } finally {
    running--;
  }
}
