import { test, expect } from "@playwright/test";
test("skill handoff and independent revision", async ({ page }) => {
  await page.goto("/");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("简历工作室");
  await click("新建简历");
  await page.getByLabel("简历正文", { exact: true }).fill("Original evidence");
  await page.locator(".rs-more > summary").click();
  await page.locator(".rs-skills > summary").click();
  await page.getByLabel("选择技能").selectOption("china-soe-resume");
  await page.getByLabel("岗位说明").fill("Example analyst");
  await expect(page.getByLabel("任务预览")).toHaveValue(
    /\$china-soe-resume[\s\S]*Example analyst[\s\S]*Original evidence/,
  );
  await page.getByLabel("改写后的完整正文").fill("Revised evidence");
  await click("另存为技能优化版");
  await expect(page.getByLabel("简历正文", { exact: true })).toHaveValue(
    "Revised evidence",
  );
  await page.reload();
  await click("简历工作室");
  await expect(page.locator(".rs nav")).toContainText("国央企");
});
