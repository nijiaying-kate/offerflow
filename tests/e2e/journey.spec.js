import { test, expect } from "@playwright/test";
test("track a role through interviews", async ({ page }) => {
  page.on("pageerror", (e) => console.log(e.message));
  await page.route("**/_posting", (r) => r.fulfill({ status: 422 }));
  await page.goto("/#journey");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click({ timeout: 4000 });
  await page
    .getByLabel(/岗位链接 · HTTPS/)
    .fill("https://example.org/jobs/test", { timeout: 5000 });
  await click("开始分析 →");
  await page.getByText(/无法读取？/).click();
  await page.getByLabel("公司", { exact: true }).fill("Sample");
  await page.getByLabel("职位", { exact: true }).fill("Research engineer");
  await page
    .getByLabel("职位描述 JD")
    .fill(
      "Build machine learning products. Requirements: Python, computer vision, research experience, SQL.",
    );
  await click("保存评估并跟踪");
  await click("岗位管理");
  await expect(page.locator(".tracker-table tbody tr")).toHaveCount(1);
  await page.locator(".job-name").click();
  await expect(page).toHaveURL(/#journey\//);
  await click("我已提交申请");
  await page.getByPlaceholder(/轮次/).fill("Round 1");
  await click("记录面试");
  await expect(page.getByText(/面试 · Round 1/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/面试 · Round 1/)).toBeVisible();
});
test("browse, filter and reopen distinct roles", async ({ page }) => {
  await page.route("**/_posting", (r) => r.fulfill({ status: 422 }));
  await page.goto("/#journey");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click({ timeout: 3500 });
  for (const company of ["Alpha", "Beta"]) {
    await page
      .getByLabel(/岗位链接 · HTTPS/)
      .fill("https://example.org/" + company);
    await click("开始分析 →");
    await page.getByText(/无法读取？/).click();
    await page.getByLabel("公司", { exact: true }).fill(company);
    await page.getByLabel("职位", { exact: true }).fill(company + " Scientist");
    await page
      .getByLabel("职位描述 JD")
      .fill(
        "Build machine learning products. Requirements: Python, computer vision, research experience, SQL.",
      );
    await click("保存评估并跟踪");
    if (company === "Alpha") {
      await click("岗位管理");
  await expect(page.locator(".tracker-table tbody tr")).toHaveCount(1);
  await page.locator(".job-name").click();
  await expect(page).toHaveURL(/#journey\//);
  await click("我已提交申请");
      await expect(
        page.getByText("确认已投递", { exact: false }),
      ).toBeVisible();
    }
    await click("← 返回岗位列表");
  }
  await expect(page.locator("button.jobLine")).toHaveCount(2);
  await page.getByLabel("搜索岗位").fill("beta");
  await expect(page.locator("button.jobLine")).toHaveCount(1);
  await page.getByText("Beta Scientist", { exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /Beta Scientist/ }),
  ).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel("搜索岗位")).toHaveValue("beta");
  await page.getByLabel("搜索岗位").fill("");
  await click("已投递 1");
  await expect(page.locator("button.jobLine")).toHaveCount(1);
  await page.getByText("Alpha Scientist", { exact: true }).click();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: /Alpha Scientist/ }),
  ).toBeVisible();
  await page.getByRole("button",{name:"求职全流程",exact:true}).click();
  await expect(page.getByRole("heading", { name: "求职全流程" })).toBeVisible();
});
