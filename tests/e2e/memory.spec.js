import { test, expect } from "@playwright/test";

async function seed(page) {
  await page.goto("/#materials/memory");
  await expect(page.locator(".ofMemory")).toBeVisible();
  return page.evaluate(async () => {
    const { blankState, newJob, newMaterial, newResume } =
      await import("/src/model.js");
    const { changeState } = await import("/src/storage.js");
    const job = newJob({
      company: "Demo",
      role: "Data Scientist",
      job_link: "https://example.org/work",
      journey: {
        jd: "Machine learning with Python",
        research: "",
        log: [],
        due: "",
      },
    });
    const updated = new Date().toISOString();
    await changeState(() => ({
      ...blankState(),
      jobs: [job],
      materials: [
        { ...newMaterial(), title: "Notebook", body: "機械学習 Demo project" },
      ],
      library: [
        {
          key: "skills",
          value: "Python confirmed",
          source: "Story",
          lang: "en",
          verified: true,
          updated,
        },
      ],
      resumes: [
        { ...newResume(), name: "Other", resume_draft: "Python unselected" },
      ],
      interviewNotes: [
        {
          id: "i",
          jobId: job.id,
          role: job.role,
          round: "Demo interview",
          intro: "",
          example: "",
          questions: "",
          feedback: "Explain Python outcomes",
          improve: "",
          updated,
        },
      ],
    }));
    return job.id;
  });
}
const read = (page) =>
  page.evaluate(async () => (await import("/src/storage.js")).readState());
