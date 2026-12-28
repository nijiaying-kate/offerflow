import { test, expect } from "@playwright/test";
test("Guopin reviews duplicate tabs once and persists locally", async ({
  page,
}) => {
  await page.goto("/#applications");
  await page.getByRole("button", { name: "中国", exact: true }).click();
  await page.locator(".hub-agent").filter({ hasText: "国聘网" }).click();
  const read = () =>
    page.evaluate(() => {
      const row = {
        role: "Example Role 需求预测算法",
        company: "Example Unit",
        location: "",
        deadline: "2099-01-01",
        notes: "",
        job_link: "https://www.iguopin.com/job?id=1",
      };
      window.dispatchEvent(
        new CustomEvent("guopin-result", {
          detail: { rows: [row, row], failed: 0 },
        }),
      );
    });
  await read();
  await expect(page.locator(".gp > form")).toContainText("剩余 1 条");
  await page.getByText("保存到待评估").click();
  await expect(page.locator(".gp article")).toContainText("Example Unit");
  await read();
  await expect(page.locator(".gp > form")).toHaveCount(0);
  await page.locator(".gp-review summary").click();
  await page.getByLabel("实际签约单位").fill("Example");
  await page.getByLabel("核实依据（").fill("Example");
  for (const label of ["签约主体性质", "用工形式", "专业、毕业时间与应届资格"])
    await page.getByLabel(label).selectOption({ index: 1 });
  await page.getByText("保存核实结果").click();
  await expect(page.locator(".gp article")).toHaveCount(1);
  await expect(page.locator(".gp-rating[data-kind=推荐]")).toHaveCount(1);
  await page.reload();
  await page.locator(".sectionLinks button").filter({ hasText: "国聘网" }).click();
  await expect(page.locator(".gp article")).toContainText("Example Role");
});
