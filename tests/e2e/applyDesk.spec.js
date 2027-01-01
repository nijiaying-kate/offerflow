import { test, expect } from "@playwright/test";
test("Guopin paste, review, record and reserve quota after reload", async ({
  page,
}) => {
  await page.goto("/#guopin");
  await page.getByText("批量粘贴国聘岗位").click();
  const line =
    "https://www.iguopin.com/jobs/100\tExample A\t机器学习\t上海\t2099-05-01\t每人限报1个岗位\tDemo";
  await page
    .getByLabel("国聘批量岗位")
    .fill(
      [
        line,
        line,
        line.replace("100", "200").replace("Example A", "Example B"),
      ].join("\n"),
    );
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click({ timeout: 6000 });
  await click("批量保存到待评估（2）");
  await click("连续投递 · 2");
  page.once("dialog", (d) => d.accept());
  await click("已核实，加入可处理");
  await click("可处理 1");
  await click("记录官网投递结果");
  await click("确认已投递并下一个");
  await expect(page.getByRole("dialog")).toContainText("已记录投递");
  await page.reload();
  await expect(page.getByRole("button", { name: "全部 2", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".gp article")).toHaveCount(2);
  await expect(page.locator(".gp article")).toContainText([/Example/, /Example/]);
  await click("今日求职");
  await click("查看全部投递队列");
  await click("开始连续投递 →");
  await click("不宜投递 1");
  await expect(page.getByRole("dialog")).toContainText("限报名额已占用");
  await click("已记录 1");
  await expect(page.getByRole("dialog")).toContainText("官网显示提交成功");
});
test("LinkedIn queue can be paused and resumed without applying", async ({
  page,
}) => {
  await page.goto("/#linkedin");
  await page.getByRole("button", { name: "+ 批量导入", exact: true }).click();
  await page
    .getByLabel("岗位链接列表")
    .fill(
      "https://linkedin.com/jobs/view/555/\tExample Lab\tScientist\tTokyo\tEasy Apply\t\t2099-04-01\tMachine learning research and data modeling with Python",
    );
  await page.getByRole("button", { name: "加入投递队列" }).click();
  await page.getByRole("button", { name: "连续投递 · 1" }).click();
  const d = page.getByRole("dialog");
  await expect(d).toContainText("Easy Apply");
  await d.getByText("稍后处理", { exact: true }).click();
  await d.getByRole("button", { name: "稍后 1" }).click();
  await d.getByText("恢复处理").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(d).toContainText("已恢复");
  expect(await d.evaluate((x) => x.scrollWidth <= x.clientWidth)).toBeTruthy();
  await expect(d).toContainText("已记录 0");
});
