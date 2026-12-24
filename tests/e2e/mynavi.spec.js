import { test, expect } from "@playwright/test";
test("Mynavi mixed import and persistence", async ({ page }) => {
  await page.goto("/#mynavi");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("+ 批量导入");
  await page
    .getByLabel("岗位链接列表")
    .fill(
      [
        "tenshoku.mynavi.jp",
        "job.mynavi.jp",
        "mynavi-agent.jp",
        "job.mynavi.jp",
      ]
        .map(
          (host, i) =>
            "https://" +
            host +
            "/job/1?utm_source=" +
            i +
            "\tExample" +
            i +
            "\tEngineer",
        )
        .join("\n"),
    );
  await expect(page.getByText(/可导入 3 · 重复 1/)).toBeVisible();
  await click("加入投递队列");
  await expect(page.getByText("打开申请 ↗")).toHaveCount(3);
  await page
    .getByRole("combobox", { name: "来源" })
    .selectOption("マイナビ新卒");
  await click("已投递");
  await page.reload();
  await click("已投递 1");
  await expect(page.getByLabel("投递日期")).toBeVisible();
  await click("Application Overview");
  await expect(page.locator(".hub-summary strong").first()).toHaveText("1");
  await page.locator(".hub-agent").filter({ hasText: "Mynavi" }).click();
  await expect(page.getByRole("heading", { name: "Mynavi" })).toBeVisible();
  await click("LinkedIn");
  await expect(page.getByText("打开申请 ↗")).toHaveCount(0);
});
