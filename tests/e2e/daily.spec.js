import { test, expect } from "@playwright/test";
test("Daily activity tracks foreground use, stops on idle and resumes", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-24T10:00:00") });
  await page.goto("/");
  await page.getByRole("button", { name: "投递与复盘" }).click();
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
  await page.getByRole("button", { name: "投递与复盘" }).click();
  await expect(page.locator(".act-detail .act-picker")).toContainText(
    /2 分 (9|10|11) 秒/,
  );
});

test("Daily activity shows a newly applied job and respects a date correction", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "岗位管理", exact: true }).click();
  await page
    .getByRole("button", { name: "Add opportunity", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Company *", { exact: true }).fill("Example Daily");
  await dialog.getByLabel("Role *", { exact: true }).fill("Analyst");
  await dialog.getByLabel("Status", { exact: true }).selectOption("applied");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("button",{name:"今日求职",exact:true}).click();
  await page.getByRole("button", { name: "投递与复盘" }).click();
  const row = page.getByRole("button", { name: /Example Daily/ });
  await row.click();
  await dialog.getByLabel("实际投递日期（可补填或更正）").fill("2024-01-01");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(row).toHaveCount(0);
  await page.getByLabel("查看日期").fill("2024-01-01");
  await expect(row).toBeVisible();
});

test("weekly review follows selected dates and retired navigation is absent", async ({
  page,
}) => {
  await page.goto("/");
  const nav = page.getByRole("navigation");
  for (const name of [
    "Overview",
    "Import jobs",
    "Daily activity",
    "Weekly review",
  ])
    await expect(nav.getByRole("button", { name, exact: true })).toHaveCount(0);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("投递与复盘");
  await page.getByLabel("查看日期").fill("2025-01-09");
  await click("每周复盘");
  await click("填写周报");
  await expect(page.getByLabel("Week starting *")).toHaveValue("2025-01-06");
  await page.getByLabel("Next week priorities").fill("Practice");
  await click("Save changes");
  await expect(page.getByText("Practice")).toBeVisible();
  await click("上一周");
  await expect(page.getByText("Practice")).not.toBeVisible();
  await click("下一周");
  await expect(page.getByText("Practice")).toBeVisible();
});
