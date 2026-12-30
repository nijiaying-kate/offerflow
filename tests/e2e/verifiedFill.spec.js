import { expect, test } from "@playwright/test";

test("only verified fields can prefill and temporary edits never change the library", async ({
  page,
}) => {
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.goto("/#materials/profile");
  const field = page.getByLabel("技术技能", { exact: true });
  await field.fill("Example skill");
  await page
    .locator(".personal-card")
    .filter({ has: field })
    .getByText("确认保存")
    .click();
  await expect(page.getByText("已确认 1 项", { exact: true })).toBeVisible();
  await page.goto("/#guopin");
  await page.getByText("批量粘贴国聘岗位").click();
  await page
    .getByLabel("国聘批量岗位")
    .fill(
      "https://www.iguopin.com/jobs/100\tExample A\t机器学习\t上海\t2099-05-01\t每人限报1个岗位\tDemo",
    );
  await button("批量保存到待评估（1）").click();
  await button("连续投递 · 1").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText(/申请答案与常用资料/).click();
  await dialog.getByText("粘贴表单字段预填").click();
  await dialog.getByLabel("表单字段名").fill("技术技能\n姓名\n期望薪资\n签名");
  await expect(dialog.getByText(/匹配 1 \/ 4/)).toBeVisible();
  await dialog.locator(".as-preview button").first().click();
  const edit = dialog.getByLabel("本次申请答案");
  await expect(edit).toHaveValue("Example skill");
  await edit.fill("Different answer");
  await dialog.getByText("恢复原文").click();
  await expect(edit).toHaveValue("Example skill");
  await edit.fill("Temporary");
  await page.keyboard.press("Escape");
  await page.goto("/#materials/profile");
  await expect(field).toHaveValue("Example skill");
});
