import { test, expect } from "@playwright/test";
async function seed(page) {
  await page.goto("/#plan");
  await expect(page.locator(".ofPilot")).toBeVisible();
  const ids = await page.evaluate(async () => {
    const { newJob, newMaterial, blankState } = await import("/src/model.js");
    const { changeState } = await import("/src/storage.js");
    const jobs = ["Aster", "Rose", "Willow"].map((company, i) =>
      newJob({
        company,
        role: "Data Analyst",
        local_favorite: true,
        job_link: "https://example.org/" + i,
        journey: {
          jd: "Must know SQL for analytics",
          log: [],
          due: "",
          research: "",
        },
      }),
    );
    await changeState(() => ({
      ...blankState(),
      jobs,
      materials: [
        { ...newMaterial(), title: "SQL", body: "SQL project example" },
      ],
      memory: { salary: "Private salary" },
    }));
    return jobs.map((j) => j.id);
  });
  await page.reload();
  await expect(page.locator(".ofPilot")).toBeVisible();
  return ids;
}
const read = (page) =>
  page.evaluate(async () => (await import("/src/storage.js")).readState());
test("local daily actions, consent, per-device cap, batch resume and reuse", async ({
  page,
}) => {
  const calls = [];
  await page.route("**/_journeyAI", (route) => {
    calls.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        decision: "proceed",
        recommendation: "try",
        evidence: "SQL proof",
      },
    });
  });
  await seed(page);
  const box = page.locator(".ofPilot");
  await box.getByText(/今日简报/).click();
  await expect(box.getByText("开始今天的计划")).toBeVisible();
  await box.getByLabel("告诉主控你的求职目标").fill("帮我对比数据分析岗位");
  await box.getByLabel("规划任务").click();
  await expect(box.locator(".ofCompare")).toHaveCount(3);
  await box.getByLabel(/选择对比 Aster/).check();
  await box.getByLabel(/选择对比 Rose/).check();
  await box.locator(".ofTasks summary").click();
  await box.getByLabel("每日调用上限").fill("1");
  await box.getByText("保存上限").click();
  await expect(box.locator(".ofTasks summary")).toContainText("0/1");
  expect(calls).toHaveLength(0);
  await box.getByText(/批量评估/).click();
  await expect(box.getByRole("status")).toContainText("已达到今日调用上限");
  expect(calls).toHaveLength(1);
  await box.getByLabel("每日调用上限").fill("3");
  await box.getByText("保存上限").click();
  await expect(box.locator(".ofTasks summary")).toContainText("1/3");
  await box.getByText(/批量评估/).click();
  await expect(box.getByRole("status")).toContainText("复用 1 个");
  expect(calls).toHaveLength(2);
  expect(JSON.stringify(calls)).not.toContain("Private salary");
  expect(
    (await read(page)).jobs.filter((j) => j.journey.ai?.evidence),
  ).toHaveLength(2);
});
test("confirmed memory, routing in Japanese, independent cover letters and phone layout", async ({
  page,
}) => {
  const calls = [];
  await page.route("**/_journeyAI", (route) => {
    const data = route.request().postDataJSON();
    calls.push(data);
    return route.fulfill({ json: { document: "Demo 志望動機" } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page);
  await page.goto("/#materials/memory");
  await page.getByText(/待确认记忆/).click();
  await page.getByText("确认记住").click();
  await expect(page.getByLabel("目标岗位")).toHaveValue("Data Analyst");
  await page.goto("/#plan");
  const box = page.locator(".ofPilot");
  await box
    .getByLabel("告诉主控你的求职目标")
    .fill("帮我准备 Aster 的日语技术面试");
  await box.getByLabel("规划任务").click();
  await box.locator(".ofCompare button").first().click();
  const panel = page.locator(".ofController");
  await expect(panel.getByLabel("主控目标")).toHaveValue("practice");
  await expect(panel.getByLabel("面试重点")).toHaveValue(/技术面/);
  await expect(panel.getByLabel("材料语言")).toHaveValue("日本語");
  expect(calls).toHaveLength(0);
  await panel.locator(".ofWriter>summary").click();
  await panel.getByLabel("申请材料类型").selectOption("志望動機");
  await panel.getByText("确认生成 · 1 次调用").click();
  await expect(panel.getByText("Demo 志望動機")).toBeVisible();
  expect(calls[0].input.language).toBe("日本語");
  await page.reload();
  await expect(page.locator(".ofWriter>summary")).toContainText("1 版");
  expect((await read(page)).jobs[0].status).toBe("to_apply");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("Codex fallback can plan a task but cannot launch it or see the workspace", async ({
  page,
}) => {
  const calls = [];
  await page.route("**/_journeyAI", (route) => {
    calls.push(route.request().postDataJSON());
    return route.fulfill({
      json: { intent: "resume", query: "Willow", language: "English" },
    });
  });
  await seed(page);
  const box = page.locator(".ofPilot");
  await box.getByLabel("告诉主控你的求职目标").fill("试试英文版");
  await box.getByText(/仅发送输入/).click();
  await expect(box.locator(".ofCompare")).toHaveCount(1);
  expect(calls).toEqual([{ kind: "intent", input: { text: "试试英文版" } }]);
  await box.locator(".ofCompare button").click();
  await expect(page.getByLabel("主控目标")).toHaveValue("resume");
  await expect(page.getByLabel("材料语言")).toHaveValue("English");
  expect(calls).toHaveLength(1);
});
test("a deep run retries one failed step, reviews once more and preserves both resume drafts", async ({
  page,
}) => {
  const [id] = await seed(page);
  const calls = [];
  let reviews = 0,
    attempts = 0;
  await page.route("**/_journeyAI", (route) => {
    const { kind, input } = route.request().postDataJSON();
    calls.push(kind);
    if (kind === "fit" && !attempts++)
      return route.fulfill({ status: 502, json: {} });
    const resume = input.revision ? "Revised SQL" : "Original SQL";
    const result = {
      brief: { brief: "Requirements" },
      fit: { decision: "proceed", recommendation: "try", evidence: "SQL" },
      prepare: { resume, citations: [{ quote: resume, ids: ["S1"] }] },
      audit: {
        verdict: kind === "audit" && !reviews++ ? "revise" : "pass",
        feedback: "Review evidence",
      },
    }[kind];
    return route.fulfill({ json: result });
  });
  await page.goto("/#journey/" + id);
  const panel = page.locator(".ofController");
  await panel.locator(".ofTasks summary").click();
  await panel.getByLabel("运行策略").selectOption("deep");
  await panel.getByLabel("主控目标").selectOption("resume");
  await expect(panel).toContainText("预计新增 4 次调用");
  await panel.getByText("执行计划").click();
  await panel.getByText("重试下一步").click();
  await expect(page.locator(".stageStatus")).toContainText("单步已完成");
  expect(calls).toEqual(["brief", "fit", "fit"]);
  await panel.getByText("执行计划").click();
  await expect(panel).toContainText("上次简历复核 · 通过");
  expect(calls).toEqual([
    "brief",
    "fit",
    "fit",
    "prepare",
    "audit",
    "prepare",
    "audit",
  ]);
  const s = await read(page);
  expect(s.resumes.map((r) => r.resume_draft)).toEqual([
    "Original SQL",
    "Revised SQL",
  ]);
  expect(s.jobs[0].status).toBe("to_apply");
});
