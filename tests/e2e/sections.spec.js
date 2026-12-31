import { test, expect } from "@playwright/test";

test("five sections, shortcuts and legacy platform addresses", async ({
  page,
}) => {
  await page.goto("/");
  const nav = page.locator("aside nav button");
  await expect(nav).toHaveText([
    "今日求职",
    "招聘平台",
    "岗位管理",
    "简历工作室",
    "个人资料库",
  ]);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.getByRole("button", { name: /面试中/ }).click();
  await expect(page).toHaveURL(/#tracker$/);
  await page.goBack();
  await expect(page.locator(".todayDesk")).toBeVisible();
  await click("Settings & data");
  await click("查看网站访问统计");
  await expect(page).toHaveURL(/#website$/);
  await click("招聘平台");
  for (const [title, hash] of [
    ["R-Agent", "r-agent"],
    ["LinkedIn", "linkedin"],
    ["国聘网", "guopin"],
    ["Mynavi", "mynavi"],
  ]) {
    await page
      .locator(".sectionLinks")
      .getByText(title, { exact: true })
      .click();
    await page.reload();
    await expect(page).toHaveURL(new RegExp("#" + hash + "$"));
    await expect(page.locator("aside nav [aria-current]")).toHaveText(
      "招聘平台",
    );
    await expect(page.locator(".sectionLinks [aria-current]")).toHaveText(
      title,
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#plan");
  await expect(page.locator(".deskMetrics")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("existing posting can be carried into the workflow without starting analysis", async ({
  page,
}) => {
  await page.goto("/#tracker");
  await page
    .getByRole("button", { name: "Add opportunity", exact: true })
    .first()
    .click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Company *", { exact: true }).fill("Sample");
  await form.getByLabel("Role *", { exact: true }).fill("Engineer");
  await form.getByLabel("Job link").fill("https://example.org/jobs/old");
  await form.getByRole("button", { name: "Save changes" }).click();
  await page.getByText("带入全流程 →").click();
  await expect(page.getByLabel(/岗位链接 · HTTPS/)).toHaveValue(
    "https://example.org/jobs/old",
  );
  await page.getByRole("button", { name: "全部岗位", exact: true }).click();
  await page.reload();
  await expect(page.locator(".tracker-table tbody tr")).toHaveCount(1);
  await expect(page.getByText("带入全流程 →")).toBeVisible();
});
