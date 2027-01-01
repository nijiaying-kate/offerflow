import { test, expect } from "@playwright/test";
async function seed(page) {
  await page.goto("/#plan");
  await expect(page.locator(".todayDesk")).toBeVisible();
  return page.evaluate(async () => {
    const { blankState, newJob, newResume, newMaterial, today } =
      await import("/src/model.js");
    const { offset } = await import("/src/daily.js");
    const { changeState } = await import("/src/storage.js");
    const updated = new Date().toISOString();
    const j = newJob({
      company: "Harbor",
      role: "Data Engineer",
      role_category: "Engineering",
      status: "interviewing",
      source: "LinkedIn",
      applied_date: today(),
      desk: { group: "", resumeId: "", receipt: "", snapshotId: "historical" },
    });
    const peer = newJob({
      company: "Harbor",
      role: "Data Engineer",
      status: "to_apply",
      source: "Mynavi",
      job_link: "https://example.org/j1",
    });
    const waiting = newJob({
      company: "Hill",
      role: "Support",
      source: "Website",
      applied_date: offset(today(), -19),
      status: "applied",
    });
    const r = {
      ...newResume(j),
      name: "Harbor revision",
      resume_draft: "First\nImproved wording",
    };
    const msg = (id, subject, at) => ({
      id,
      subject,
      from: "Test",
      source: "paste",
      body: "Demo note",
      jobId: j.id,
      updated,
      receivedAt: "",
      actions: [
        { kind: "interview", at, uncertain: false, done: false, evidence: "" },
      ],
    });
    const day = offset(today(), 3);
    const data = {
      ...blankState(),
      jobs: [j, peer, waiting],
      mail: [
        msg("original", "Interview invitation", day + "T10:00"),
        msg("move", "Interview rescheduled", day + "T12:00"),
        { ...msg("other", "Panel", day + "T10:15"), jobId: peer.id },
      ],
      materials: [
        { ...newMaterial(), title: "One project", body: "Synthetic case" },
      ],
      resumes: [r],
      deskResumes: [
        {
          id: "historical",
          file: {
            ...r,
            name: "Sent copy",
            resume_draft: "First\nPrior wording",
          },
        },
      ],
    };
    await changeState(() => data);
    return { id: j.id, peer: peer.id, day };
  });
}
const button = (page, name) => page.getByRole("button", { name, exact: true });
test("weekly cohort, global search and reversible job pairs", async ({
  page,
}) => {
  const { peer } = await seed(page);
  await page.goto("/#daily");
  await button(page, "每周复盘").click();
  await expect(page.getByText("本周自动小结")).toBeVisible();
  await page.getByText(/投递效果分析/).click();
  const table = page.locator(".insightTable");
  await expect(table).toContainText("50%");
  await page.getByLabel("分析维度").selectOption("direction");
  await expect(table).toContainText("Engineering");
  await page.getByLabel("分析维度").selectOption("version");
  await expect(table).toContainText("Sent copy");
  await expect(table).not.toContainText("Harbor revision");
  await page.goto("/#journey/" + peer);
  await expect(page.getByText(/请先核对重复投递/)).toBeVisible();
  await page.getByText(/同公司与关联岗位/).click();
  await button(page, "关联岗位").click();
  await expect(button(page, "解除关联")).toBeVisible();
  await page.reload();
  await page.getByText(/同公司与关联岗位/).click();
  await button(page, "解除关联").click();
  await expect(button(page, "关联岗位")).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.getByLabel("全局关键词").fill("synthetic case");
  await page.locator(".findPanel .p2list button").first().click();
  await expect(page.locator(".sheet-line")).toBeFocused();
  await button(page, "全局搜索").click();
  await page.getByLabel("全局关键词").fill("Panel");
  await page.locator(".findPanel .p2list button").first().click();
  await expect(page.getByRole("dialog")).toContainText("邮件与安排");
});
test("calendar updates and follow-up snooze only happen after review", async ({
  page,
}) => {
  const { day } = await seed(page);
  await page.getByText(/投递满 14 天/).click();
  await button(page, "7 天后提醒").click();
  await expect(page.getByText(/投递满 14 天/)).toHaveCount(0);
  await page.getByText(/日程核对 · 1 封变更通知 · 1 组时间冲突/).click();
  await page.getByLabel("选择原面试").selectOption("0");
  await expect(button(page, "确认改期")).toBeDisabled();
  await page.getByLabel(/确认新时间/).fill(day + "T12:20");
  await button(page, "确认改期").click();
  await expect(page.getByText(/日程核对 ·/)).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".todayDesk")).toBeVisible();
  const data = await page.evaluate(async () =>
    (await import("/src/storage.js")).readState(),
  );
  expect(data.mail.find((m) => m.id === "original").actions[0].done).toBe(true);
  expect(data.mail.find((m) => m.id === "other").actions[0].done).toBe(false);
  expect(data.mail.find((m) => m.id === "move").actions[0].at).toBe(
    day + "T12:20",
  );
  expect(data.jobs[2].status).toBe("applied");
});
test("automatic history, diff, transactional restore and rollback copy", async ({
  page,
}) => {
  await seed(page);
  await page.goto("/#resumes");
  await page.locator(".rs-more > summary").click();
  await button(page, "对比简历版本").click();
  await page.getByLabel("选择对比基准").selectOption("desk:historical");
  await expect(page.locator(".lineDiff .remove")).toContainText(
    "Prior wording",
  );
  await expect(page.locator(".lineDiff .add")).toContainText(
    "Improved wording",
  );
  await button(page, "关闭对话框").click();
  await page.goto("/#settings");
  const versions = page.locator(".versions .p2row");
  await expect(versions).toHaveCount(1);
  await button(page, "立即保存版本").click();
  await expect(versions).toHaveCount(2);
  await page.evaluate(async () => {
    const { changeState } = await import("/src/storage.js");
    await changeState((s) => ({
      ...s,
      resumes: s.resumes.map((r) => ({ ...r, resume_draft: "Changed" })),
    }));
  });
  await versions.first().getByText("恢复版本").click();
  await button(page, "确认恢复版本").click();
  await expect(versions.first()).toContainText("恢复前");
  await page.reload();
  await expect(versions).toHaveCount(3);
  const result = await page.evaluate(async () => {
    const { readState, versionData, listVersions } =
      await import("/src/storage.js");
    const state = await readState();
    const backup = await versionData((await listVersions())[0].id);
    return [
      state.resumes[0].resume_draft,
      backup.data.resumes[0].resume_draft,
      state.jobs.length,
      state.mail.length,
    ];
  });
  expect(result).toEqual(["First\nImproved wording", "Changed", 3, 3]);
});
test("bulk tracking keeps filtered results and limits the rendered rows", async ({
  page,
}) => {
  await seed(page);
  await page.evaluate(async () => {
    const { changeState } = await import("/src/storage.js");
    const { newJob } = await import("/src/model.js");
    await changeState((s) => ({
      ...s,
      jobs: [
        ...s.jobs,
        ...Array.from({ length: 1200 }, (_, i) =>
          newJob({ company: "Example" + i, role: "Engineer" }),
        ),
      ],
    }));
  });
  await page.goto("/#tracker");
  const rows = page.locator(".tracker-table tbody tr");
  await expect(rows).toHaveCount(100);
  await page.getByText(/再显示 100 个岗位/).click();
  await expect(rows).toHaveCount(200);
  await page
    .getByPlaceholder("搜索公司、职位或备注…")
    .fill("Example1199");
  await expect(rows).toHaveCount(1);
});
test("bounded local history rolls back failures, respects clearing and verifies cross-platform snapshots", async ({
  page,
}) => {
  const { id } = await seed(page);
  await page.evaluate(async () => {
    const { changeState } = await import("/src/storage.js");
    await changeState((s) => ({
      ...s,
      jobs: s.jobs.map((j) => ({ ...j, desk: undefined })),
      resumes: [
        ...s.resumes,
        {
          ...s.resumes[0],
          id: "snapshot",
          name: "Confirmed",
          captured_at: new Date().toISOString(),
        },
      ],
    }));
  });
  await page.goto("/#journey/" + id);
  await page.getByText("核对实际投递的简历版本").click();
  await page.getByLabel("实际投递简历快照").selectOption("snapshot");
  await button(page, "确认实际投递版本").click();
  await expect(button(page, "取消版本归属")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#daily");
  await page.getByText(/投递效果分析/).click();
  await page.getByLabel("分析维度").selectOption("version");
  await expect(page.locator(".insightTable")).toContainText("Confirmed");
  expect(
    await page
      .locator(".insightTable")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const result = await page.evaluate(async () => {
    const { readState, changeState, listVersions, saveVersion, versionData } =
      await import("/src/storage.js");
    const { blankState, parseBackup } = await import("/src/model.js");
    const first = (await listVersions())[0];
    for (let i = 0; i < 8; i++) await saveVersion();
    const history = await listVersions();
    const validated = parseBackup(
      JSON.stringify(await versionData(history[0].id)),
    );
    let failed = false;
    try {
      await changeState(null, { restoreId: first.id });
    } catch {
      failed = true;
    }
    const current = await readState();
    await changeState(() => blankState(), {
      replaceUsage: {},
      clearHistory: true,
    });
    return [
      history.length,
      failed,
      current.jobs.length,
      validated.jobs[0].confirmedSnapshotId ===
        current.jobs[0].confirmedSnapshotId,
      (await listVersions()).length,
    ];
  });
  expect(result).toEqual([7, true, 3, true, 0]);
});
