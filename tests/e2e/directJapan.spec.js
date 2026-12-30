import { test, expect } from "@playwright/test";

test("a Japanese website record shares one job with the overview and keeps channel outcomes separate", async ({
  page,
}) => {
  await page.goto("/#applications");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  await button("日本官网投递").click();
  await expect(page).toHaveURL(/#jp-direct$/);
  await button("添加企业").click();
  await expect(dialog.getByLabel("官网投递地区")).toHaveValue("JP");
  await dialog.getByLabel("Company *", { exact: true }).fill("Example");
  await dialog.getByLabel("Role *", { exact: true }).fill("Analyst");
  await dialog.getByLabel("招聘类型", { exact: true }).selectOption("graduate");
  await dialog.getByLabel("届别或经验要求").fill("2027");
  await dialog.getByLabel("未注明具体截止日期时").selectOption("capacity");
  await dialog.getByLabel("LinkedIn 投递记录").selectOption("applied");
  await dialog.getByLabel(/提交结果待核实/).check();
  await button("Save changes").click();
  await expect(button("待审 0")).toBeVisible();
  await expect(page.getByText("提交结果未确认，请勿重投。")).toBeVisible();
  await expect(button("已投递 0")).toBeVisible();
  await page.reload();
  await expect(page.getByText("LinkedIn 已投", { exact: true })).toBeVisible();
  await expect(page.getByText("招满即止", { exact: true })).toBeVisible();
  await page.getByLabel("按招聘类型筛选").selectOption("experienced");
  await expect(page.getByText("没有匹配的记录")).toBeVisible();
  await page.getByLabel("按招聘类型筛选").selectOption("graduate");
  await expect(button("编辑 Example")).toBeVisible();
  await button("平台总览与官网投递").click();
  await expect(page.getByLabel("Example 企业", { exact: true })).toHaveValue(
    "Example",
  );
  await button("中国").click();
  await expect(page.getByLabel("Example 企业", { exact: true })).toHaveCount(0);
  await button("日本官网投递").click();
  await button("归档 Example").click();
  await button("已归档 1").click();
  await button("恢复 Example").click();
  await button("全部 1").click();
  await expect(button("编辑 Example")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("favorites are per role and independent of review and archive", async ({ page }) => {
  await page.goto("/#jp-direct");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  for (const role of ["Analyst", "Engineer"]) {
    await button("添加企业").click();
    await dialog.getByLabel("Company *", { exact: true }).fill("Example");
    await dialog.getByLabel("Role *", { exact: true }).fill(role);
    await dialog.getByLabel("招聘类型", { exact: true }).selectOption("graduate");
    if (role === "Analyst") await dialog.getByLabel(/待审问题/).fill("Which course?");
    await button("Save changes").click();
    await expect(dialog).toBeHidden();
  }
  const star = button("收藏 Example · Analyst");
  await expect(button("收藏 0")).toBeVisible();
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await expect(button("收藏 Example · Engineer")).toHaveAttribute("aria-pressed", "false");
  await expect(button("待审 1")).toBeVisible();
  await page.reload();
  await button("收藏 1").click();
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(page.getByText("Which course?", { exact: true })).toBeVisible();
  await page.getByLabel("按招聘类型筛选").selectOption("experienced");
  await expect(button("收藏 0")).toBeVisible();
  await expect(page.getByText("没有匹配的记录")).toBeVisible();
  await page.getByLabel("按招聘类型筛选").selectOption("graduate");
  await button("归档 Example").click();
  await expect(button("收藏 0")).toBeVisible();
  await button("已归档 1").click();
  await button("恢复 Example").click();
  await button("收藏 1").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(star).toBeInViewport();
  await star.press("Space");
  await expect(page.getByText(/还没有收藏的岗位/)).toBeVisible();
  await expect(button("收藏 0")).toHaveAttribute("aria-pressed", "true");
  await button("待审 1").click();
  await expect(star).toHaveAttribute("aria-pressed", "false");
  await expect(button("全部 2")).toBeVisible();
  await expect(button("已投递 0")).toBeVisible();
});
