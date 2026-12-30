import { Readable } from "node:stream";
import { afterEach, describe, expect, test, vi } from "vitest";
import { queryWebsite, websiteAnalytics } from "../websiteAnalytics.js";

const config = {
  account: "a".repeat(32),
  tag: "b".repeat(32),
  site: "portfolio.example",
};
const dummy = "test".repeat(8);
const now = Date.parse("2026-01-01T15:17:52Z");
const point = (datetimeHour, visits, count) => ({
  dimensions: { datetimeHour },
  sum: { visits },
  count,
});
const views = (field, label, count) => ({
  dimensions: { [field]: label },
  count,
});
function success(overrides = {}) {
  const group = {
    series: [],
    paths: [],
    sources: [],
    countries: [],
    devices: [],
    ...overrides,
  };
  return Response.json({ data: { viewer: { accounts: [group] } } });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Cloudflare Web Analytics", () => {
  test("uses the configured account, site and host and groups at Japan midnight", async () => {
    const send = vi.fn(async () =>
      success({
        series: [
          point("2026-01-01T15:00:00Z", 1, 3),
          point("2026-01-01T14:00:00Z", 2, 4),
          point("2026-01-01T13:00:00Z", 1, 5),
        ],
      }),
    );
    const result = await queryWebsite(config, dummy, 7, now, send);
    const [url, req] = send.mock.calls[0];
    expect(url).toBe("https://api.cloudflare.com/client/v4/graphql");
    expect(req).toMatchObject({
      method: "POST",
      redirect: "error",
      headers: { Authorization: "Bearer " + dummy },
    });
    const { query, variables } = JSON.parse(req.body);
    expect(variables.accountTag).toBe(config.account);
    expect(variables.filter).toMatchObject({
      siteTag: config.tag,
      requestHost: config.site,
      datetime_geq: "2025-12-26T15:00:00Z",
      datetime_leq: "2026-01-01T15:17:52Z",
    });
    expect(query).toContain("rumPageloadEventsAdaptiveGroups");
    expect(query).not.toContain("httpRequests");
    expect(req.body).not.toContain(dummy);
    expect(result.daily).toHaveLength(7);
    expect(result.daily[0]).toEqual({
      date: "2025-12-27",
      visits: 0,
      views: 0,
    });
    expect(result.daily.slice(-2)).toEqual([
      { date: "2026-01-01", visits: 3, views: 9 },
      { date: "2026-01-02", visits: 1, views: 3 },
    ]);
  });

  test("retains exact paths, removes queries and fragments and ranks referral visits separately from views", async () => {
    const send = async () =>
      success({
        paths: [
          views("requestPath", "/resume?private=1", 2),
          views("requestPath", "/resume#private", 3),
          views("requestPath", "/resume/", 1),
          views("requestPath", "/other", 4),
        ],
        sources: [
          {
            dimensions: { refererHost: "network.example?private" },
            sum: { visits: 2 },
            count: 9,
          },
        ],
        countries: [views("countryName", "JP", 10)],
        devices: [views("deviceType", "desktop", 10)],
      });
    const result = await queryWebsite(config, dummy, 1, now, send);
    expect(result.paths).toEqual([
      { label: "/resume", value: 5 },
      { label: "/other", value: 4 },
      { label: "/resume/", value: 1 },
    ]);
    expect(result.sources).toEqual([{ label: "network.example", value: 2 }]);
    expect(result.countries).toEqual([{ label: "JP", value: 10 }]);
    expect(result.devices).toEqual([{ label: "desktop", value: 10 }]);
    const text = JSON.stringify(result);
    for (const internal of ["private", config.tag, config.account, dummy])
      expect(text).not.toContain(internal);
  });

  test.each([
    [401, {}, "auth"],
    [403, {}, "auth"],
    [429, {}, "limit"],
    [502, {}, "unavailable"],
    [200, { errors: [{ message: "Permission denied" }] }, "auth"],
    [200, { errors: [{ message: "Temporary error" }] }, "unavailable"],
    [200, { data: { viewer: { accounts: [] } } }, "auth"],
  ])(
    "maps HTTP %s and GraphQL failures to %j safely",
    async (status, body, code) => {
      await expect(
        queryWebsite(config, dummy, 7, now, async () =>
          Response.json(body, { status }),
        ),
      ).rejects.toMatchObject({ code });
    },
  );

  test("rejects invalid metrics or timestamps instead of reporting no traffic", async () => {
    for (const row of [
      point("2026-01-01T15:00:00Z", -1, 2),
      point("2026-01-01T14:00:00Z", 1, 1),
    ]) {
      await expect(
        queryWebsite(config, dummy, 1, now, async () =>
          success({ series: [row] }),
        ),
      ).rejects.toMatchObject({ code: "unavailable" });
    }
  });
});

const host = "127.0.0.1:5174";
async function invoke(handler, payload, options = {}) {
  const req = Readable.from([
    typeof payload === "string" ? payload : JSON.stringify(payload),
  ]);
  req.method = options.method || "POST";
  req.socket = { remoteAddress: options.address || "127.0.0.1" };
  req.headers = {
    host,
    origin: "http://" + host,
    "x-offerflow": "website",
    "content-type": "application/json",
    "sec-fetch-site": "same-origin",
    ...options.headers,
  };
  const headers = {};
  const res = {
    setHeader(k, v) {
      headers[k] = v;
    },
    end(text) {
      this.body = JSON.parse(text);
    },
  };
  await handler(req, res);
  return { status: res.statusCode, body: res.body, headers };
}

