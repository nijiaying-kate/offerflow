// Parse Outlook .eml exports in memory. Keep bytes intact until each MIME
// part's own transfer encoding and character set are known.
function decode(raw, charset = "utf-8", encoding = "") {
  if (/^(?:base64|b)$/i.test(encoding)) {
    try {
      raw = atob(raw.replace(/\s/g, ""));
    } catch {
      throw Error("邮件的 Base64 编码不完整，请重新导出 .eml 文件。");
    }
  } else if (/^(?:quoted-printable|q)$/i.test(encoding)) {
    raw = raw
      .replace(/=\n/g, "")
      .replace(/=([\da-f]{2})/gi, (_, hex) =>
        String.fromCharCode(parseInt(hex, 16)),
      );
  }
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    throw Error("无法识别邮件字符集，请改用粘贴正文。");
  }
}

function decodeHeader(value = "") {
  return decode(value)
    .replace(/\?=\s+(?==\?[^?\s]+\?[bq]\?)/gi, "?=")
    .replace(/=\?([^?\s]+)\?([bq])\?([^?]*)\?=/gi, (_, charset, enc, word) =>
      decode(/q/i.test(enc) ? word.replaceAll("_", " ") : word, charset, enc),
    )
    .trim();
}

// Convert inert strings directly to text. No DOM, images, scripts or URL loads.
export function htmlText(html) {
  const entities = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
    colon: ":",
  };
  const pieces = [];
  let hidden = "",
    start = 0;
  const tag = /<(!--|\/?[a-z][\w:-]*|!doctype)/gi;
  for (let match; (match = tag.exec(html));) {
    if (!hidden) pieces.push(html.slice(start, match.index));
    const name = match[1].toLowerCase();
    if (name === "!--") {
      const end = html.indexOf("-->", tag.lastIndex);
      tag.lastIndex = end === -1 ? html.length : end + 3;
    } else {
      let quote = "";
      while (tag.lastIndex < html.length) {
        const ch = html[tag.lastIndex++];
        if (quote) {
          if (ch === quote) quote = "";
        } else if (ch === '"' || ch === "'") quote = ch;
        else if (ch === ">") break;
      }
      if (hidden) {
        if (name === "/" + hidden) hidden = "";
      } else if (["head", "script", "style", "template"].includes(name))
        hidden = name;
      else if (/^\/?(?:p|br|div|li|tr|h[1-6])$/.test(name)) pieces.push("\n");
      else if (/^\/(td|th)$/.test(name)) pieces.push(" ");
    }
    start = tag.lastIndex;
  }
  if (!hidden) pieces.push(html.slice(start));
  return pieces
    .join("")
    .replace(/&(#x[\da-f]{1,6}|#\d{1,7}|[a-z]+);/gi, (original, token) => {
      if (token[0] !== "#")
        return Object.hasOwn(entities, token) ? entities[token] : original;
      const n = /^#x/i.test(token)
        ? parseInt(token.slice(2), 16)
        : Number(token.slice(1));
      return n <= 0x10ffff ? String.fromCodePoint(n) : original;
    })
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ \n]+/g, "\n");
}

function splitPart(raw) {
  if (raw.startsWith("\n")) return { headers: {}, content: raw.slice(1) };
  const end = raw.indexOf("\n\n");
  if (end < 0 || end > 262144)
    throw Error("邮件格式无效，请选择 .eml 原始邮件。");
  const headers = Object.create(null);
  for (const line of raw
    .slice(0, end)
    .replace(/\n[ \t]+/g, " ")
    .split("\n")) {
    const i = line.indexOf(":");
    if (i > 0)
      headers[line.slice(0, i).toLowerCase()] = line.slice(i + 1).trim();
  }
  return { headers, content: raw.slice(end + 2) };
}

// Match complete delimiter lines even when nested boundaries share a prefix.
function* children(content, boundary) {
  const marker = "--" + boundary;
  let start;
  for (const line of content.matchAll(/^--[^\n]*$/gm)) {
    const value = line[0].trimEnd();
    if (value !== marker && value !== marker + "--") continue;
    if (start !== undefined) yield splitPart(content.slice(start, line.index));
    if (value !== marker) return;
    start = line.index + line[0].length + 1;
  }
  if (start !== undefined) yield splitPart(content.slice(start));
}

function bodyOf({ headers, content }, depth = 0) {
  const type = headers["content-type"] || "text/plain";
  if (
    /^attachment\b|;\s*filename\*?\s*=/i.test(headers["content-disposition"]) ||
    /;\s*name\*?\s*=/i.test(type)
  )
    return;
  if (/^multipart\//i.test(type)) {
    const boundary = type.match(
      /;\s*boundary\s*=\s*(?:"([^"\n]+)"|([^;\s]+))/i,
    );
    if (!boundary || depth >= 12) return;
    let fallback;
    for (const part of children(content, boundary[1] || boundary[2])) {
      const child = bodyOf(part, depth + 1);
      if (child?.plain) return child;
      fallback ||= child;
    }
    return fallback;
  }
  const mime = type.split(";")[0].trim().toLowerCase();
  if (!["text/plain", "text/html"].includes(mime)) return;
  const charset = type.match(/;\s*charset\s*=\s*["']?([\w.-]+)/i)?.[1];
  const text = decode(content, charset, headers["content-transfer-encoding"]);
  const plain = mime === "text/plain";
  const body = (plain ? text : htmlText(text)).replace(/\r\n?/g, "\n").trim();
  if (body) return { plain, body };
}

export function parseEml(bytes) {
  if (bytes.length > 15 * 1024 * 1024)
    throw Error("邮件超过 15 MB，请改用粘贴正文。");
  let raw = "";
  for (let i = 0; i < bytes.length; i += 32768)
    raw += String.fromCharCode(...bytes.subarray(i, i + 32768));
  const part = splitPart(
    raw.replace(/^\xef\xbb\xbf/, "").replace(/\r\n?/g, "\n"),
  );
  const { headers } = part;
  if (
    ![
      "subject",
      "from",
      "date",
      "message-id",
      "mime-version",
      "content-type",
    ].some((key) => headers[key])
  )
    throw Error("未识别到邮件头，请选择 .eml 原始邮件。");
  const body = bodyOf(part)?.body;
  if (!body) throw Error("未读取到邮件正文，请粘贴正文，附件需单独核对。");
  const date = Date.parse(headers.date);
  return {
    subject: decodeHeader(headers.subject),
    from: decodeHeader(headers.from),
    receivedAt: Number.isFinite(date) ? new Date(date).toISOString() : "",
    body,
  };
}
