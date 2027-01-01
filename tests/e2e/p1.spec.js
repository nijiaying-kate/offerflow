import { test, expect } from "@playwright/test";
async function seed(page) {
  await page.goto("/#plan");
  await expect(page.locator(".todayDesk")).toBeVisible();
  return page.evaluate(async () => {
    const { newJob, blankState, newResume } = await import("/src/model.js");
    const { changeState } = await import("/src/storage.js");
    const job = newJob({
      company: "Demo Lab",
      role: "Data Engineer",
      status: "to_apply",
      job_link: "https://example.org/demo",
      notes: "keep original",
    });
    const other = newJob({ company: "Demo Lab", role: "Other" });
    const resume = { ...newResume(job), resume_draft: "SQL pipeline" };
    const updated = new Date().toISOString();
    const mail = [job, other].map((j, i) => ({
      id: "mail" + i,
      jobId: j.id,
      source: "paste",
      subject: "Invite " + i,
      from: "Example",
      body: "Test invitation",
      receivedAt: "",
      updated,
      actions: [
        {
          kind: "interview",
          at: "",
          evidence: "",
          done: false,
          uncertain: true,
        },
      ],
    }));
    const interviewNotes = [
      {
        id: "first",
        jobId: job.id,
        round: "Screen",
        role: "Data Engineer",
        questions: "Which database?",
        feedback: "More examples",
        improve: "Show SQL",
        example: "",
        intro: "",
        updated,
      },
    ];
    await changeState(() => ({
      ...blankState(),
      jobs: [job, other],
      mail,
      interviewNotes,
      resumes: [resume],
    }));
    return job.id;
  });
}
test("existing roles can start a workflow in place and carry prior rounds into preparation", async ({
  page,
}) => {
  const id = await seed(page);
  let calls = 0;
  await page.route("**/_journeyAI", (route) => {
    calls++;
    expect(route.request().postDataJSON().kind).toBe("fit");
    return route.fulfill({
      json: {
        decision: "review",
        evidence: "SQL",
        gaps: "Cloud",
        recommendation: "prioritize",
        strength: "Built ETL",
        risk: "Cloud required",
        nextStep: "Prepare example",
      },
    });
  });
  await page.goto("/#journey/" + id);
  const hub = page.locator(".jobHub");
  await hub.getByText("启用求职全流程").click();
  await hub
    .getByLabel("流程岗位描述")
    .fill("Build SQL pipelines for analytics");
  await hub.getByText("保存并启用流程").click();
  await hub.getByText("更新 AI 投递建议").click();
  await hub.getByText(/AI 使用范围/).click();
  await hub.getByLabel("基础简历").selectOption({ index: 1 });
  expect(calls).toEqual(0);
  await hub.getByText("确认调用 AI").click();
  await expect(hub.locator(".decisionCard")).toContainText("优先投递");
  await expect(hub.locator(".decisionCard")).toContainText("Built ETL");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(hub).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await hub.getByText("准备下一轮面试").click();
  await expect(page.getByLabel("关联岗位")).toHaveValue(id);
  await expect(page.getByLabel("面试轮次")).toHaveValue("");
  const packet = page.locator(".prep-link .jobPacket");
  await packet.getByText(/关联邮件/).click();
  await expect(packet).toContainText("Invite 0");
  await expect(packet).not.toContainText("Invite 1");
  await packet.getByText(/历轮面试/).click();
  await packet.getByText(/Screen/).click();
  await expect(packet).toContainText("Which database?");
  await packet.getByText("岗位原文与企业研究").click();
  await expect(packet).toContainText("keep original");
  await expect(packet).toContainText("Build SQL pipelines");
  expect(calls).toBe(1);
});
test("verified multilingual statements can be linked and individually refreshed after review", async ({
  page,
}) => {
  await seed(page);
  await page.goto("/#materials/facts");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click({ timeout: 5000 });
  await click("新增中文事实");
  await page.getByLabel("事实标题").fill("Latency");
  await page.getByLabel("事实表述").fill("延迟降低 12%");
  await page.getByLabel("事实来源").fill("Trial A");
  await page.getByLabel("我已核实表述及数字").check();
  await click("保存事实");
  await click("补充英文");
  await page.getByLabel("事实表述").fill("Reduced latency by 12%");
  await page.getByLabel("我已核实表述及数字").check();
  await click("保存事实");
  await expect(
    page.getByText("Reduced latency by 12%", { exact: true }),
  ).toBeVisible();
  await page.goto("/#resumes");
  await page.locator(".rs-more > summary").click();
  await page.getByText(/引用已核实事实/).click();
  await page.getByLabel("引用语言").selectOption("en");
  await click("引用到文末");
  await expect(page.getByLabel("简历正文")).toHaveValue(
    "SQL pipeline\n\nReduced latency by 12%",
  );
  await expect(page.getByText("已保存", { exact: true })).toBeVisible();
  await click("保存投递快照");
  await expect(page.getByText("只读快照", { exact: true })).toBeVisible();
  await page.goto("/#materials/facts");
  await click("编辑英文");
  await page.getByLabel("事实表述").fill("Reduced latency by 15%");
  await page.getByLabel("我已核实表述及数字").check();
  await click("保存事实");
  await expect(page.getByText(/各语言版本的数字不同/)).toBeVisible();
  await expect(page.getByText(/留档 · Demo Lab/)).toBeVisible();
  await page.getByRole("button", { name: /Demo Lab.*待复核/ }).click();
  await expect(page.getByLabel("简历正文")).toHaveValue(/12%/);
  await page.locator(".rs-more > summary").click();
  await page.getByText(/引用已核实事实/).click();
  await click("确认更新此处");
  await expect(page.getByLabel("简历正文")).toHaveValue(/15%/);
  await expect(page.getByText("已保存", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("简历正文")).toHaveValue(/15%/);
  await page.locator(".rs-more > summary").click();
  await page.getByText(/引用已核实事实/).click();
  await page.getByText("切换为中文").click();
  await click("确认替换为中文");
  await expect(page.getByLabel("简历正文")).toHaveValue(/延迟降低 12%/);
  await expect(page.getByText("已保存", { exact: true })).toBeVisible();
  const frozen = await page.evaluate(async () => {
    const { readState } = await import("/src/storage.js");
    return (await readState()).resumes.find((r) => r.captured_at);
  });
  expect(frozen.resume_draft).toContain("Reduced latency by 12%");
  expect(frozen.fact_links[0].lang).toEqual("en");
});
