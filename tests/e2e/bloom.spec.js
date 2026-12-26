import { test, expect } from "@playwright/test";
test("optional local link survives reload and stops on disconnect", async ({
  page,
  context,
}) => {
  await page.goto("/#plan");
  const life = await context.newPage();
  await life.goto("/bloom/");
  test.skip(
    !(await life.locator("meta[name=bloom-bridge]").count()),
    "Install the sibling planner for this integration test",
  );
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.getByLabel("求职待办内容").fill("Sample review");
  await click("＋ 添加");
  await expect(page.locator(".todoText")).toContainText("Sample review");
  await expect(life.getByText(/Sample review/)).toHaveCount(0);
  expect(
    await page.evaluate(() => localStorage.getItem("offerflow.actions.v1")),
  ).toBeNull();
  await click("连接好好生活");
  const row = life.locator(".row.item").filter({ hasText: "Sample review" });
  await expect(row).toHaveCount(1);
  await row.locator(".grow").click();
  await life.locator("#time").fill("15:20");
  await life.locator("#modal .bar button").last().click();
  await expect(page.locator(".todoText")).toContainText("15:20");
  await row.locator(".check").click();
  await expect(page.locator(".todoPage summary")).toContainText("1");
  await page.locator(".todoPage summary").click();
  await click("重新打开 Sample review");
  await expect(row.locator(".check")).not.toHaveClass(/done/);
  await life.reload();
  await expect(row).toHaveCount(1);
  await click("断开好好生活");
  await expect(
    page.getByRole("button", { name: "连接好好生活", exact: true }),
  ).toBeVisible();
  await row.locator(".check").click();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "完成 Sample review", exact: true }),
  ).toBeVisible();
  expect(
    await life.evaluate(() => localStorage.getItem("bloom.schedule.v1")),
  ).toBeNull();
  await expect(row.locator(".check")).toHaveClass(/done/);
});
