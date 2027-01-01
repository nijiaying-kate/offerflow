import { test, expect } from "@playwright/test";
async function setup(page) {
  const calls = [];
  await page.route("**/_journeyAI", (r) => {
    const data = r.request().postDataJSON();
    calls.push(data);
    return r.fulfill({
      json: {
        document:
          data.kind === "story"
            ? "Designed the SQL validation"
            : "Thank you for the invitation",
        feedback: "Check baseline",
        question: "What next?",
        report: "Revisit baseline",
      },
    });
  });
  await page.goto("/#plan");
  await expect(page.locator(".ofPilot")).toBeVisible();
  const id = await page.evaluate(async () => {
    const { newJob, newResume, newMaterial, blankState } =
      await import("/src/model.js");
    const { changeState } = await import("/src/storage.js");
    const { newAction } = await import("/src/mail.js");
    const j = newJob({
      company: "Aster",
      source: "LinkedIn",
      role: "Data Scientist",
      local_favorite: true,
      journey: { jd: "SQL technology", research: "", log: [], due: "" },
    });
    const r = { ...newResume(j), resume_draft: "Developed SQL experiments" };
    j.journey.ai = { resumeId: r.id };
    const at = new Date().toISOString();
    const m = {
      id: "mail",
      source: "paste",
      subject: "Interview invitation",
      from: "Demo <hr@example.org>",
      body: "private internal note",
      jobId: j.id,
      receivedAt: at,
      updated: at,
      actions: [{ ...newAction(), kind: "reply" }],
    };
    const note = {
      id: "mock",
      at,
      jobId: j.id,
      language: "English",
      round: "HR 面",
      report: "Discuss the baseline",
      turns: [
        {
          question: "What baseline?",
          answer: "Previous answer",
          feedback: "Example",
        },
      ],
    };
    await changeState(() => ({
      ...blankState(),
      jobs: [j],
      resumes: [r],
      materials: [
        { ...newMaterial(), title: "Experiment", body: "Trained on SQL data" },
      ],
      mail: [m],
      mockSessions: [note],
    }));
    return j.id;
  });
  await page.reload();
  await expect(page.locator(".ofPilot")).toBeVisible();
  return { id, calls };
}
const read = (page) =>
  page.evaluate(async () => (await import("/src/storage.js")).readState());
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
const panel = (p, name) =>
  p.locator(".ofAssist>summary").filter({ hasText: name }).click();
