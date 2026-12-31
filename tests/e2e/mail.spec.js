import { test, expect } from "@playwright/test";

const address = "applicant@example.org";
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
const fits = async (p) =>
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBeTruthy();
const slot = "请于2027年1月4日 18:00 前回复。面试时间：2027年1月5日 14:30。";
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-01-03T15:00:00"));
  await page.route("**/__gmail", (route) =>
    route.fulfill({ json: { email: address, configured: false } }),
  );
  await page.route("**/__outlook", (route) => {
    const { action } = route.request().postDataJSON();
    const messages =
      action === "digest"
        ? [
            {
              id: "receipt1",
              from: "Example",
              subject: "エントリーを受け付けました",
              body: "自動返信メールです。",
              receivedAt: "",
            },
          ]
        : [
            {
              id: "id1",
              subject: "Example 面试邀请",
              from: "Example",
              receivedAt: "2027-01-03T00:00:00.000Z",
              body: slot,
            },
          ];
    return route.fulfill({
      json: {
        email: address,
        configured: true,
        digest: { count: 1, updated: "2027-01-02T02:00:00.000Z" },
        messages: action === "status" ? [] : messages,
      },
    });
  });
});

test("a reply deadline and an interview from Outlook survive syncs, calendar export, and completion", async ({
  page,
}, testInfo) => {
  await page.goto("/#mail");
  await click(page, "读取 Outlook");
  await expect(page.locator(".wb-message")).toHaveCount(1);
  await click(page, "开启自动同步");
  await expect(page.getByText("暂停自动同步")).toBeVisible();
  await click(page, "暂停自动同步");
  await click(page, "读取 Outlook");
  await expect(page.locator(".wb-message")).toHaveCount(1);
  await click(page, "求职工作台");
  await expect(page.locator(".wb-event")).toHaveCount(2);
  await expect(page.locator(".wb-event").first()).toContainText("18:00");
  await page.screenshot({ path: testInfo.outputPath("workbench.png") });
  await page.locator(".wb-event").first().click();
  const dialog = page.getByRole("dialog");
  const file = page.waitForEvent("download");
  await dialog.getByText("导出日历").first().click();
  expect((await file).suggestedFilename()).toMatch(/\.ics$/);
  await dialog.getByText("标为完成").first().click();
  await click(dialog, "保存邮件与安排");
  await expect(page.locator(".wb-event")).toHaveCount(1);
  await page.reload();
  await expect(page.locator(".wb-event")).toHaveCount(1);
  await click(page, "求职邮箱");
  await click(page, "读取 Outlook");
  await expect(page.locator(".wb-message")).not.toContainText("回复邮件");
  await click(page, "自动接收新摘要");
  await expect(page.locator(".wb-message")).toHaveCount(2);
  await click(page, "暂停接收摘要");
  await click(page, "导入本地摘要");
  await expect(page.locator(".wb-message")).toHaveCount(2);
  await expect(
    page.locator(".wb-message").filter({ hasText: "エントリー" }),
  ).toContainText("投递回执");
  await page.setViewportSize({ width: 390, height: 844 });
  await fits(page);
  await page.screenshot({
    path: testInfo.outputPath("inbox.png"),
    animations: "disabled",
    fullPage: true,
  });
  await page.locator(".wb-message").filter({ hasText: "面试邀请" }).click();
  expect(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBeTruthy();
  page.once("dialog", (d) => d.accept());
  await click(dialog, "删除本地记录");
  await expect(page.locator(".wb-message")).toHaveCount(1);
});

test("paste, verify ambiguous time, link a job, open prep, preserve status, and EML import", async ({
  page,
}) => {
  await page.goto("/#tracker");
  await page.getByRole("button", { name: "Add opportunity" }).first().click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Company *", { exact: true }).fill("Example");
  await form.getByLabel("Role *", { exact: true }).fill("Developer");
  await click(form, "Save changes");
  await click(page, "今日求职");
  await click(page, "导入邮件");
  await form.getByLabel("主题").fill("Example 面试改期");
  await form.getByLabel("邮件正文").fill("面试时间改为1月6日 15:00");
  await click(form, "识别安排");
  await expect(form.getByText("确认时间")).toBeVisible();
  await click(form, "确认时间");
  await form.getByLabel("关联岗位").selectOption({ index: 1 });
  await click(form, "保存邮件与安排");
  await page.locator(".wb-event").first().click();
  await click(form, "准备这场面试");
  await expect(
    page
      .locator(".interview-prep")
      .getByLabel("关联岗位")
      .locator("option:checked"),
  ).toContainText("Developer");
  await click(page, "岗位管理");
  await expect(page.locator(".tracker-table tbody tr")).toHaveCount(1);
  await expect(page.locator(".tracker-table tbody tr").first()).toContainText(
    /To Apply/i,
  );
  await click(page, "今日求职");
  await click(page, "导入邮件");
  await form.locator('input[type="file"]').setInputFiles({
    name: "test.eml",
    mimeType: "message/rfc822",
    buffer: Buffer.from(
      "Subject: Assessment\r\nFrom: recruiting@example.org\r\nDate: 3 Jan 2027 10:00:00 +0900\r\n\r\nOnline assessment due by January 5, 2027",
    ),
  });
  await expect(form.getByLabel("日期 1")).toHaveValue("2027-01-05");
  await click(form, "保存邮件与安排");
  await expect(page.locator(".wb-event")).toHaveCount(2);
});

test("work style self-assessment saves privately and can be reopened", async ({
  page,
}) => {
  await page.goto("/#plan");
  await click(page,"个人资料库");
  await click(page, "性格分析");
  await page.getByLabel("和对方确认目标和验收标准").check();
  await page.getByLabel(/哪次经历能体现/).fill("Example of alignment");
  await click(page, "保存自评");
  await expect(page.getByText("自评已保存到本机")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel(/哪次经历能体现/)).toHaveValue(
    "Example of alignment",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await fits(page);
});

test("imports only new Guopin summaries and keeps Outlook independent", async ({
  page,
}) => {
  const email = "example-applicant@163.com";
  let updated = "2027-01-03T01:00:00.000Z";
  const messages = [];
  await page.route("**/__outlook", (route) => {
    const { action } = route.request().postDataJSON();
    if (action === "status")
      return route.fulfill({
        json: {
          email: address,
          configured: true,
          guopin: { email, count: messages.length, updated },
        },
      });
    if (action === "guopin")
      return route.fulfill({ json: { email, messages, updated } });
    return route.fallback();
  });
  await page.goto("/#mail");
  const guopin = page.getByRole("button", { name: /网易邮箱 · 国聘/ });
  const outlook = page.getByRole("button", { name: /Outlook · 日本及海外/ });
  await expect(outlook).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("导入国聘摘要")).toHaveCount(0);
  await guopin.click();
  await expect(page.getByText("读取 Outlook")).toHaveCount(0);
  await expect(page.getByText(/共 0 封国聘摘要/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "导入国聘摘要" }),
  ).toBeDisabled();
  await click(page, "暂停接收国聘摘要");
  messages.push({
    id: "id1",
    from: "Example",
    subject: "【国聘】Example 笔试通知",
    body: "笔试时间：2027年1月5日 18:00 北京时间。",
    receivedAt: updated,
  });
  updated = "2027-01-03T02:00:00.000Z";
  await page.reload();
  await expect(page.getByText(/共 1 封国聘摘要/)).toBeVisible();
  await expect(page.locator(".wb-message")).toHaveCount(0);
  await click(page, "自动接收国聘摘要");
  await expect(page.locator(".wb-message")).toContainText("笔试通知");
  await click(page, "导入国聘摘要");
  await expect(page.locator(".wb-message")).toHaveCount(1);
  await expect(page.locator(".wb-message")).toContainText("网易邮箱大师");
  await page.getByLabel("搜索邮件").fill("笔试");
  await outlook.click();
  await expect(page.getByLabel("搜索邮件")).toHaveValue("");
  await expect(page.locator(".wb-message")).toHaveCount(0);
  await click(page, "读取 Outlook");
  await expect(page.locator(".wb-message")).toHaveCount(1);
  await expect(page.locator(".wb-message")).toContainText("面试邀请");
  await click(page, "待回复 1");
  await guopin.click();
  await expect(page.getByLabel("搜索邮件")).toHaveValue("笔试");
  await expect(page.locator(".wb-message")).toHaveCount(1);
  await expect(page.locator(".wb-message")).toContainText("网易邮箱大师");
  await expect(page.getByRole("button", { name: "待回复 0" })).toBeVisible();
  await page.getByLabel("搜索邮件").fill("");
  await click(page, "导入邮件");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("保存到邮箱")).toHaveValue("guopin");
  await dialog.getByLabel("主题").fill("手动导入面试");
  await dialog
    .getByLabel("邮件正文")
    .fill("面试时间：2027年1月5日 15:30 北京时间。");
  await click(dialog, "识别安排");
  await click(dialog, "保存邮件与安排");
  await expect(page.locator(".wb-message")).toHaveCount(2);
  await outlook.click();
  await expect(page.getByRole("button", { name: "待回复 1" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator(".wb-message")).toHaveCount(1);
  await page.goBack();
  await expect(guopin).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.locator(".wb-message")).toHaveCount(2);
  await page.setViewportSize({ width: 390, height: 844 });
  await fits(page);
  await click(page, "求职工作台");
  await expect(page.getByText(new RegExp(email))).toBeVisible();
  await expect(page.locator(".wb-event")).toHaveCount(4);
  await fits(page);
  await page.getByRole("button", { name: /网易 · 国聘/ }).click();
  await expect(guopin).toHaveAttribute("aria-pressed", "true");
});

