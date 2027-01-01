import { test, expect } from "@playwright/test";

async function seed(page) {
  await page.goto("/#plan");
  await expect(page.locator(".todayDesk")).toBeVisible();
  return page.evaluate(async () => {
    const { blankState, newJob, newResume, today } =
      await import("/src/model.js");
    const { offset } = await import("/src/daily.js");
    const { changeState } = await import("/src/storage.js");
    const updated = new Date().toISOString();
    const shared = {
      company: "Example P3",
      role: "Data Engineer",
      applied_date: offset(today(), -40),
    };
    const job = newJob({
      ...shared,
      status: "interviewing",
      source: "LinkedIn",
      employerType: "民企",
      linkedin_jd: "负责数据分析",
      desk: { group: "", resumeId: "", receipt: "", snapshotId: "frozen" },
    });
    const other = newJob({ ...shared, status: "offer", source: "Mynavi" });
    const next = newJob({
      company: "Other demo",
      role: "Planner",
      deadline: today(),
      source: "Website",
      job_link: "https://example.org/new",
    });
    const r = {
      ...newResume(job),
      name: "Current draft",
      resume_draft: "Unsubmitted private draft",
    };
    const at = offset(today(), 2) + "T13:00";
    await changeState(() => ({
      ...blankState(),
      jobs: [job, other, next],
      jobPairs: [[job.id, other.id]],
      resumes: [r],
      deskResumes: [
        {
          id: "frozen",
          file: {
            ...r,
            name: "Actual copy",
            resume_draft: "Improved sample by 30%",
          },
        },
      ],
      mail: [
        {
          id: "invite",
          subject: "Interview invitation",
          from: "Demo",
          source: "paste",
          body: "Example",
          jobId: job.id,
          updated,
          receivedAt: "",
          actions: [
            {
              kind: "interview",
              at,
              minutes: 90,
              uncertain: false,
              done: false,
              evidence: "",
            },
          ],
        },
      ],
      interviewNotes: [
        {
          id: "prior",
          role: "Engineer",
          jobId: job.id,
          round: "初试",
          questions: "如何验证结果？",
          improve: "说明验证流程",
          intro: "",
          example: "",
          feedback: "补充证据",
          updated,
        },
      ],
    }));
    return { id: job.id, next: next.id };
  });
}
test("linked records retain separate results and Offer budgets survive reload", async ({
  page,
}) => {
  const { id } = await seed(page);
  await page.goto("/#daily");
  await page.getByText(/投递效果分析/).click();
  await expect(page.locator(".analysisPanel")).toContainText("去重后 2 个岗位");
  await page.goto("/#journey/" + id);
  await page.getByText(/同公司与关联岗位/).click();
  await page.getByRole("button", { name: "标为同一岗位" }).click();
  await expect(
    page.getByRole("button", { name: "取消同岗标记" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 840 });
  await page.goto("/#daily");
  await page.getByText(/投递效果分析/).click();
  await expect(page.locator(".analysisPanel")).toContainText("去重后 1 个岗位");
  await page.getByLabel("结果观察期").selectOption("30");
  await expect(page.locator(".insightTable")).toContainText("跨平台");
  await page.getByLabel("按岗位去重").uncheck();
  await expect(page.locator(".insightTable")).toContainText("Mynavi");
  await page.locator(".offerCompare summary").click();
  await page.getByLabel("100 日元折合人民币").fill("5");
  await page.getByText("保存情景汇率").click();
  await expect(page.getByText("汇率情景已保存")).toBeVisible();
  await page.getByRole("button", { name: "填写待遇" }).click();
  await expect(page.getByLabel("币种")).toHaveValue("JPY");
  await expect(page.getByRole("dialog")).toBeInViewport();
  await page.getByLabel("每月基本工资").fill("300000");
  await page.getByLabel("每月住房支出").fill("80000");
  await page.getByText("保存 Offer 条件", { exact: true }).click();
  await expect(page.locator(".offerGrid")).toContainText("11,000 CNY");
  await page.reload();
  await page.locator(".offerCompare summary").click();
  await expect(page.getByLabel("100 日元折合人民币")).toHaveValue("5");
  await expect(page.locator(".offerGrid")).toContainText("220,000 JPY");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("practice uses only confirmed materials and saves a scheduled checklist", async ({
  page,
}) => {
  const { id, next } = await seed(page);
  await page.reload();
  await expect(page.locator(".focusItems button").first()).toBeVisible();
  await page.goto("/#journey/" + next);
  await page.locator(".checkBox summary").first().click();
  await page
    .getByLabel("检查简历")
    .first()
    .selectOption({ label: "Current draft" });
  await expect(page.locator(".checkBox").first()).toContainText(
    "简历关联岗位与当前岗位不同",
  );
  let input = null;
  await page.route("**/_journeyAI", async (route) => {
    input = route.request().postDataJSON().input;
    await route.fulfill({
      json: { feedback: "示例点评", question: "如何复现？" },
    });
  });
  await page.goto("/#interview/" + id + "/new");
  await page.locator(".questionBank>summary").click();
  await expect(page.locator(".questionBank")).toContainText("如何验证结果");
  await page.getByText(/面试倒计时/).click();
  await page.getByLabel("确认地点、时区和设备").check();
  await page.getByText(/岗位专项模拟/).click();
  await page.getByLabel("专项模拟回答").fill("本机测试");
  await page.getByText("可选 AI 点评与追问").click();
  expect(input).toBeNull();
  await page.getByText("确认发送并点评").click();
  await expect(page.getByText("示例点评")).toBeVisible();
  expect(input).toMatchObject({
    jd: "负责数据分析",
    resume: "Improved sample by 30%",
  });
  expect(input.prep).toContain("补充证据");
  await page.getByText("追加到本轮经历案例").click();
  await page.getByText("保存本轮", { exact: true }).click();
  await expect(page.getByText("本轮准备与复盘已保存")).toBeVisible();
  await page.reload();
  await expect(page.getByText(/面试倒计时/)).toContainText("已准备 1/5");
});
test("folder backup reads back, survives reload, checks corruption and restores after explicit confirmation", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.showDirectoryPicker = () => navigator.storage.getDirectory();
  });
  await seed(page);
  await page.goto("/#settings");
  const box = page.locator(".folderBackup");
  await box.getByText("选择私有目录并启用自动备份").click();
  await expect(box).toContainText("上次校验通过");
  await page.reload();
  await box.getByText("查看文件夹版本").click();
  await box.getByText("校验文件", { exact: true }).first().click();
  await expect(box.getByRole("status")).toContainText("3 个岗位");
  await box.getByLabel("仅校验备份文件").setInputFiles({
    name: "partial.json",
    mimeType: "application/json",
    buffer: Buffer.from("{"),
  });
  await expect(box.getByRole("status")).toContainText("备份校验失败");
  await page.evaluate(async () => {
    const { changeState } = await import("/src/storage.js");
    await changeState((s) => ({ ...s, jobs: s.jobs.slice(0, 2) }));
  });
  await box.getByText("预览恢复").first().click();
  const count = () =>
    page.evaluate(async () => {
      const { readState } = await import("/src/storage.js");
      return (await readState()).jobs.length;
    });
  await expect(page.getByRole("dialog")).toContainText("3 个岗位");
  expect(await count()).toBe(2);
  await page.getByRole("button", { name: "替换并恢复" }).click();
  await expect.poll(count).toBe(3);
  await box.getByText("断开备份目录").click();
  await expect(box.getByText("选择私有目录并启用自动备份")).toBeVisible();
});
