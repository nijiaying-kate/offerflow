import { test, expect } from "@playwright/test";

function report(days) {
  return {
    site: "portfolio.example",
    days,
    fetchedAt: "2026-01-30T03:00:00Z",
    stale: false,
    daily: Array.from({ length: days }, (_, i) => ({
      date: new Date(Date.UTC(2026, 0, 31 - days + i))
        .toISOString()
        .slice(0, 10),
      visits: 1,
      views: 2,
    })),
    paths: [{ label: "/resume/?hidden=1", value: days * 2 }],
    sources: [{ label: "network.example", value: days }],
    countries: [{ label: "JP", value: days * 2 }],
    devices: [{ label: "desktop", value: days * 2 }],
  };
}

test("website totals, breakdowns and ranges work on desktop and mobile", async ({
  page,
}) => {
  await page.route("**/_websiteAnalytics", (route) => {
    const req = route.request();
    expect(req.method()).toBe("POST");
    expect(req.headers()["x-offerflow"]).toBe("website");
    return route.fulfill({ json: report(req.postDataJSON().days) });
  });
  await page.goto("/#website");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const trend = page.getByRole("region", { name: "访问趋势" });
  await expect(trend.locator("strong")).toHaveText(["7", "14"]);
  await expect(page.getByText("/resume/", { exact: true })).toBeVisible();
  await expect(page.getByText("network.example")).toBeVisible();
  await expect(page.getByText("日本", { exact: true })).toBeVisible();
  await expect(page.getByText("电脑", { exact: true })).toBeVisible();
  await button("近 30 天").click();
  await expect(trend.locator("strong")).toHaveText(["30", "60"]);
  await expect(trend.getByRole("button")).toHaveCount(30);
  await page.setViewportSize({ width: 375, height: 812 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await button("今天").click();
  await expect(trend.locator("strong")).toHaveText(["1", "2"]);
});

test("an auth error does not display zero visits or collect a secret in the browser", async ({
  page,
}) => {
  let ready = false;
  await page.route("**/_websiteAnalytics", (route) => {
    const body = route.request().postDataJSON();
    if (body.setup) {
      expect(body).toEqual({ setup: true });
      ready = true;
      return route.fulfill({ json: { ok: true } });
    }
    if (!ready)
      return route.fulfill({
        status: 401,
        json: { code: "auth", error: "需要授权", setup: true },
      });
    return route.fulfill({
      json: { ...report(body.days), stale: true, warning: "缓存数据" },
    });
  });
  await page.goto("/#website");
  await expect(page.getByText("需要授权")).toBeVisible();
  await expect(page.getByRole("region", { name: "访问趋势" })).toHaveCount(0);
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await page.getByRole("button", { name: "连接只读令牌" }).click();
  await expect(page.getByText("缓存数据")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "访问趋势" }).locator("strong"),
  ).toHaveText(["7", "14"]);
});

test("a newly enabled site shows unmeasured dates and retains its first visits", async ({
  page,
}) => {
  await page.route("**/_websiteAnalytics", (route) => {
    const result = report(route.request().postDataJSON().days);
    for (const row of result.daily.slice(0, -1)) row.visits = row.views = null;
    return route.fulfill({ json: result });
  });
  await page.goto("/#website");
  await page.getByRole("button", { name: "近 30 天" }).click();
  const trend = page.getByRole("region", { name: "访问趋势" });
  await expect(trend.getByRole("button", { name: /未采集/ })).toHaveCount(29);
  await expect(trend.locator("strong")).toHaveText(["1", "2"]);
  await trend.getByRole("button", { name: /01-02，未采集/ }).hover();
  await expect(trend.getByText("01/02 · 未采集")).toBeVisible();
});

test("a refresh after token revocation removes the previous report", async ({
  page,
}) => {
  let revoked = false;
  await page.route("**/_websiteAnalytics", (route) =>
    revoked
      ? route.fulfill({
          status: 503,
          json: { code: "auth", error: "令牌已失效" },
        })
      : route.fulfill({ json: report(7) }),
  );
  await page.goto("/#website");
  const chart = page.getByRole("region", { name: "访问趋势" });
  await expect(chart).toBeVisible();
  revoked = true;
  await page.getByRole("button", { name: "刷新" }).click();
  await expect(page.getByText("令牌已失效")).toBeVisible();
  await expect(chart).toHaveCount(0);
});
