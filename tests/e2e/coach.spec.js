import { test, expect } from "@playwright/test";
test("AI workflow with fixture responses", async ({ page }) => {
  const calls = [];
  await page.route("**/_posting", (r) =>
    r.fulfill({
      json: {
        company: "Fictional Ltd",
        role: "Analyst",
        jd: "Build machine learning products. Requirements: Python, computer vision, research experience, SQL.",
      },
    }),
  );
  await page.route("**/_journeyAI", (r) => {
    const { kind, input } = r.request().postDataJSON();
    calls.push(kind);
    if (kind === "research")
      expect(Object.keys(input)).toEqual(["company", "role"]);
    return r.fulfill({
      json: {
        brief: { brief: "Analyze customer metrics" },
        strategy: { strategy: "Emphasize survey results" },
        apply: { letter: "My motivation", checks: "Check SQL" },
        practice: { question: "Why us?", prep: "Practice SQL" },
        fit: { decision: "skip", evidence: "Python", gaps: "SQL" },
        research: {
          report:
            "## 1. Research\n\nExample products [1]\n\n| Date | Result |\n|---|---|\n| 2026 | **Launch** |\n\n1. Research item\n2. Next item\n\n![tracking](https://example.org/track.png)",
          sources: "https://example.org/",
        },
        prepare: {
          resume: "Analyst CV",
        },
        interview: { feedback: "Add evidence", question: "Which project?" },
      }[kind],
    });
  });
  await page.goto("/#journey");
  const openPage = (_, name) =>
    page
      .getByRole("navigation")
      .getByRole("button", { name, exact: true })
      .click();
  await openPage(page, "个人资料库");
  await page.getByRole("button", { name: "新增一段" }).click();
  await page.getByLabel("材料标题").fill("Research story");
  await page
    .getByLabel("Research story 正文")
    .fill("Analyzed 120 fictional survey responses.");
  await expect(page.getByText("编辑中", { exact: true })).toHaveCount(0);
  await openPage(page, "岗位管理");
  await page.getByRole("button",{name:"求职全流程",exact:true}).click();
  await expect(page.getByLabel("公司", { exact: true })).not.toBeVisible();
  await page.getByLabel(/岗位链接 · HTTPS/).evaluate((el) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "https://example.org/role/123");
    el.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await expect(page.getByText("Why us?")).toBeVisible();
  await page.getByPlaceholder("输入模拟回答").fill("I like data.");
  await page.getByText("提交回答并追问").click();
  await expect(page.getByText("Which project?")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Add evidence")).toBeVisible();
  for (const text of [
    "Analyze customer metrics",
    "从相近经验切入",
    "Example products [1]",
    "Emphasize survey results",
    "My motivation",
    "Practice SQL",
  ])
    await expect(page.getByText(text, { exact: true })).toBeVisible();
  await expect(page.locator(".stageBody")).toHaveCount(7);
  await expect(page.getByText("Analyst CV")).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "Launch" }).locator("strong"),
  ).toHaveText("Launch");
  await expect(page.locator(".reportText ol > li")).toHaveCount(2);
  await expect(page.locator(".reportText img")).toHaveCount(0);
  await expect(page.getByText("待核实条件")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /打开申请页面/ })).toBeVisible();
  expect(calls).toEqual([
    "brief",
    "fit",
    "research",
    "strategy",
    "prepare",
    "apply",
    "practice",
    "interview",
  ]);
});