test("application packet continues across pages, exports and freezes only after confirmation", async ({
  page,
}) => {
  const { id, calls } = await setup(page);
  await page.goto("/#applications");
  await panel(page, "网申助手");
  await page.getByLabel("关联申请包").selectOption(id);
  await page
    .getByLabel("网申题目")
    .fill("Why this role? Required 100 characters\nResearch summary 150 words");
  await click(page, "识别题目");
  await page.getByLabel("本地答案 1").fill("Building analytical tools");
  await page
    .getByText("Research summary 150 words", { exact: false })
    .first()
    .click();
  await page.getByLabel("本地答案 2").fill("SQL work");
  await page.goto("/#plan");
  await expect
    .poll(async () => (await read(page)).applicationForms?.[0].rows[1].body)
    .toBe("SQL work");
  await page.getByLabel("今日可用时间").selectOption("light");
  await expect(page.locator(".focusRow")).toHaveCount(1);
  await page.getByLabel("今日可用时间").selectOption("auto");
  await page
    .locator(".focusRow")
    .filter({ hasText: "继续申请包" })
    .locator("button")
    .click();
  await expect(page.getByLabel("本地答案 2")).toHaveValue("SQL work");
  await page.getByLabel("本次表达重点").selectOption("技术深度");
  for (const box of await page.locator(".kitChecks input").all())
    await box.check();
  await expect(page.locator(".kit")).toContainText("已在本机保存");
  const dl = page.waitForEvent("download");
  await click(page, "下载申请包 ZIP");
  expect((await dl).suggestedFilename()).toMatch(/Aster.*zip$/);
  expect((await read(page)).jobs[0].status).toBe("to_apply");
  await page.evaluate(async () => {
    const { changeState } = await import("/src/storage.js");
    await changeState((s) => ({
      ...s,
      jobs: [{ ...s.jobs[0], status: "applied" }],
    }));
  });
  page.once("dialog", (d) => d.accept());
  await click(page, "确认实际提交并留档");
  await expect.poll(async () => (await read(page)).packHistory?.length).toBe(1);
  const s = await read(page);
  expect(s.deskResumes[0].file.resume_draft).toContain("SQL");
  expect(s.packHistory[0].strategy).toBe("技术深度");
  expect(s.answerBank).toBeUndefined();
  expect(calls).toHaveLength(0);
});
test("story versions and approved contributions remain separate from the original", async ({
  page,
}) => {
  const { calls } = await setup(page);
  await page.goto("/#materials");
  await panel(page, "项目故事库");
  await page.getByText("挖掘个人贡献", { exact: false }).click();
  await page.getByLabel("你独立负责了哪些工作？").fill("Designed validation");
  await page.getByLabel(/已核实前四项/).check();
  await page.getByLabel("故事语言").selectOption("English");
  await click(page, "生成项目故事 · 1 次调用");
  await click(page, "确认保存故事版本");
  await expect
    .poll(async () => (await read(page)).projectStories?.[0].versions.length)
    .toBe(1);
  expect(calls[0].input.profile).toContain("Designed validation");
  expect((await read(page)).materials[0].body).toBe("Trained on SQL data");
  await page.reload();
  await panel(page, "项目故事库");
  await expect(
    page.locator(".ofAssist").filter({ hasText: "项目故事库" }),
  ).toContainText("Designed the SQL validation");
});
test("reply drafts share only selected context and are saved with the local follow-up", async ({
  page,
}) => {
  const { calls } = await setup(page);
  await page.goto("/#mail");
  await page.locator(".wb-message").first().click();
  await panel(page, "沟通助手");
  await expect(page.getByLabel("沟通场景")).toHaveValue("面试邀请");
  await page.getByLabel("我的回复意向").fill("Please ask for other times");
  await click(page, "起草回复 · 1 次调用");
  await expect(page.getByLabel("邮件回复草稿")).toHaveValue(
    "Thank you for the invitation",
  );
  expect(JSON.stringify(calls)).not.toContain("private internal note");
  await page.getByLabel("下次跟进时间").fill("2030-04-02T13:00");
  await click(page, "添加到本地安排");
  await click(page, "保存邮件与安排");
  await expect
    .poll(async () => (await read(page)).mail[0].actions.length)
    .toBe(2);
  expect((await read(page)).mail[0].replyDraft.text).toContain("Thank you");
  expect(calls).toHaveLength(1);
});
test("rehearse a previous question on mobile and compare with its earlier answer", async ({
  page,
}) => {
  const { id, calls } = await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#interview/" + id + "/new");
  await panel(page, "模拟面试");
  await page.getByText(/针对性复练/).click();
  await click(page, "重答这道题");
  expect(calls).toHaveLength(0);
  await page.getByLabel("本轮模拟回答").fill("Revised answer");
  await click(page, "点评并追问");
  await click(page, "结束并生成复盘 · 1 题");
  await click(page, "保存模拟记录");
  await page.getByText(/针对性复练/).click();
  await expect(page.getByText("同题回答对比 · 2 次")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect((await read(page)).interviewNotes || []).toHaveLength(0);
});
test("weekly actions are adopted explicitly with no job edits", async ({
  page,
}) => {
  await setup(page);
  const initial = (await read(page)).jobs;
  await panel(page, "本周复盘");
  await click(page, "保留这份下周计划");
  await page.getByText("四周趋势与平台投入").click();
  await expect(
    page.getByText("最近四周 · 每周新增投递及当周事件"),
  ).toBeVisible();
  await expect.poll(async () => (await read(page)).planReview?.length).toBe(1);
  expect((await read(page)).jobs).toEqual(initial);
});

test("copy a standalone draft into an empty pack without losing the original", async ({
  page,
}) => {
  const { id } = await setup(page);
  await page.goto("/#applications");
  await panel(page, "网申助手");
  await page.getByLabel("网申题目").fill("Research experience");
  await click(page, "识别题目");
  await page.getByLabel("本地答案 1").fill("Original");
  await page.getByLabel("关联申请包").selectOption(id);
  await page.getByRole("button", { name: /复制独立草稿/ }).click();
  await page.getByLabel("本地答案 1").fill("For Aster");
  await click(page, "查看完整申请包");
  await expect(page.getByLabel("本地答案 1")).toHaveValue("For Aster");
  await expect
    .poll(
      async () =>
        (await read(page)).applicationForms.find((f) => f.id === "personal")
          .rows[0].body,
    )
    .toBe("Original");
});
test("collapsing practice releases the local recorder", async ({ page }) => {
  const { id } = await setup(page);
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => ({
      getTracks: () => [
        {
          stop() {
            window.released = true;
          },
        },
      ],
    });
    window.MediaRecorder = class {
      constructor(stream) {
        this.stream = stream;
      }
      start() {
        this.state = "recording";
        window.started = true;
      }
      stop() {
        this.state = "inactive";
        this.onstop();
      }
    };
  });
  await page.goto("/#interview/" + id + "/new");
  await panel(page, "模拟面试");
  await page.getByText(/针对性复练/).click();
  await click(page, "重答这道题");
  await click(page, "本机录音");
  await page.waitForFunction(() => window.started);
  await panel(page, "模拟面试");
  await page.waitForFunction(() => window.released);
});

test("advance preparation keeps the two companies visible and leaves the mail schedule intact", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { changeState } = await import("/src/storage.js");
    const { newAction } = await import("/src/mail.js");
    const { dateKey } = await import("/src/model.js");
    const d = new Date();
    d.setDate(d.getDate() + 2);
    const at = dateKey(d) + "T23:59";
    const action = (kind) => ({ ...newAction(), kind, at, uncertain: false });
    await changeState((s) => ({
      ...s,
      mail: [
        {
          ...s.mail[0],
          subject: "Aster｜ES、适性考试、AI 面试完成期限",
          jobId: "",
          actions: ["deadline", "assessment", "interview"].map(action),
        },
        {
          ...s.mail[0],
          subject: "Birch｜博士新卒正式报名",
          id: "another",
          jobId: "",
          actions: [action("deadline")],
        },
      ],
    }));
  });
  await page.reload();
  const card = page.locator(".focusRow");
  await expect(card.nth(0)).toContainText("Aster｜ES");
  await expect(card.nth(0)).toContainText("预留测评时间");
  await expect(card.nth(1)).toContainText("Birch｜博士");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel("今日可用时间").selectOption("30");
  await expect(card).toHaveCount(2);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const before = (await read(page)).mail;
  await page.getByRole("checkbox", { name: /完成今日重点 Aster/ }).click();
  await expect(page.locator(".focusProgress")).toContainText("已完成 1 /");
  await expect(card.first()).toContainText("Birch");
  expect((await read(page)).mail).toEqual(before);
});
