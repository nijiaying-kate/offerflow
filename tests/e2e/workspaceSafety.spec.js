import { test, expect } from "@playwright/test";
const button = (p, name) => p.getByRole("button", { name, exact: true });
async function seed(p, n = 1) {
  await p.goto("/#plan");
  await expect(p.locator(".todayDesk")).toBeVisible();
  await p.evaluate(async (n) => {
    const { changeState } = await import("/src/storage.js");
    const { newJob, today } = await import("/src/model.js");
    await changeState((s) => ({
      ...s,
      jobs: Array.from({ length: n }, (_, i) =>
        newJob({ company: "Ash" + i, role: "Analyst", deadline: today() }),
      ),
    }));
  }, n);
}
const read = (p) =>
  p.evaluate(async () => (await import("/src/storage.js")).readState());

test("a stale editor merges notes, keeps conflicting input and never resurrects a job", async ({
  page,
  context,
}) => {
  await seed(page);
  await page.goto("/#tracker");
  const other = await context.newPage();
  await other.goto("/#tracker");
  const dialog = page.getByRole("dialog");
  const notes = dialog.getByLabel("备注", { exact: true });
  await button(page, "编辑 Ash0").click();
  await notes.fill("Mine");
  await other.getByLabel("岗位状态 · Ash0").selectOption("applied");
  await expect
    .poll(async () => (await read(page)).jobs[0].status)
    .toBe("applied");
  await button(dialog, "保存修改").click();
  await expect(dialog).not.toBeVisible();
  expect((await read(page)).jobs[0]).toMatchObject({
    notes: "Mine",
    status: "applied",
  });
  await button(page, "编辑 Ash0").click();
  await notes.fill("Draft");
  await button(other, "编辑 Ash0").click();
  await other
    .getByRole("dialog")
    .getByLabel("备注", { exact: true })
    .fill("Other");
  await button(other, "保存修改").click();
  await expect(other.getByRole("dialog")).not.toBeVisible();
  await button(dialog, "保存修改").click();
  await expect(dialog.getByRole("alert")).toContainText("同一字段");
  await expect(notes).toHaveValue("Draft");
  await button(other, "删除 Ash0").click();
  await button(other, "删除记录").click();
  await expect.poll(async () => (await read(page)).jobs.length).toBe(0);
  await button(dialog, "保存修改").click();
  await expect(dialog.getByRole("alert")).toContainText("已删除");
  expect((await read(page)).jobs).toHaveLength(0);
});

test("a sixth deadline moves into view after checking three, including after refresh", async ({
  page,
}) => {
  await seed(page, 6);
  const card = page.locator(".focusCard");
  const rows = card.getByRole("checkbox");
  await expect(rows).toHaveCount(3);
  await expect(card).toContainText("还有 3 项待处理");
  for (let i = 1; i <= 5; i++) {
    await rows.first().click();
    await expect(card).toContainText("已完成 " + i + " / 6");
    if(i===3)await expect(rows).toHaveCount(3);
  }
  await page.reload();
  await expect(rows).toHaveCount(1);
  await expect(card).not.toContainText("已全部勾选");
  await rows.first().click();
  await expect(card).toContainText("已完成 6 / 6");
  await card.locator(".focusProgress").click();
  await rows.first().uncheck();
  await expect(card).toContainText("已完成 5 / 6");
  expect(
    (await read(page)).jobs.every((j) => j.status === "to_apply"),
  ).toBeTruthy();
});

test("materials survive quick navigation, cancelled delete and refresh before validation", async ({
  page,
}) => {
  await page.goto("/#materials");
  await button(page, "新增一段").click();
  await page.getByLabel("材料标题").fill("Field");
  await page.getByLabel("Field 正文").fill("Original");
  await button(page, "今日求职").click();
  await expect
    .poll(async () => (await read(page)).materials[0]?.body)
    .toBe("Original");
  await button(page, "个人资料库").click();
  await page.getByLabel("Field 正文").fill("Revised");
  await button(page, "删除此段").click();
  await button(page.getByRole("dialog"), "取消").click();
  await expect
    .poll(async () => (await read(page)).materials[0].body)
    .toBe("Revised");
  await page.getByLabel("材料标题").fill("");
  await page.locator(".sheet-line textarea").first().fill("Pending");
  await page.reload();
  await page.getByText(/未保存的素材草稿/).click();
  await button(page, "另存为新素材").click();
  await expect
    .poll(async () => (await read(page)).materials.map((x) => x.body))
    .toEqual(["Revised", "Pending"]);
});

