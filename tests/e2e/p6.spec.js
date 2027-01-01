import { test, expect } from "@playwright/test";
import JSZip from "jszip";
async function seed(page) {
  await page.goto("/#plan");
  await expect(page.locator(".focusCard")).toBeVisible();
  const id = await page.evaluate(async () => {
    const { blankState, newJob, newResume, today } =
      await import("/src/model.js");
    const { changeState } = await import("/src/storage.js");
    const { offset } = await import("/src/daily.js");
    const { newAction } = await import("/src/mail.js");
    const job = newJob({
      company: "Example Labs",
      role: "Data Scientist",
      source: "Mynavi",
      status: "to_apply",
      job_link: "https://example.org/jobs/123",
      journey: { jd: "Python analysis", log: [], research: "", due: "" },
    });
    const cv = {
      ...newResume(),
      name: "Analyst",
      resume_draft: "Built a Python tool",
    };
    const m = {
      id: "example",
      jobId: job.id,
      subject: "Example Labs · ES 和 AI 面试截止",
      from: "",
      source: "paste",
      body: "PRIVATE MAIL",
      receivedAt: "",
      updated: new Date().toISOString(),
      actions: ["deadline", "assessment", "interview"].map((kind) => ({
        ...newAction(),
        at: offset(today(), 1) + "T18:00",
        kind,
        uncertain: false,
        timeType: "deadline",
      })),
    };
    await changeState(() => ({
      ...blankState(),
      jobs: [job],
      resumes: [cv],
      mail: [m],
    }));
    localStorage.setItem("journeyBase", cv.id);
    return job.id;
  });
  await page.reload();
  await expect(page.locator(".focusRow").first()).toContainText("Example Labs");
  return id;
}
const read = (page) =>
  page.evaluate(async () => (await import("/src/storage.js")).readState());
test("deadline links and actual progress agree with the 14 day plan on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page);
  const metric = page.locator(".deskMetrics button").nth(1);
  await expect(metric).toContainText("1");
  await metric.click();
  await expect(page.locator(".limitLine button")).toHaveCount(3);
  await page.getByLabel("今日可用时间").selectOption("30");
  await expect(page.locator(".focusCard")).toContainText("超出预算");
  await expect(page.locator(".focusCard")).toContainText("另有时长待核实");
  const plan = page.locator(".p5Plan");
  await plan.locator(":scope > summary").click();
  await plan.locator("summary").filter({ hasText: "Example Labs" }).click();
  page.once("dialog", (d) => d.accept());
  await plan.getByRole("button", { name: /确认已完成.*材料/ }).click();
  await expect
    .poll(async () => (await read(page)).mail[0].actions[0].done)
    .toBe(true);
  await expect(page.locator(".focusRow small")).not.toContainText("报名");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect((await read(page)).jobs[0].status).toBe("to_apply");
});
test("sets a scoped hold from the employer dossier", async ({ page }) => {
  const id = await seed(page);
  await page.goto("/#journey/" + id);
  await page
    .locator(".ofAssist>summary")
    .filter({ hasText: "企业档案" })
    .click();
  await page.locator("summary").filter({ hasText: "求职策略 · 默认" }).click();
  await page.getByLabel("生效范围").selectOption("batch");
  await page.getByLabel("招聘批次", { exact: true }).fill("Spring");
  await page.getByLabel("策略类型").selectOption("dream");
  await page.getByLabel(/等简历修订后再交审/).check();
  await page.getByRole("button", { name: "保存策略" }).click();
  await expect(page.getByText("求职策略 · 梦想企业 · 暂停交审")).toBeVisible();
  await page.goto("/#plan");
  await expect(page.locator(".focusCard")).toContainText("解除暂缓");
  expect((await read(page)).planning.batches[id]).toBe("Spring");
});
test("one action runs scoped specialists and a form draft, reuses output, then checks a new upload", async ({
  page,
}) => {
  await seed(page);
  const calls = [];
  const outputs = {
    brief: { brief: "Analysis" },
    fit: { decision: "proceed", evidence: "Python" },
    research: { report: "Lab", sources: "https://example.org/research" },
    strategy: { strategy: "Data" },
    prepare: {
      resume: "Built a Python tool",
      citations: [{ quote: "Built a Python tool", ids: ["S1"] }],
    },
    apply: { checks: "Check", letter: "Application draft" },
    practice: { prep: "Practice", question: "Why?" },
    compose: { document: "ES draft" },
  };
  await page.route("**/_journeyAI", async (route) => {
    const { kind, input } = route.request().postDataJSON();
    expect(JSON.stringify(input)).not.toContain("PRIVATE MAIL");
    if (kind === "research")
      expect(Object.keys(input).sort()).toEqual(["company", "role"]);
    calls.push(kind);
    await route.fulfill({ json: outputs[kind] });
  });
  const box = page.locator(".dailyTeam");
  await box.locator("summary").first().click();
  await box.getByRole("button", { name: /Example Labs/ }).click();
  await box.getByLabel(/ES \/ 网申题目/).fill("自己PR 400文字");
  expect(calls).toEqual([]);
  const button = box.getByRole("button", { name: "帮我准备", exact: true });
  await button.click();
  await expect(box.getByRole("status")).toContainText("7 步已处理");
  expect(calls).toEqual(Object.keys(outputs));
  const data = await read(page);
  expect(data.jobs[0].journey.ai.documents[0].body).toBe("ES draft");
  expect(data.jobs[0].status).toBe("to_apply");
  expect(data.resumes[0].resume_draft).toBe("Built a Python tool");
  await button.click();
  await expect(box.getByRole("status")).toContainText("复用");
  expect(calls.length).toBe(8);
  await page.goto("/#resumes");
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Created a Python pipeline</w:t></w:r></w:p></w:body></w:document>',
  );
  await page.getByRole("button", { name: "上传简历" }).click();
  await page.getByLabel("选择简历文件").setInputFiles({
    name: "Analyst-v2.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: await zip.generateAsync({ type: "nodebuffer" }),
  });
  await expect(page.locator("dialog .impact")).toContainText("1 个岗位待核对");
  await page.getByRole("button", { name: "保存到基础简历" }).click();
  await expect(page.locator(".rs .impact")).toContainText("更新面试回答");
  expect((await read(page)).jobs).toEqual(data.jobs);
});
