import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { afterEach, expect, test, vi } from "vitest";
import { gmailHandler } from "../gmailBridge.js";

const email = "applicant@example.org";
const scope = "https://www.googleapis.com/auth/gmail.readonly";
const client = {
  client_id: "example.apps.googleusercontent.com",
  client_secret: "example-client-secret",
};
const token = {
  access_token: "sample-access",
  refresh_token: "sample-refresh",
  scope,
  expires_in: 3600,
};
const encode = (text) => Buffer.from(text).toString("base64url");
const cleanups = [];
afterEach(() => {
  for (const f of cleanups.splice(0)) f();
  vi.useRealTimers();
});

function response() {
  return {
    headers: {},
    status: 200,
    setHeader(key, value) {
      this.headers[key] = value;
    },
    writeHead(code) {
      this.status = code;
      return this;
    },
    end(body) {
      this.body = body;
    },
  };
}

// Neither the loopback listener nor Google is contacted.
function setup(config = {}) {
  let callback, cookie, auth;
  const send = vi.fn();
  const closed = vi.fn();
  const handler = gmailHandler(email, {
    client: () => client,
    send,
    createCallback: (fn) => {
      callback = fn;
      return {
        once() {},
        listen(port, host, ready) {
          expect([port, host]).toEqual([0, "127.0.0.1"]);
          ready();
        },
        close: closed,
        address: () => ({ port: 34567 }),
      };
    },
    ...config,
  });
  cleanups.push(handler.close);
  async function post(action, headers = {}, port = 5174) {
    const req = Object.assign(Readable.from([JSON.stringify({ action })]), {
      url: "/__gmail",
      method: "POST",
      socket: { remoteAddress: "127.0.0.1", localPort: port },
      headers: {
        host: "127.0.0.1:" + port,
        origin: "http://127.0.0.1:" + port,
        "sec-fetch-site": "same-origin",
        "x-offerflow": "1",
        cookie,
        ...headers,
      },
    });
    const res = response();
    await handler(req, res);
    if (res.headers["Set-Cookie"]) cookie = res.headers["Set-Cookie"].split(";")[0];
    expect(res.headers["Cache-Control"]).toBe("no-store");
    for (const value of [client.client_secret, token.access_token, token.refresh_token, "sample-code"])
      expect(res.body).not.toContain(value);
    const result = JSON.parse(res.body);
    if (result.url) auth = new URL(result.url);
    return { ...result, status: res.status };
  }
  async function consent(params = {}) {
    const res = response();
    const state = auth.searchParams.get("state");
    await callback(
      {
        method: "GET",
        headers: { host: "127.0.0.1:34567" },
        url: "/?" + new URLSearchParams({ state, code: "sample-code", ...params }),
      },
      res,
    );
    return res;
  }
  async function link(address = email, grant = token) {
    await post("connect");
    send
      .mockResolvedValueOnce(Response.json(grant))
      .mockResolvedValueOnce(Response.json({ emailAddress: address }));
    return consent();
  }
  return { post, consent, link, send, closed };
}

test("requires local origin, custom header, fixed port and explicit setup", async () => {
  const { post, send } = setup({ client: () => null });
  expect(await post("status", {}, 5173)).toMatchObject({
    configured: false,
    connected: false,
    pending: false,
    email,
  });
  expect(await post("connect")).toMatchObject({ status: 409 });
  expect(await post("status", {}, 5178)).toEqual({ status: 403 });
  for (const headers of [
    { origin: "https://example.org" },
    { "x-offerflow": undefined },
    { "sec-fetch-site": "same-site" },
    { host: "localhost:5174" },
  ])
    expect(await post("sync", headers)).toEqual({ status: 403 });
  expect(send).not.toHaveBeenCalled();
});

