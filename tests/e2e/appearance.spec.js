import { test, expect } from "@playwright/test";
const button = (page, name) => page.getByRole("button", { name, exact: true });
test("appearance persists across routes and reloads independently of the workspace", async ({
  page,
}) => {
  await page.goto("/#plan");
  await expect(page.locator(".todayDesk")).toBeVisible();
  await expect(page).toHaveTitle("OfferBloom · 花见");
  await expect(page.locator(".sidebar .eBrand")).toHaveText("OfferBloom 花见");
  const data = () =>
    page.evaluate(async () =>
      JSON.stringify(await (await import("/src/storage.js")).readState()),
    );
  const before = await data();
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-theme", "pink");
  await button(page, "外观与设置").click();
  await page.getByLabel("工作台称呼").fill("小雨");
  await page.getByLabel("显示工作台插画").uncheck();
  await button(page, "青梨抹茶").click();
  await expect(root).toHaveAttribute("data-theme", "green");
  await page.keyboard.press("Escape");
  await button(page, "岗位管理").click();
  await page.reload();
  await expect(root).toHaveAttribute("data-theme", "green");
  await button(page, "设置与数据").click();
  await button(page, "雾紫藤花").click();
  await page.reload();
  await expect(root).toHaveAttribute("data-theme", "purple");
  await button(page, "今日求职").click();
  await expect(page.locator(".eHero h1")).toContainText("小雨");
  await expect(page.locator(".eHero img")).toHaveCount(0);
  await expect(page.locator("aside nav button")).toHaveCount(5);
  expect(await data()).toEqual(before);
});
test("checking a focus item leaves mail, applications and schedules intact", async ({
  page,
}) => {
  await page.goto("/#plan");
  await expect(page.locator(".todayDesk")).toBeVisible();
  const before = await page.evaluate(async () => {
    const { newJob, today } = await import("/src/model.js");
    const { changeState } = await import("/src/storage.js");
    const job = newJob({
      company: "Linden",
      role: "Designer",
      deadline: today(),
      job_link: "https://example.com/job",
    });
    const result = await changeState((s) => ({ ...s, jobs: [job] }));
    return JSON.stringify(result.jobs);
  });
  const card = page.locator(".focusCard");
  await card.getByRole("checkbox").first().click();
  await expect(card).toContainText("已完成 1 / 1");
  await page.reload();
  await expect(card).toContainText("已完成 1 / 1");
  await page.locator(".focusProgress").click();
  await card.getByRole("checkbox").first().uncheck();
  await expect(card).toContainText("已完成 0 / 1");
  await expect(page.locator(".wb-event")).toHaveCount(1);
  expect(
    await page.evaluate(async () =>
      JSON.stringify(
        (await (await import("/src/storage.js")).readState()).jobs,
      ),
    ),
  ).toEqual(before);
  await button(page, "下一周").click();
  await button(page, "回到今天").click();
  await expect(page.locator(".wb-event")).toHaveCount(1);
});

test("mobile platform navigation reveals the current tab on direct links", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 760 });
  await page.goto("/#mynavi");
  await expect(page.locator(".mobileBrand .eBrand")).toHaveText("OfferBloom 花见");
  await expect(page.locator(".mobileBrand")).toBeVisible();
  const current = page.locator('.sectionLinks [aria-current="page"]');
  await expect(current).toHaveText("Mynavi");
  // Chromium rounds horizontal scroll positions to whole CSS pixels.
  await expect(current).toBeInViewport({ ratio: 0.99 });
  await button(page, "招聘平台").click();
  await expect(current).toHaveText("平台总览与官网投递");
  await expect(current).toBeInViewport({ ratio: 0.99 });
});

test.describe("Japanese branding", () => {
  test.use({ locale: "ja-JP" });
  test("uses the Japanese name on desktop and mobile", async ({ page }) => {
    await page.goto("/#plan");
    await expect(page).toHaveTitle("OfferBloom · 花見");
    for (const width of [1440, 1100, 375]) {
      await page.setViewportSize({ width, height: 860 });
      const logo = page.locator(width < 760 ? ".mobileBrand" : ".sidebar .brand");
      await expect(logo).toHaveAccessibleName("OfferBloom · 花見");
      await expect(logo.locator("em")).toHaveText("花見");
      await expect(logo.locator("em")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (width > 760) expect(await page.locator(".sidebar").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
  });
});
