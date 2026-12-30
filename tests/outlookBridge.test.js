import { Readable } from "node:stream";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { beforeEach, expect, it, vi } from "vitest";
import { execFile } from "node:child_process";
import { loadEnv } from "vite";
import { outlookBridge } from "../outlookBridge.js";

// Synthetic Outlook and synthetic local configuration only.
vi.mock("node:child_process", () => ({ execFile: vi.fn() }));
vi.mock("vite", () => ({ loadEnv: vi.fn() }));
const email = "applicant@example.org";
beforeEach(() => {
  vi.resetAllMocks();
  loadEnv.mockReturnValue({ OFFERFLOW_MAILBOX: email });
});

function bridge(mode = "development") {
  const use = vi.fn();
  outlookBridge({ config: { mode, root: "." }, middlewares: { use } });
  return use.mock.calls[0]?.[0];
}
async function call(handler, action, overrides = {}) {
  const req = Object.assign(Readable.from([JSON.stringify({ action })]), {
    url: "/__outlook",
    method: "POST",
    headers: {
      host: "127.0.0.1:5174",
      origin: "http://127.0.0.1:5174",
      "x-offerflow": "1",
      "sec-fetch-site": "same-origin",
    },
    socket: { remoteAddress: "127.0.0.1", localPort: 5174 },
  });
  Object.assign(req.headers, overrides);
  const res = { writeHead: vi.fn(), end: vi.fn() };
  await handler(req, res);
  const [code, headers] = res.writeHead.mock.calls[0];
  expect(headers["Cache-Control"]).toBe("no-store");
  return { code, data: JSON.parse(res.end.mock.calls[0][0]) };
}

it("limits status and sync to same-origin loopback development and explicit actions", async () => {
  expect(bridge("production")).toBeUndefined();
  const api = bridge();
  expect((await call(api, "status")).data).toEqual({ email, configured: true });
  for (const headers of [
    { origin: "https://example.org" },
    { "x-offerflow": undefined },
    { "sec-fetch-site": "cross-site" },
    { host: "127.0.0.1:5173" },
  ])
    expect((await call(api, "sync", headers)).code).toBe(403);
  expect((await call(api, "other")).code).toBe(400);
  expect((await call(api, "x".repeat(150))).code).toBe(413);
  loadEnv.mockReturnValue({});
  expect((await call(bridge(), "sync")).code).toBe(409);
  expect(execFile).not.toHaveBeenCalled();
});

function mockRead(read) {
  execFile.mockImplementation((_, args, options, done) => ({
    stdin: {
      on: vi.fn(),
      end: (input) => done(null, JSON.stringify(read(JSON.parse(input)))),
    },
  }));
}
it("returns only job-related messages from the requested account and window", async () => {
  const base = {
    id: "5-301",
    subject: "Interview invitation",
    body: "Interview on January 8",
    from: "Example",
  };
  mockRead(({ since, until, limit }) => {
    expect(limit).toBe(100);
    expect(until - since).toBe(30 * 86400000);
    const msg = { ...base, receivedAt: new Date(until - 1000).toISOString() };
    return {
      email,
      truncated: true,
      messages: [
        { ...msg, headers: "not returned" },
        { ...msg, id: "6-301", subject: "Lunch", body: "Thursday" },
        {
          ...msg,
          id: "7-301",
          receivedAt: new Date(since - 1000).toISOString(),
        },
      ],
    };
  });
  const { code, data } = await call(bridge(), "sync");
  expect(code).toBe(200);
  expect(data.truncated).toBe(true);
  expect(data.messages).toEqual([{ ...base, receivedAt: expect.any(String) }]);
  expect(execFile.mock.calls[0][1].join(" ")).not.toContain(email);
});
it("fails closed on mailbox mismatch or unsupported Outlook without exposing helper output", async () => {
  for (const result of [
    { email: "elsewhere@example.org", truncated: false, messages: [] },
    { error: "private failure details" },
    { error: "denied" },
  ]) {
    mockRead(() => result);
    const { code, data } = await call(bridge(), "sync");
    expect(code).toBe(503);
    expect(data.error).toMatch(/EML/);
    expect(JSON.stringify(data)).not.toMatch(/elsewhere|private failure/);
  }
});

// Run the pure JXA selection code with a fake dictionary, without launching an app.
const readInbox = runInNewContext(
  readFileSync(new URL("../outlookReader.jxa", import.meta.url), "utf8") +
    "\nreadInbox",
);
it("selects the newest in-range message before reading plain text and rejects another account", () => {
  const read = vi.fn(() => "Interview");
  const account = { emailAddress: () => email, inbox: () => inbox };
  const other = { emailAddress: () => "other@example.org" };
  const request = { email, since: 100, until: 500, limit: 1 };
  const refs = [10, 120, 450, 250, 700].map((t) => ({
    id: () => t,
    account: () => account,
    timeReceived: () => new Date(t),
    sender: () => ({ name: "Example" }),
    subject: () => "Interview",
    plainTextContent: read,
  }));
  const query = () => refs;
  query.timeReceived = () => refs.map((ref) => ref.timeReceived());
  const inbox = {
    account: () => account,
    messages: { whose: vi.fn(() => query) },
  };
  const outlook = { imapAccounts: { whose: vi.fn(() => () => [account]) } };
  const result = readInbox(outlook, request);
  expect(outlook.imapAccounts.whose).toHaveBeenCalledWith({
    emailAddress: email,
  });
  expect(
    inbox.messages.whose.mock.calls[0][0].timeReceived._greaterThanEquals.getTime(),
  ).toBe(100);
  expect(result.truncated).toBe(true);
  expect(result.messages.map((m) => m.id)).toEqual(["450-450"]);
  expect(read).toHaveBeenCalledTimes(1);
  refs[2].account = () => other;
  expect(readInbox(outlook, request).error).toBe("account");
  inbox.account = () => other;
  expect(readInbox(outlook, request).error).toBe("account");
  expect(read).toHaveBeenCalledTimes(1);
});

it("separates a checked empty NetEase inbox from invalid or unrelated files", async () => {
  const { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } =
    await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "guopin-test-"));
  const path = join(dir, "test.json");
  const account = "example-applicant@163.com",
    updated = "2027-01-01T00:00:00.000Z";
  loadEnv.mockReturnValue({
    OFFERFLOW_MAILBOX: email,
    OFFERFLOW_MAIL_GUOPIN: account,
    OFFERFLOW_MAIL_GUOPIN_DIGEST: path,
  });
  const api = bridge();
  const write = (email, messages) =>
    writeFileSync(path, JSON.stringify({ email, updated, messages }));
  try {
    write(account, []);
    expect((await call(api, "status")).data).toEqual({
      email,
      configured: true,
      guopin: { email: account, count: 0, updated },
    });
    const msg = {
      id: "a1",
      from: "Example",
      subject: "【国聘】笔试通知",
      receivedAt: updated,
      body: "笔试待确认",
    };
    write(account, [msg]);
    expect((await call(api, "guopin")).data.messages).toEqual([msg]);
    expect((await call(api, "digest")).code).toBe(404);
    expect(
      (await call(api, "guopin", { origin: "https://example.org" })).code,
    ).toBe(403);
    write(account, [{ ...msg, subject: "Unrelated" }]);
    expect((await call(api, "guopin")).code).toBe(404);
    write("different@163.com", [msg]);
    expect((await call(api, "guopin")).code).toBe(404);
    expect((await call(api, "status")).data.guopin.updated).toBeNull();
    expect(execFile).not.toHaveBeenCalled();
  } finally {
    unlinkSync(path);
    rmdirSync(dir);
  }
});