test("clearing resets only OfferFlow, blocks stale writes and restores portable preferences", async ({
  page,
}) => {
  await seed(page);
  await page.goto("/#settings");
  await button(page, "雾紫藤花").click();
  await page.evaluate(async () => {
    const { loadPlans, savePlans } = await import("/src/linkedinProfile.js");
    const plans = loadPlans();
    plans.CN.companies = "Example";
    savePlans(plans);
    localStorage.setItem("ragent-conditions", '{"technical":false}');
    localStorage.setItem(
      "offerflow:auto-mail",
      '{"email":"example@example.com","source":"gmail"}',
    );
    localStorage.setItem("ragent-star-231", "1");
    localStorage.setItem("unrelated", "safe");
    sessionStorage.setItem("offerflow.focus.today", "old");
  });
  const wait = page.waitForEvent("download");
  await button(page, "导出完整备份").click();
  const chunks = [];
  for await (const chunk of await (await wait).createReadStream())
    chunks.push(chunk);
  const buffer = Buffer.concat(chunks),
    file = JSON.parse(buffer.toString());
  expect(
    file.data.platform_preferences["offerflow.linkedin.plans.v1"].CN.companies,
  ).toBe("Example");
  expect(buffer.toString()).not.toContain("example@example.com");
  await button(page, "清除工作区").click();
  await button(page, "删除全部本地数据").click();
  await expect.poll(async () => (await read(page)).jobs.length).toBe(0);
  await expect
    .poll(() =>
      page.evaluate(() => sessionStorage.getItem("offerflow.focus.today")),
    )
    .toBeNull();
  const after = await page.evaluate(async () => {
    const { changeState } = await import("/src/storage.js");
    const stale = await changeState((s) => s, {
      expectedWorkspace: "original",
    }).then(
      () => false,
      () => true,
    );
    return [
      stale,
      localStorage["unrelated"],
      localStorage.getItem("ragent-conditions"),
      localStorage.getItem("offerflow:auto-mail"),
      localStorage.getItem("ragent-star-231"),
      JSON.parse(localStorage["offerflow:guopin-summary"]).paused,
    ];
  });
  expect(after).toEqual([true, "safe", null, null, null, true]);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "purple");
  await page.getByLabel("恢复备份", { exact: true }).setInputFiles({
    name: "saved.json",
    mimeType: "application/json",
    buffer,
  });
  await button(page, "替换并恢复").click();
  await expect.poll(async () => (await read(page)).jobs.length).toBe(1);
  expect(
    await page.evaluate(() => JSON.parse(localStorage["ragent-conditions"])),
  ).toEqual({ technical: false });
  expect(
    await page.evaluate(() => localStorage.getItem("offerflow:auto-mail")),
  ).toBeNull();
});

test("a pending Guopin summary cannot refill a cleared workspace or opt back in", async ({
  page,
}) => {
  const email = "fixture@example.org",
    updated = "2026-04-16T09:05:00.000Z";
  let release;
  const delay = new Promise((r) => {
    release = r;
  });
  let count = 0;
  await page.route("**/__outlook", async (route) => {
    const action = route.request().postDataJSON().action;
    if (action === "status")
      return route.fulfill({ json: { guopin: { email, updated, count: 1 } } });
    if (action === "guopin") {
      count++;
      await delay;
      return route.fulfill({
        json: {
          email,
          updated,
          messages: [
            {
              id: "fixture",
              subject: "面试邀请",
              from: "Test",
              receivedAt: updated,
              body: "请核对面试安排",
            },
          ],
        },
      });
    }
    return route.abort();
  });
  await page.goto("/#settings");
  await expect.poll(() => count).toBe(1);
  await button(page, "清除工作区").click();
  await button(page, "删除全部本地数据").click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("offerflow:guopin-summary"))?.paused,
      ),
    )
    .toBe(true);
  const finished = page.waitForResponse(
    (r) =>
      r.url().endsWith("/__outlook") &&
      r.request().postDataJSON().action === "guopin",
  );
  release();
  await finished;
  await page.goto("/#mail");
  await page.getByRole("button", { name: /网易邮箱 · 国聘/ }).click();
  await expect(button(page, "自动接收国聘摘要")).toBeVisible();
  await page.reload();
  await expect(page.getByText(/已暂停接收/).first()).toBeVisible();
  expect(count).toBe(1);
  expect((await read(page)).mail || []).toEqual([]);
});

