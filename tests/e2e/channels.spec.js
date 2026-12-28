import { test, expect } from "@playwright/test";
test("regional channel totals, editing, job history, archive and resume links", async ({
  page,
}) => {
  await page.goto("/#applications");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const field = (name) => page.getByLabel(name, { exact: true });
  await click("中国");
  await click("添加平台");
  await field("平台名称").fill("Example Boards");
  await click("保存");
  await field("Example Boards companies").fill("4");
  await field("Example Boards companies").blur();
  await expect(page.locator(".hub-summary strong").first()).toHaveText("4");
  await click("添加企业");
  await field("公司名称").fill("Example Direct");
  await field("申请岗位").fill("Designer");
  await click("保存");
  await field("Example Direct 进度").selectOption("registering");
  await expect(field("Example Direct 进度")).toHaveValue("registering");
  await field("Example Direct 进度").selectOption("applied");
  await expect(page.locator(".hub-summary strong").first()).toHaveText("5");
  await page.reload();
  await expect(field("Example Direct 进度")).toHaveCount(0);
  await click("中国");
  await expect(field("Example Direct 进度")).toHaveValue("applied");
  await field("Example Direct 简历").selectOption("blank");
  await expect(field("简历名称")).toHaveValue("Example Direct · Designer");
  await click("今日求职");
  await click("投递与复盘");
  await expect(page.locator(".act-detail")).toContainText("Example Direct");
  await click("招聘平台");
  await click("中国");
  const table = page.getByRole("table", { name: "官网投递" });
  await table.getByRole("button", { name: "归档" }).click();
  await expect(table).not.toContainText("1 份简历");
  await click("已归档");
  await expect(field("Example Direct 进度")).toBeVisible();
  await click("全部岗位");
  await click("Archived");
  await expect(page.locator(".tracker-table")).toContainText("Example Direct");
});
