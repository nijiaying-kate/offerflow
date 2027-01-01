import { test, expect } from "@playwright/test";
async function setup(page) {
  const calls = [];
  await page.route("**/_journeyAI", (route) => {
    const { kind, input } = route.request().postDataJSON();
    calls.push({ kind, input });
    return route.fulfill({
      json: {
        compose: { document: "SQL focus" },
        rewrite: { paragraph: "Designed SQL models" },
        interview: {
          question: input.answer ? "What changed?" : "Which baseline?",
          feedback: input.answer ? "Verify your baseline" : "",
        },
        debrief: { report: "Practice baseline comparisons" },
      }[kind],
    });
  });
  await page.goto("/#plan");
  await expect(page.locator(".ofPilot")).toBeVisible();
  const id = await page.evaluate(async () => {
    const { blankState, newJob, newResume, newMaterial } =
      await import("/src/model.js");
    const { changeState } = await import("/src/storage.js");
    const j = newJob({
      company: "Demo",
      role: "Data Scientist",
      journey: { jd: "SQL Python", research: "", due: "", log: [] },
    });
    const r = {
      ...newResume(j),
      resume_draft: "Developed SQL models\nSecond line stays",
    };
    j.journey.ai = { resumeId: r.id };
    const b = newJob({
      company: "Demo",
      role: "AI Engineer",
      source: "LinkedIn",
    });
    await changeState(() => ({
      ...blankState(),
      jobs: [j, b],
      resumes: [r],
      materials: [{ ...newMaterial(), title: "SQL", body: "SQL project" }],
    }));
    return j.id;
  });
  await page.reload();
  await expect(page.locator(".ofPilot")).toBeVisible();
  return { id, calls };
}
const read = (page) =>
  page.evaluate(async () => (await import("/src/storage.js")).readState());
const open = (page, text) =>
  page.locator(".ofAssist>summary").filter({ hasText: text }).click();
const click = (page, name) =>
  page.getByRole("button", { name, exact: true }).click();
