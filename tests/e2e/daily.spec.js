import { test, expect } from "@playwright/test";
test("Daily activity tracks foreground use, stops on idle and resumes", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-24T10:00:00") });
  await page.goto("/");
  await page.getByRole("button", { name: "Daily activity" }).click();
  await page.clock.runFor(10000);
  await expect(page.locator(".act-detail .act-picker")).toContainText(
    /1[0-2] 秒/,
  );
  await page.clock.runFor(150000);
  await expect(page.locator(".act-detail .act-picker")).toContainText(
    "2 分 0 秒",
  );
  await page.getByRole("button", { name: "上一周" }).click();
  await expect(page.locator(".act-detail")).toContainText("2026-12-17");
  await page.getByRole("button", { name: "今天" }).click();
  await page.clock.runFor(10000);
  await expect(page.locator(".act-detail .act-picker")).toContainText(
    /2 分 (9|10|11) 秒/,
  );
  await page.reload();
  await page.getByRole("button", { name: "Daily activity" }).click();
  await expect(page.locator(".act-detail .act-picker")).toContainText(
    /2 分 (9|10|11) 秒/,
  );
});

test("Daily activity shows a newly applied job and respects a date correction", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Add opportunity", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Company *", { exact: true }).fill("Example Daily");
  await dialog.getByLabel("Role *", { exact: true }).fill("Analyst");
  await dialog.getByLabel("Status", { exact: true }).selectOption("applied");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("button", { name: "Daily activity" }).click();
  const row = page.getByRole("button", { name: /Example Daily/ });
  await row.click();
  await dialog.getByLabel("实际投递日期（可补填或更正）").fill("2024-01-01");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(row).toHaveCount(0);
  await page.getByLabel("查看日期").fill("2024-01-01");
  await expect(row).toBeVisible();
});
