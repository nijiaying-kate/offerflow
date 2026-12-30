import { test, expect } from "@playwright/test";

test("interview rounds persist, link from weekly reflection and stay outside application counts", async ({
  page,
}) => {
  await page.goto("/#interview");
  const prep = page.locator(".interview-prep");
  const button = (name) => prep.getByRole("button", { name, exact: true });
  await prep.getByLabel("准备主题").fill("Example Studio");
  await prep.getByLabel("面试轮次").fill("Technical");
  await prep
    .getByLabel("自我介绍", { exact: true })
    .fill("A short introduction.");
  await prep.getByLabel("面试反馈").fill("Explain the decision.");
  await prep.getByLabel("下一步改进").fill("Prepare a counterexample.");
  await button("保存本轮").click();
  await expect(prep.getByText("已保存到本机")).toBeVisible();
  await page.reload();
  await expect(prep.getByLabel("面试反馈")).toHaveValue(
    "Explain the decision.",
  );
  await button("新增一轮").click();
  await expect(prep.getByLabel("面试反馈")).toHaveValue("");
  await prep.getByLabel("插入自我介绍素材").selectOption("0");
  await expect(prep.getByLabel("自我介绍", { exact: true })).toHaveValue(
    "A short introduction.",
  );
  await button("保存本轮").click();
  await expect(prep.locator(".prep-history button")).toHaveCount(2);
  await page.getByRole("button", { name: "投递与复盘", exact: true }).click();
  await page.getByRole("button", { name: "每周复盘", exact: true }).click();
  await expect(page.locator(".act-metrics strong")).toHaveText([
    "0",
    "0",
    "0",
    "0",
    "0",
  ]);
  const feedback = page.locator(".prep-week");
  await expect(feedback).toContainText("Prepare a counterexample.");
  await feedback.getByRole("button", { name: /Example Studio/ }).click();
  await expect(prep.getByLabel("面试轮次")).toHaveValue("Technical");
  page.once("dialog", (dialog) => dialog.accept());
  await button("删除本轮").click();
  await expect(prep.locator(".prep-history button")).toHaveCount(1);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
