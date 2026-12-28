import { test, expect } from "@playwright/test";
test("review a local material and keep it separate from contextual answers", async ({
  page,
}) => {
  await page.goto("/");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click({ timeout: 4000 });
  await click("个人资料库");
  await click("新增一段");
  await page.getByLabel("材料标题").fill("技术技能");
  await page.getByLabel("技术技能 正文").fill("Example skill");
  await expect(page.getByText("编辑中", { exact: true })).toHaveCount(0);
  await click("集中确认");
  await expect(page.getByLabel("技术技能", { exact: true })).toHaveValue(
    "Example skill",
  );
  await page.getByLabel("确认 技术技能").check({ timeout: 3000 });
  await click("确认所选（1）");
  await expect(
    page.getByText("当前语言没有待核对内容。", { exact: false }),
  ).toBeVisible();
  await page.reload();
  await click("个人资料库");
  await click("个人资料");
  await expect(page.getByLabel("技术技能", { exact: true })).toHaveValue(
    "Example skill",
  );
  await click("English");
  await expect(page.getByLabel("技术技能", { exact: true })).toHaveValue("");
  await click("申请答案");
  const salary = page.getByLabel("期望薪资 · Expected salary", { exact: true });
  await salary.fill("Example only");
  const card = page.locator(".personal-card").filter({ has: salary });
  await expect(card.getByText("确认保存")).toHaveCount(0);
  await card.getByText("保存参考").click({ timeout: 3000 });
  await expect(card.getByText("复制前确认")).toBeVisible();
});