test("exchanges a valid one-time state and S256 PKCE, reads two bounded pages and no attachments", async () => {
  const { post, consent, send, closed } = setup();
  const start = await post("connect");
  expect(start).toMatchObject({ pending: true, connected: false, configured: true });
  const auth = new URL(start.url);
  expect(auth.origin).toBe("https://accounts.google.com");
  expect(Object.fromEntries(auth.searchParams)).toMatchObject({
    scope,
    login_hint: email,
    code_challenge_method: "S256",
    response_type: "code",
    redirect_uri: "http://127.0.0.1:34567",
  });
  expect((await consent({ state: "wrong" })).status).toBe(400);
  expect(send).not.toHaveBeenCalled();
  send
    .mockResolvedValueOnce(Response.json(token))
    .mockResolvedValueOnce(Response.json({ emailAddress: email }));
  expect((await consent()).status).toBe(200);
  expect((await consent()).status).toBe(400);
  expect(closed).toHaveBeenCalledTimes(1);
  const [endpoint, req] = send.mock.calls[0];
  expect(endpoint).toBe("https://oauth2.googleapis.com/token");
  expect(req.method).toBe("POST");
  expect(req.body.get("code")).toBe("sample-code");
  expect(createHash("sha256").update(req.body.get("code_verifier")).digest("base64url")).toBe(
    auth.searchParams.get("code_challenge"),
  );
  expect(await post("status")).toMatchObject({ pending: false, connected: true });
  expect(await post("sync", { cookie: "" })).toMatchObject({ status: 401 });
  const message = (parts) =>
    Response.json({
      internalDate: "1893456000000",
      payload: {
        headers: [
          { name: "Subject", value: "Sample Interview" },
          { name: "From", value: "team@example.org" },
        ],
        mimeType: "multipart/mixed",
        parts,
      },
    });
  const html = {
    mimeType: "text/html",
    body: { data: encode("<style>hidden</style><p>1/2&nbsp;10:00</p><img src='https://example.org'>") },
  };
  send
    .mockResolvedValueOnce(Response.json({ messages: [{ id: "a" }], nextPageToken: "continue" }))
    .mockResolvedValueOnce(
      Response.json({ messages: [{ id: "b" }, { id: "a" }], nextPageToken: "more" }),
    )
    .mockResolvedValueOnce(
      message([html, { mimeType: "text/plain", body: { data: encode("面试时间") } }]),
    )
    .mockResolvedValueOnce(
      message([
        { mimeType: "text/plain", filename: "resume.txt", body: { data: encode("private") } },
        html,
      ]),
    );
  const result = await post("sync");
  expect(result).toMatchObject({
    status: 200,
    truncated: true,
    messages: [
      {
        id: "a",
        subject: "Sample Interview",
        from: "team@example.org",
        receivedAt: "2030-01-01T00:00:00.000Z",
        body: "面试时间",
      },
      { id: "b", body: "1/2 10:00" },
    ],
  });
  expect(send).toHaveBeenCalledTimes(6);
  expect(new URL(send.mock.calls[2][0]).searchParams.get("q")).toContain("newer_than:30d");
  expect(new URL(send.mock.calls[3][0]).searchParams.get("pageToken")).toBe("continue");
  for (const [url, options] of send.mock.calls.slice(1)) {
    expect(new URL(url).origin).toBe("https://gmail.googleapis.com");
    expect(options.method || "GET").toBe("GET");
    expect(options.redirect).toBe("error");
    expect(options.headers.Authorization).toBe("Bearer " + token.access_token);
  }
  expect(await post("disconnect")).toMatchObject({ connected: false });
  expect(await post("sync")).toMatchObject({ status: 401 });
});

test("refuses another mailbox before retrieving any messages", async () => {
  const { link, post, send } = setup();
  expect((await link("different@example.org")).status).toBe(400);
  expect(await post("status")).toMatchObject({
    error: expect.stringContaining("不一致"),
    pending: false,
    connected: false,
  });
  expect(await post("sync")).toMatchObject({ status: 401 });
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[1][0]).toContain("/profile");
});

test("rejects broader grants before reading a profile", async () => {
  const { link, send } = setup();
  expect((await link(email, { ...token, scope: scope + " https://mail.google.com/" })).status).toBe(400);
  expect(send).toHaveBeenCalledTimes(1);
});

test("cancelling pending consent and expiration both invalidate late callbacks", async () => {
  vi.useFakeTimers();
  const { post, consent, send } = setup();
  await post("connect");
  await post("disconnect");
  expect((await consent()).status).toBe(400);
  await post("connect");
  vi.advanceTimersByTime(300001);
  expect(await post("status")).toMatchObject({ pending: false, error: expect.stringContaining("超时") });
  expect((await consent()).status).toBe(400);
  expect(send).not.toHaveBeenCalled();
});

test("checks the account again on refresh and disconnects when Google rejects a token", async () => {
  const { post, link, send } = setup();
  await link(email, { ...token, expires_in: 1 });
  send
    .mockResolvedValueOnce(Response.json(token))
    .mockResolvedValueOnce(Response.json({ emailAddress: email }))
    .mockResolvedValueOnce(new Response("sensitive failure", { status: 401 }));
  const result = await post("sync");
  expect(result.connected).toBe(false);
  expect(result.error).not.toContain("sensitive failure");
  expect(send.mock.calls[2][1].body.get("grant_type")).toBe("refresh_token");
  expect(send.mock.calls[3][0]).toContain("/profile");
});

test("drops results after disconnection during a read", async () => {
  const { post, link, send } = setup();
  await link();
  const started = Promise.withResolvers(),
    release = Promise.withResolvers();
  send.mockImplementationOnce((_url, options) => {
    started.resolve(options.signal);
    return release.promise;
  });
  const reading = post("sync");
  const signal = await started.promise;
  await post("disconnect");
  expect(signal.aborted).toBe(true);
  release.resolve(Response.json({ messages: [{ id: "stale" }] }));
  const result = await reading;
  expect(result.connected).toBe(false);
  expect(result.messages).toBeUndefined();
  expect(send).toHaveBeenCalledTimes(3);
});