test("new snapshots roll preferences back and legacy files leave device preferences alone", async ({
  page,
}) => {
  await seed(page);
  const result = await page.evaluate(async () => {
    const { changeState, saveVersion, listVersions, workspaceId, readState } =
      await import("/src/storage.js");
    const { blankState } = await import("/src/model.js");
    const key = "ragent-preferences";
    localStorage.setItem(key, '{"Older":"公司"}');
    await saveVersion();
    const row = (await listVersions())[0];
    localStorage.setItem(key, '{"Newer":"方向"}');
    await changeState(null, { restoreId: row.id });
    const first = JSON.parse(localStorage.getItem(key));
    const rollback = (await listVersions())[0];
    await changeState(null, { restoreId: rollback.id });
    const second = JSON.parse(localStorage.getItem(key));
    const before = await workspaceId();
    const original = Storage.prototype.setItem;
    let rejected = false;
    try {
      Storage.prototype.setItem = function (k, v) {
        if (k === key && v.includes("Reject")) throw Error("quota");
        return original.call(this, k, v);
      };
      await changeState(() => blankState(), {
        replaceUsage: {},
        preferences: { [key]: { Reject: "公司" } },
      });
    } catch {
      rejected = true;
    } finally {
      Storage.prototype.setItem = original;
    }
    const kept = [
      rejected,
      (await workspaceId()) === before,
      (await readState()).jobs.length,
      localStorage.getItem(key),
    ];
    await changeState(() => blankState(), { replaceUsage: {} });
    return [first, second, kept, localStorage.getItem(key)];
  });
  expect(result).toEqual([
    { Older: "公司" },
    { Newer: "方向" },
    [true, true, 1, '{"Newer":"方向"}'],
    '{"Newer":"方向"}',
  ]);
});

test("unchanged edits skip main writes while invalid changes elsewhere roll back", async ({
  page,
}) => {
  await seed(page);
  const result = await page.evaluate(async () => {
    const { db, changeState, readState, listVersions } =
      await import("/src/storage.js");
    const { saveEdit, upsert } = await import("/src/model.js");
    const writes = [];
    db.workspace.hook("updating", (_, id) => {
      writes.push(id);
    });
    await changeState((s) =>
      saveEdit(s, "jobs", s.jobs[0], structuredClone(s.jobs[0])),
    );
    const unchanged = writes.filter((id) => id === "main").length;
    await changeState((s) =>
      upsert(s, "jobs", {
        ...s.jobs[0],
        r_agent: {
          platform_id: "1",
          observed: "requested",
          analysis: { grade: "B" },
        },
      }),
    );
    await changeState((s) => {
      s.jobs[0].r_agent.analysis.grade = "A";
      return s;
    });
    let rejected = false;
    try {
      await changeState((s) => {
        const next = upsert(s, "jobs", {
          ...s.jobs[0],
          notes: "Should roll back",
        });
        return { ...next, resumes: [{ id: "invalid" }] };
      });
    } catch {
      rejected = true;
    }
    const [job] = (await readState()).jobs;
    return {
      unchanged,
      rejected,
      grade: job.r_agent.analysis.grade,
      notes: job.notes,
      dated: !!job.requested_at,
      daily: (await listVersions()).filter((v) => v.reason === "daily").length,
    };
  });
  expect(result).toEqual({
    unchanged: 0,
    rejected: true,
    grade: "A",
    notes: "",
    dated: true,
    daily: 1,
  });
});