test("local search, opt-in, backup and reset preserve original evidence", async ({
  page,
}) => {
  let calls = 0;
  await page.route("**/_journeyAI", (route) => {
    calls++;
    return route.abort();
  });
  const id = await seed(page);
  await page.getByLabel("按岗位检索").selectOption(id);
  await expect(page.locator(".ofMemory")).toContainText("Notebook");
  await page.getByLabel("目标城市").fill("東京、上海");
  await page.getByLabel(/允许 AI 在分析岗位/).check();
  await page.getByText("保存偏好", { exact: true }).click();
  await expect
    .poll(async () => (await read(page)).memory?.cities)
    .toBe("東京、上海");
  await page
    .locator(".ofMemory summary")
    .filter({ hasText: "Demo interview" })
    .first()
    .click();
  await page.getByText("摘录为经验草稿").first().click();
  await expect(page.getByLabel("经验内容")).toHaveValue(
    "Explain Python outcomes",
  );
  await page.getByLabel("允许相关面试 AI 使用这条经验").check();
  await page.getByText("确认保存经验").click();
  await expect(page.getByText("编辑经验")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("目标城市")).toHaveValue("東京、上海");
  await page.getByText("停用", { exact: true }).click();
  await expect(page.getByText("启用", { exact: true })).toBeVisible();
  const restored = await page.evaluate(async () => {
    const { readState, changeState, saveVersion, listVersions } =
      await import("/src/storage.js");
    const { blankState } = await import("/src/model.js");
    await saveVersion("manual");
    const id = (await listVersions())[0].id;
    await changeState(() => blankState(), { replaceUsage: {} });
    const cleared = !(await readState()).memory;
    await changeState(() => blankState(), { restoreId: id });
    const s = await readState();
    return { cleared, memory: s.memory, jobs: s.jobs.length };
  });
  expect(restored).toMatchObject({
    cleared: true,
    memory: {
      includeFacts: true,
      cities: "東京、上海",
      lessons: [{ active: false }],
    },
    jobs: 1,
  });
  await page.reload();
  await page.setViewportSize({ width: 360, height: 820 });
  await expect(page.getByText("删除经验")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  page.on("dialog", (d) => d.accept());
  await page.getByText("删除经验").click();
  await expect
    .poll(async () => (await read(page)).memory.lessons.length)
    .toBe(0);
  expect((await read(page)).interviewNotes).toHaveLength(1);
  expect(calls).toBe(0);
});
test("the controller stops on a risk, reuses fit, explains citations and invalidates changed evidence", async ({
  page,
}) => {
  const id = await seed(page);
  const requests = [];
  await page.route("**/_journeyAI", (route) => {
    const { kind, input } = route.request().postDataJSON();
    requests.push({ kind, input });
    return route.fulfill({
      json: {
        brief: { brief: "Overview" },
        fit: {
          decision: "review",
          recommendation: "verify",
          evidence: "Project",
          risk: "Inspect work permit",
        },
        prepare: {
          resume: "Built a model",
          citations: [{ quote: "Built a model", ids: ["S1"] }],
        },
      }[kind],
    });
  });
  await page.goto("/#journey/" + id);
  const panel = page.locator(".ofController");
  await panel.getByText(/AI 使用范围/).click();
  await expect(panel.getByLabel("候选人资料预览")).toHaveValue(/機械学習/);
  await panel.getByText("执行计划").click();
  await expect(page.locator(".stageStatus")).toContainText("2 步已处理");
  expect(requests.map((r) => r.kind)).toEqual(["brief", "fit"]);
  expect(requests[1].input.profile).toContain("機械学習");
  expect(JSON.stringify(requests)).not.toMatch(
    /Python confirmed|Python unselected|Explain Python outcomes/,
  );
  await panel.getByLabel("主控目标").selectOption("resume");
  await panel.getByText("执行计划").click();
  await expect(panel.getByText(/简历来源核对/)).toContainText("1 条");
  await panel.getByText(/简历来源核对/).click();
  await panel.getByText("Built a model", { exact: true }).click();
  await expect(panel.getByText(/Notebook · 機械学習/)).toBeVisible();
  expect(requests.map((r) => r.kind)).toEqual(["brief", "fit", "prepare"]);
  await page.reload();
  await expect(panel.getByText(/简历来源核对/)).toContainText("1 条");
  await page.evaluate(async () => {
    const { changeState } = await import("/src/storage.js");
    await changeState((s) => ({
      ...s,
      materials: [{ ...s.materials[0], body: "Python new source" }],
    }));
  });
  await expect(panel.getByText(/简历来源核对/)).toContainText("待复核");
  expect((await read(page)).resumes).toHaveLength(2);
});
test("daily plans stay local and an interrupted request leaves no generated job edits", async ({
  page,
}) => {
  const id = await seed(page);
  await page.getByLabel("目标岗位").fill("Data Scientist");
  await page.getByText("保存偏好", { exact: true }).click();
  await expect
    .poll(async () => (await read(page)).memory?.roles)
    .toBe("Data Scientist");
  let calls = 0;
  let release;
  const wait = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/_journeyAI", async (route) => {
    calls++;
    await wait;
    await route.fulfill({ json: { brief: "Late result" } }).catch(() => {});
  });
  await page.goto("/#plan");
  await page.getByText("主控建议 · 查看安排依据").click();
  await expect(page.locator(".dailyDispatch")).toContainText(
    "目标岗位 · data scientist",
  );
  await page.locator(".dailyDispatch button").first().click();
  await expect(page).toHaveURL(new RegExp(id));
  expect(calls).toBe(0);
  await page.getByText("执行计划", { exact: true }).click();
  await expect.poll(() => calls).toBe(1);
  await page.getByText("停止调度", { exact: true }).click();
  release();
  await expect(page.locator(".stageStatus")).toContainText("已停止");
  expect((await read(page)).jobs[0].journey.ai).toBeUndefined();
  expect(calls).toBe(1);
});
test("the mobile specialist panel routes public research and interview handoff without sending the profile", async ({
  page,
}) => {
  const id = await seed(page),
    calls = [];
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/_journeyAI", async (route) => {
    const data = route.request().postDataJSON();
    calls.push(data);
    await route.fulfill({
      json:
        data.kind === "research"
          ? { report: "Public news", sources: "https://example.org/news" }
          : { prep: "Questions", question: "What did you build?" },
    });
  });
  await page.goto("/#journey/" + id);
  const panel = page.locator(".ofController");
  await panel.getByLabel("主控目标").selectOption("research");
  await panel.locator(".agentPanel > summary").click();
  await expect(panel.locator(".agentRow")).toHaveCount(6);
  await expect(panel.locator(".agentPanel summary")).toContainText("1 / 6");
  await panel.getByText("执行计划").click();
  await expect(page.locator(".stageStatus")).toContainText("1 步已处理");
  expect(calls).toEqual([
    { kind: "research", input: { company: "Demo", role: "Data Scientist" } },
  ]);
  await panel.getByLabel("主控目标").selectOption("briefing");
  await panel.getByText("执行计划").click();
  await expect(page.locator(".stageStatus")).toContainText("复用 1 步");
  expect(calls.map((c) => c.kind)).toEqual(["research", "practice"]);
  expect(calls[1].input.report).toBe("Public news");
  expect(calls[1].input.profile).toBeUndefined();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