function service(send) {
  const getConfig = vi.fn(async () => config);
  const vault = vi.fn(async () => dummy);
  const queryData = vi.fn((c, token, days) =>
    queryWebsite(c, token, days, Date.now(), send),
  );
  return {
    handler: websiteAnalytics({ getConfig, vault, queryData }),
    vault,
    getConfig,
    queryData,
  };
}

describe("Local analytics endpoint", () => {
  test("blocks non-loopback, cross-origin and malformed requests before reading configuration or credentials", async () => {
    const { handler, vault, getConfig } = service(vi.fn());
    for (const options of [
      { address: "192.0.2.1" },
      { method: "GET" },
      { headers: { origin: "https://external.example" } },
      {
        headers: {
          host: "external.example",
          origin: "http://external.example",
        },
      },
      { headers: { "x-offerflow": "" } },
      { headers: { "sec-fetch-site": "cross-site" } },
      { headers: { "content-type": "text/plain" } },
    ])
      expect((await invoke(handler, { setup: true }, options)).status).toBe(
        403,
      );
    for (const payload of [
      "{",
      { days: 2 },
      { days: 7, site: "another.example" },
      { setup: true, days: 7 },
      { setup: "true" },
    ]) {
      expect((await invoke(handler, payload)).status).toBe(400);
    }
    expect((await invoke(handler, "x".repeat(101))).status).toBe(413);
    expect(getConfig).not.toHaveBeenCalled();
    expect(vault).not.toHaveBeenCalled();
  });

  test("validates access before saving and returns neither credential nor upstream error text", async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ errors: [{ message: "Forbidden " + dummy }] }),
      )
      .mockResolvedValueOnce(success());
    const { handler, vault } = service(send);
    const error = await invoke(handler, { setup: true });
    expect(error.body.code).toBe("auth");
    expect(JSON.stringify(error.body)).not.toContain(dummy);
    expect(vault.mock.calls).toEqual([["prompt", config.site]]);
    const result = await invoke(handler, { setup: true });
    expect(vault).toHaveBeenLastCalledWith("save", config.site, dummy);
    expect(result.body).toEqual({ ok: true });
    expect(result.headers).toMatchObject({
      "Cache-Control": "no-store",
      "Cross-Origin-Resource-Policy": "same-origin",
    });
  });

  test("reuses fresh data, marks a failed refresh stale and never shares a fallback across periods or after denied access", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(now);
    const send = vi
      .fn()
      .mockResolvedValueOnce(success())
      .mockRejectedValueOnce(Error(dummy))
      .mockImplementation(async () => Response.json({}, { status: 429 }));
    const { handler, vault } = service(send);
    const initial = await invoke(handler, { days: 7 });
    expect(initial.body.stale).toBe(false);
    expect((await invoke(handler, { days: 7 })).body).toEqual(initial.body);
    expect(vault.mock.calls).toEqual([["read", config.site]]);
    clock.mockReturnValue(now + 5 * 60000);
    const cached = await invoke(handler, { days: 7 });
    expect(cached.body).toMatchObject({
      ...initial.body,
      stale: true,
      warning: expect.any(String),
    });
    expect(JSON.stringify(cached.body)).not.toContain(dummy);
    expect((await invoke(handler, { days: 30 })).body.code).toBe("limit");
    send.mockImplementation(async () => Response.json({}, { status: 403 }));
    expect((await invoke(handler, { days: 7 })).body.code).toBe("auth");
    send.mockRejectedValueOnce(Error("offline"));
    expect((await invoke(handler, { days: 7 })).body.code).toBe("unavailable");
  });

  test("a denied week takes priority over a temporary failure in another week", async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce(Response.json({}, { status: 429 }))
      .mockResolvedValueOnce(Response.json({}, { status: 403 }))
      .mockImplementation(async () => success());
    const { handler } = service(send);
    const result = await invoke(handler, { days: 30 });
    expect(result.body.code).toBe("auth");
    expect(result.body.daily).toBeUndefined();
  });
});

test("month report joins disjoint weeks and merges the same paths across windows", async () => {
  const periods = [];
  const send = async (_, req) => {
    const f = JSON.parse(req.body).variables.filter;
    periods.push([Date.parse(f.datetime_geq), Date.parse(f.datetime_leq)]);
    return success({
      series: [point(f.datetime_geq, 1, 2)],
      paths: [views("requestPath", "/resume/", 2)],
    });
  };
  const result = await queryWebsite(config, dummy, 30, now, send);
  expect(periods).toHaveLength(5);
  expect(periods[0][1]).toBe(now);
  expect(periods.at(-1)[0]).toBe(Date.parse("2025-12-03T15:00:00Z"));
  for (let i = 1; i < periods.length; i++) {
    expect(periods[i][1] + 1000).toBe(periods[i - 1][0]);
    expect(periods[i][1] - periods[i][0]).toBeLessThan(7 * 86400000);
  }
  expect(result.daily.filter((d) => d.views > 0)).toHaveLength(5);
  expect(result.paths).toEqual([{ label: "/resume/", value: 10 }]);
});

test("days before collection are missing, measured quiet days are zero", async () => {
  const send = vi.fn(async () =>
    success({ series: [point("2026-01-01T15:00:00Z", 2, 2)] }),
  );
  const result = await queryWebsite(
    { ...config, trackingSince: "2026-01-01" },
    dummy,
    30,
    now,
    send,
  );
  expect(send).toHaveBeenCalledTimes(1);
  expect(
    JSON.parse(send.mock.calls[0][1].body).variables.filter.datetime_geq,
  ).toEqual("2025-12-31T15:00:00Z");
  expect(result.daily.slice(-3)).toEqual([
    { date: "2025-12-31", visits: null, views: null },
    { date: "2026-01-01", visits: 0, views: 0 },
    { date: "2026-01-02", visits: 2, views: 2 },
  ]);
});