test("daily plan, dynamic profile and employer history use local records", async ({
  page,
}) => {
  const { id, calls } = await setup(page);
  await open(page, "本周复盘");
  await page.locator(".ofAssist").filter({hasText:"本周复盘"}).locator("input[type=checkbox]").first().check();
  await expect
    .poll(async () => (await read(page)).weeklyActions?.length)
    .toBe(1);
  await page.goto("/#materials/memory");
  await open(page, "求职画像");
  await page.getByLabel("画像参考岗位").selectOption(id);
  await expect(page.locator(".ofAssist strong")).toContainText(
    "Data Scientist",
  );
  await click(page, "生成定位稿 · 1 次调用");
  await expect(page.getByText("SQL focus", { exact: true })).toBeVisible();
  expect(calls[0].input.profile).toContain("SQL project");
  await page.goto("/#journey/" + id);
  await open(page, "企业档案");
  const dossier=page.locator(".ofAssist").filter({hasText:"企业档案"});
  await expect(dossier).toContainText("2 个岗位记录");
  await expect(dossier).toContainText("AI Engineer");
  expect(calls).toHaveLength(1);
});
test("paragraph locks and lengths protect original draft", async ({ page }) => {
  const { calls } = await setup(page);
  await page.goto("/#resumes");
  await open(page, "简历诊断");
  await page.getByLabel("选择改写段落").selectOption("1");
  await page.getByLabel("锁定此段").check();
  await expect(page.getByText("改写本段 · 1 次调用")).toHaveCount(0);
  await page.getByLabel("选择改写段落").selectOption("0");
  await page.getByLabel("改写字数上限").fill("15");
  await click(page, "改写本段 · 1 次调用");
  await expect(page.getByText("采纳并另存新版")).toBeDisabled();
  expect(calls[0].input.excerpt).toBe("Developed SQL models");
  await page.getByLabel("改写预览").fill("Built SQL");
  await click(page, "采纳并另存新版");
  await expect.poll(async () => (await read(page)).resumes.length).toBe(2);
  const [a, b] = (await read(page)).resumes;
  expect(a.resume_draft).toBe("Developed SQL models\nSecond line stays");
  expect(b.resume_draft).toBe("Built SQL\nSecond line stays");
  expect(b.lockedParagraphs[0].start).toBe(10);
});
test("local form helper respects Japanese byte limits, reuses confirmed answers and fits on mobile", async ({
  page,
}) => {
  const { calls } = await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#applications");
  await open(page, "网申助手");
  await page.getByLabel("网申题目").fill("研究内容（必須・6バイト）");
  await click(page, "识别题目");
  await page.getByLabel("本地答案 1").fill("研究者");
  await expect(page.getByText("复制正文", { exact: true })).toBeDisabled();
  await page.getByLabel("本地答案 1").fill("研究");
  await click(page, "确认收录答案");
  await expect.poll(async () => (await read(page)).answerBank?.length).toBe(1);
  await page.getByLabel("本地答案 1").fill("");
  await page.getByText("可复用答案 · 1").click();
  await click(page, "填入本题");
  await expect(page.getByLabel("本地答案 1")).toHaveValue("研究");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.goto("/#materials/answers");
  await open(page, "已确认的申请答案");
  await expect(page.locator(".ofAssist")).toContainText("研究内容");
  expect(calls).toHaveLength(0);
});
test("mock interview asks follow-ups, saves a separate report without changing real interviews", async ({
  page,
}) => {
  const { id, calls } = await setup(page);
  await page.goto("/#interview/" + id + "/new");
  await open(page, "模拟面试");
  await page.getByLabel("模拟语言").selectOption("English");
  await page.getByLabel("压力追问").check();
  await click(page, "开始模拟面试");
  await page.getByLabel("本轮模拟回答").fill("Tested SQL");
  await click(page, "点评并追问");
  await expect(page.getByText("What changed?")).toBeVisible();
  await click(page, "结束并生成复盘 · 1 题");
  await click(page, "保存模拟记录");
  await expect
    .poll(async () => (await read(page)).mockSessions?.length)
    .toBe(1);
  const s = await read(page);
  expect(s.interviewNotes || []).toEqual([]);
  expect(s.jobs[0].status).toBe("to_apply");
  expect(calls[1].input.focus).toContain("压力追问");
  expect(calls[2].input.history).toEqual([
    { question: "Which baseline?", answer: "Tested SQL" },
  ]);
  expect(calls[2].input.resume).toBeUndefined();
  await page.reload();
  await open(page, "模拟面试");
  await expect(page.locator(".ofAssist")).toContainText(
    "Practice baseline comparisons",
  );
});
test("overlong AI answers can be shortened locally without losing the original", async ({
  page,
}) => {
  const { id, calls } = await setup(page);
  await page.goto("/#journey/" + id);
  const panel = page.locator(".ofController");
  await panel.locator(".ofWriter>summary").click();
  await panel.getByLabel("申请材料要求").fill("志望動機 4文字以内");
  await expect(panel.getByLabel("申请材料类型")).toHaveValue("志望動機");
  await click(page, "确认生成 · 1 次调用");
  await expect(
    panel.getByRole("button", { name: "复制正文", exact: true }),
  ).toBeDisabled();
  await click(page, "修订副本");
  await panel.getByLabel("申请稿本地修订").fill("研究");
  await click(page, "保存独立版本");
  await expect(panel.locator(".ofWriter>summary")).toContainText("2 版");
  const docs = (await read(page)).jobs[0].journey.ai.documents;
  expect(docs.map((d) => d.body)).toEqual(["研究", "SQL focus"]);
  expect(docs[0]).toMatchObject({ language: "日本語", limit: 4 });
  expect(calls).toHaveLength(1);
});
