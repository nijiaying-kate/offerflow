import { test, expect } from "@playwright/test";
async function setup(page) {
  await page.goto("/#plan");
  await expect(page.locator(".ofPilot")).toBeVisible();
  const id = await page.evaluate(async () => {
    const { blankState, newJob, newResume, today } =
      await import("/src/model.js");
    const { offset } = await import("/src/daily.js");
    const { formFor, requirements } = await import("/src/kitRules.js");
    const { changeState } = await import("/src/storage.js");
    const { newAction } = await import("/src/mail.js");
    const j = newJob({
      company: "Aster Labs",
      role: "Researcher",
      source: "日本官网",
      journey: { jd: "SQL", research: "Data", log: [], due: "" },
    });
    const z = newJob({
      company: "Aster Systems",
      role: "Researcher",
      source: "国内官网",
    });
    const t = new Date().toISOString();
    const cv = {
      ...newResume(j),
      name: "SQL version",
      original: { name: "Aster.pdf", ext: "pdf", data: "JVBERi0=" },
      resume_draft: "Created SQL tools",
    };
    const f = {
      ...formFor(j),
      updated: t,
      resumeId: cv.id,
      checks: requirements(j, formFor(j)),
    };
    const m = {
      id: "note",
      subject: "Aster Labs｜ES、适性考试和 AI 面试完成期限",
      source: "paste",
      from: "test",
      body: "",
      jobId: j.id,
      receivedAt: t,
      updated: t,
      actions: ["deadline", "interview", "assessment"].map((kind) => ({
        ...newAction(),
        at: offset(today(), 2) + "T23:59",
        uncertain: false,
        kind,
      })),
    };
    await changeState(() => ({
      ...blankState(),
      mail: [m],
      jobs: [j, z],
      resumes: [cv],
      applicationForms: [f],
    }));
    return j.id;
  });
  await page.reload();
  await expect(page.locator(".focusCard")).toBeVisible();
  return id;
}
const read = (page) =>
  page.evaluate(async () => (await import("/src/storage.js")).readState());
const button = (p, name) => p.getByRole("button", { name, exact: true });
const panel = (p, name) =>
  p.locator(".ofAssist>summary").filter({ hasText: name }).click();
test("preview a local planning directive and check one preparatory step without changing the original deadline", async ({
  page,
}) => {
  await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const pilot = page.locator(".ofPilot");
  const original = (await read(page)).mail;
  await pilot.getByLabel("告诉主控你的求职目标").fill("这周优先准备 Aster");
  await pilot.getByLabel("规划任务").click();
  await expect(pilot.getByLabel("优先关键词")).toHaveValue("Aster");
  expect((await read(page)).planning).toBeUndefined();
  await button(pilot, "采用安排").click();
  await expect(page.locator(".focusCard")).toContainText("重点 Aster");
  await page.getByLabel("今日可用时间").selectOption("rest");
  await expect(page.locator(".focusRow")).toHaveCount(1);
  await panel(page, "倒排计划");
  const plan = page.locator(".p5Plan");
  await plan.locator("summary").filter({ hasText: "Aster Labs" }).click();
  const step = plan.getByRole("checkbox", { name: /核实资格/ });
  await step.click();
  await expect(step).toBeChecked();
  await expect
    .poll(async () => (await read(page)).planning?.completed?.length)
    .toBe(1);
  expect((await read(page)).mail).toEqual(original);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.reload();
  await expect(page.locator(".focusCard")).toContainText("重点 Aster");
  await expect(page.getByLabel("今日可用时间")).toHaveValue("rest");
});
test("pin one company without absorbing similarly named jobs", async ({
  page,
}) => {
  const id = await setup(page);
  await page.goto("/#journey/" + id);
  await panel(page, "企业档案");
  const team = page.locator(".ofAssist").filter({ hasText: "企业档案" });
  await button(team, "☆ 设为重点企业").click();
  await expect(team).toContainText("已设为重点企业");
  await expect(team).not.toContainText("Aster Systems");
  await expect(team).toContainText("测评完成期限");
  await page.goto("/#materials");
  await panel(page, "求职计划与重点企业");
  await expect(
    page.locator(".ofAssist").filter({ hasText: "重点企业" }),
  ).toContainText("Aster Labs");
  expect((await read(page)).planning.targets).toEqual(["Aster Labs"]);
});
test("review a package on mobile, then detect a subsequent edit", async ({
  page,
}) => {
  const id = await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#applications");
  await panel(page, "申请审核中心");
  const desk = page.locator(".ofAssist").filter({ hasText: "申请审核中心" });
  await desk.getByLabel("审核岗位", { exact: true }).selectOption(id);
  await desk.getByLabel("审核意见").fill("Checked");
  await button(desk, "放入待审核").click();
  page.once("dialog", (d) => d.accept());
  await button(desk, "本人确认审核通过").click();
  await expect(desk.locator("b").first()).toContainText("审核通过");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.evaluate(async () => {
    const { changeState } = await import("/src/storage.js");
    await changeState((s) => ({
      ...s,
      resumes: s.resumes.map((r) => ({ ...r, resume_draft: "Edited text" })),
    }));
  });
  await expect(desk.locator("b").first()).toContainText("重新交审");
  const s = await read(page);
  expect(s.jobs[0].applied_date).toBeFalsy();
  expect(s.applicationReviews[0].note).toBe("Checked");
  await button(desk, "打开岗位申请包").click();
  await page.getByText("审核本次材料", { exact: true }).click();
  await expect(page.locator(".kit")).toContainText("重新交审");
});
test("completion limits do not conflict and can be corrected to appointments", async ({
  page,
}) => {
  await setup(page);
  await page.locator(".focusRow").first().getByRole("button").click();
  await expect(page.getByLabel("时间含义 2")).toBeVisible();
  await page.getByLabel("时间含义 2").selectOption("meeting");
  await page.getByLabel("时间含义 3").selectOption("meeting");
  await button(page, "保存邮件与安排").click();
  await expect(page.getByText(/1 组时间冲突/)).toBeVisible();
  expect((await read(page)).mail[0].actions[1].timeType).toBe("meeting");
});
