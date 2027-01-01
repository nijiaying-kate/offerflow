import { test, expect } from "@playwright/test";
test("dashboard filters resolve to the same records across both inboxes and all channels", async ({
  page,
}) => {
  await page.goto("/#plan");
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await expect(page.locator(".todayDesk")).toBeVisible();
  await page.evaluate(async () => {
    const { newJob, blankState, today } = await import("/src/model.js");
    const { changeState } = await import("/src/storage.js");
    const job = (company, source, extra = {}) =>
      newJob({
        company,
        source,
        role: "Engineer",
        job_link: "https://example.org/" + company,
        ...extra,
      });
    const jobs = [
      job("Website", "公司官网", { direct_country: "JP" }),
      job("My", "Mynavi"),
      job("Agent", "R-Agent"),
      job("Manual", "", { deadline: today() }),
      job("Applied", "", { status: "applied", deadline: today() }),
      job("Waiting", "", { status: "waiting_for_response" }),
      job("Portal", "LinkedIn", { linkedin_country: "JP" }),
      job("Board", "国聘网", { job_link: "https://www.iguopin.com/jobs/501" }),
    ];
    const mail = ["outlook", "guopin"].map((source, i) => ({
      id: "m" + i,
      source,
      subject: "Invitation " + i,
      body: "Example",
      jobId: "",
      from: "Test",
      updated: new Date().toISOString(),
      receivedAt: "",
      actions: [
        { kind: "reply", at: "", done: false, evidence: "", uncertain: true },
      ],
    }));
    await changeState(() => ({ ...blankState(), jobs, mail }));
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await expect(page.locator(".deskMetrics button").nth(1)).toContainText("1");
  await page.locator(".deskMetrics button").nth(2).click();
  await expect(page.locator(".tracker-table tbody tr")).toHaveCount(2);
  await button("今日求职").click();
  await page.getByRole("button", { name: /待我回复/ }).click();
  await expect(page.locator(".wb-message")).toHaveCount(2);
  await expect(page.getByLabel("全部邮箱", { exact: true })).toContainText(
    "Invitation 1",
  );
  await button("求职工作台").click();
  await button("查看全部投递队列").click();
  const queue = page.getByRole("region", { name: "统一投递队列" });
  await expect(queue).toContainText("Manual");
  await queue.getByLabel("投递来源").selectOption({ label: "日本官网" });
  await queue.getByText("打开日本官网").click();
  await expect(page.locator(".jpDirect article")).toHaveCount(1);
  await button("返回投递队列").click();
  await queue.getByLabel("投递来源").selectOption({ label: "Mynavi" });
  await queue.getByText("暂缓处理").click();
  await queue.getByRole("button", { name: "暂缓 1", exact: true }).click();
  await expect(queue.getByText("恢复处理")).toBeVisible();
  await page.reload();
  await queue.getByRole("button", { name: "暂缓 1", exact: true }).click();
  await queue.getByText("恢复处理").click();
  await expect(queue.getByRole("button", { name: "暂缓 0", exact: true })).toBeVisible();
  await queue.getByRole("button", { name: "清除筛选", exact: true }).click();
  await queue.getByLabel("投递来源").selectOption({ label: "Mynavi" });
  await queue.getByText("打开Mynavi").click();
  await expect(page.getByText(/来自投递队列/)).toContainText("My");
  await button("返回投递队列").click();
  await queue.getByLabel("投递来源").selectOption({ label: "R-Agent" });
  await queue.getByText("打开R-Agent").click();
  await expect(page.getByText(/来自投递队列/)).toContainText("Agent");
  await button("招聘平台").click();
  await button("查看日本投递队列 →").click();
  await expect(queue.getByLabel("投递地区")).toHaveValue("JP");
  await page.reload();
  await expect(queue.getByLabel("投递地区")).toHaveValue("JP");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  expect(errors).toEqual([]);
});