test("mail alerts and connection errors stay in the selected account", async ({
  page,
  context,
}, testInfo) => {
  await context.grantPermissions(["notifications"], {
    origin: new URL(testInfo.project.use.baseURL).origin,
  });
  await page.route("**/__outlook", (route) => {
    const { action } = route.request().postDataJSON();
    if (action === "status")
      return route.fulfill({
        json: {
          email: address,
          configured: true,
          digest: { count: 0, updated: "2027-01-02T02:00:00.000Z" },
          guopin: {
            email: "guopin-test@163.com",
            count: 0,
            updated: "2027-01-02T02:00:00.000Z",
          },
        },
      });
    return route.fulfill({
      status: 503,
      json: { error: "Outlook 连接测试失败" },
    });
  });
  await page.goto("/#mail/guopin");
  await expect(page.getByText("暂无国聘邮件")).toBeVisible();
  await click(page, "开启邮件提醒");
  await expect(page.getByText("关闭邮件提醒")).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("guopin.png"),
    animations: "disabled",
  });
  await page.getByRole("button", { name: /Outlook · 日本及海外/ }).click();
  await expect(page.getByText("开启邮件提醒")).toBeVisible();
  await click(page, "读取 Outlook");
  await expect(page.getByText("Outlook 连接测试失败")).toBeVisible();
  await page.getByRole("button", { name: /网易邮箱 · 国聘/ }).click();
  await expect(page.getByText("Outlook 连接测试失败")).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("关闭邮件提醒")).toBeVisible();
  await click(page, "关闭邮件提醒");
  await page.getByRole("button", { name: /Outlook · 日本及海外/ }).click();
  await expect(page.getByText("读取 Outlook")).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("outlook.png"),
    animations: "disabled",
  });
});
