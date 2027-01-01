import { test, expect } from "@playwright/test";
const button = (page, name) => page.getByRole("button", { name, exact: true });
async function populate(page) {
  await page.goto("/#plan");
  await expect(page.locator(".todayDesk")).toBeVisible();
  return page.evaluate(async () => {
    const { newJob, blankState, today } = await import("/src/model.js");
    const { changeState } = await import("/src/storage.js");
    const jobs = ["LinkedIn", "Mynavi", "国聘网", "R-Agent", "公司官网"].map(
      (source, i) =>
        newJob({
          source,
          company: "Demo " + i,
          role: "Analyst",
          notes: "Original",
          ...(i === 4 ? { direct_country: "JP" } : {}),
          ...(i === 0 ? { deadline: today() } : {}),
        }),
    );
    const other = ["LinkedIn", "Mynavi"].map((source, i) =>
      newJob({
        source,
        company: "Example",
        role: "Developer",
        applied_date: today(),
        status: "applied",
        is_archived: !!i,
      }),
    );
    const pair = other.map((j) => j.id);
    await changeState(() => ({
      ...blankState(),
      jobs: [...jobs, ...other],
      jobPairs: [pair],
      sameJobPairs: [pair],
    }));
    return jobs.map((j) => j.id);
  });
}
test("weekly totals, shared reminders and collapsed queue leave the records intact", async ({
  page,
}) => {
  await populate(page);
  const count = page.locator(".deskMetrics button").first();
  await expect(count).toContainText("1 个独立岗位");
  await expect(count).toContainText("2 次");
  await expect(page.locator("#work-queue")).toBeHidden();
  await expect(page.locator(".queuePreviewRow")).toHaveCount(3);
  await expect(page.locator(".eBell")).toHaveClass(/hasAlerts/);
  await button(page, "近期提醒").click();
  await expect(page.locator(".eAlert")).toHaveCount(1);
  await expect(page.locator(".eAlert")).toContainText("申请截止");
  await page.keyboard.press("Escape");
  await count.click();
  await expect(page.locator(".activity")).toContainText(
    /该周投递 2 次 · 1 个独立岗位/,
  );
  await page.goto("/#plan/queue/JP");
  await expect(page.locator("#work-queue")).toBeVisible();
  await expect(page.getByLabel("投递地区")).toHaveValue("JP");
});
test("platform actions work locally and reuse a single job history", async ({
  page,
}) => {
  const ids = await populate(page);
  for (const [i, route] of [
    "linkedin",
    "mynavi",
    "guopin",
    "r-agent",
    "jp-direct",
  ].entries()) {
    await page.goto("/#" + route + "/queue/" + encodeURIComponent(ids[i]));
    const actions = page.locator(".platformActions").first();
    await expect(actions).toBeVisible();
    if (!i) {
      await button(actions, "☆ 本地收藏").click();
      await expect(button(actions, "★ 已收藏")).toBeVisible();
      await button(actions, "暂缓处理").click();
      await expect(button(actions, "恢复处理")).toBeVisible();
      await page.reload();
      await button(actions, "恢复处理").click();
      await expect(button(actions, "暂缓处理")).toBeVisible();
    }
    await button(actions, "岗位详情").click();
    await expect(page.locator(".jobHub h2")).toContainText("Demo " + i);
    await page.getByText("岗位历史与状态变化").click();
    await expect(page.getByText(/创建于/).first()).toBeVisible();
    await button(page, "← 返回来源平台").click();
    await expect(actions).toBeVisible();
  }
  const jobs = await page.evaluate(
    async () => (await (await import("/src/storage.js")).readState()).jobs,
  );
  expect(jobs).toHaveLength(7);
  expect(jobs.find((j) => j.id === ids[0])).toMatchObject({
    local_favorite: true,
    desk: { later: false },
    notes: "Original",
    status: "to_apply",
  });
});

test("R-Agent requires confirmation before displaying a saved interest", async ({
  page,
}) => {
  const ids = await populate(page);
  await page.evaluate(async (id) => {
    const { changeState } = await import("/src/storage.js");
    await changeState((s) => ({
      ...s,
      jobs: s.jobs.map((j) =>
        j.id === id
          ? { ...j, r_agent: { platform_id: "901", observed: "open" } }
          : j,
      ),
    }));
  }, ids[3]);
  await page.goto("/#r-agent/queue/" + ids[3]);
  const star = page.locator('button[data-interest-id="901"]');
  await expect(star).toBeVisible();
  const signal = (detail) =>
    page.evaluate(
      (data) =>
        window.dispatchEvent(
          new CustomEvent("offerflow-interest", {
            detail: { id: "901", ...data },
          }),
        ),
      detail,
    );
  await signal({ pending: true });
  await expect(star).toBeDisabled();
  await signal({});
  await expect(page.getByText(/未收到收藏确认/)).toBeVisible();
  await expect(star).toBeEnabled();
  await signal({ error: "Demo failure" });
  await expect(page.getByText("Demo failure")).toBeVisible();
  await expect(star).not.toContainText("已收藏");
  await signal({ saved: true });
  await expect(star).toContainText("已收藏");
  await page.reload();
  await expect(star).toContainText("已收藏");
});

test("desktop notices respect account preferences across two open tabs", async ({
  page,
  context,
}) => {
  await context.addInitScript(() => {
    localStorage.setItem("offerflow:mail-alerts:outlook", "on");
    window.Notification = class {
      static permission = "granted";
      constructor(title) {
        localStorage.setItem("demo-" + crypto.randomUUID(), title);
      }
    };
  });
  await page.goto("/#plan");
  const other = await context.newPage();
  await other.goto("/#plan");
  await expect(other.locator(".todayDesk")).toBeVisible();
  await page.evaluate(async () => {
    const { changeState } = await import("/src/storage.js");
    const { localTime } = await import("/src/mail.js");
    const mail = ["guopin", "outlook"].map((source) => ({
      id: source,
      source,
      subject: "Demo",
      body: "Sample",
      jobId: "",
      from: "Example",
      receivedAt: "",
      updated: new Date().toISOString(),
      actions: [
        {
          kind: "reply",
          at: localTime(Date.now() + 1800000),
          done: false,
          uncertain: false,
          evidence: "sample",
        },
      ],
    }));
    await changeState((s) => ({ ...s, mail }));
  });
  await expect(other.locator(".wb-event")).toHaveCount(2);
  await expect(page.locator(".wb-event")).toHaveCount(2);
  const deliveries = () =>
    page.evaluate(() =>
      Object.keys(localStorage)
        .filter((k) => k.startsWith("demo-"))
        .map((k) => localStorage[k]),
    );
  await expect.poll(deliveries).toEqual(["OfferBloom · 花见 · 1 项求职安排临近"]);
  await page.reload();
  await expect(page.locator(".wb-event")).toHaveCount(2);
  await page.evaluate(() =>
    navigator.locks.request("offerflow-reminders", () => true),
  );
  expect(await deliveries()).toHaveLength(1);
});
