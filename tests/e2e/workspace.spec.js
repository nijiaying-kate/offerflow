import { test, expect } from "@playwright/test";


const openPage = (page, name) =>
  page
    .getByRole("navigation")
    .getByRole("button", { name, exact: true })
    .click();
async function addJob(page, company = "E2E Example") {
  await page
    .getByRole("button", { name: "新增岗位", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("公司 *", { exact: true }).fill(company);
  await dialog.getByLabel("职位 *", { exact: true }).fill("Product Analyst");
  await dialog
    .getByLabel("下一步", { exact: true })
    .fill("Prepare tailored resume");
  await dialog.getByRole("button", { name: "保存修改" }).click();
  await expect(dialog).not.toBeVisible();
}

test("complete personal workflow survives reload and exports a valid backup", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByRole("button",{name:"岗位管理",exact:true}).click();
  await addJob(page);
  await page.getByLabel("岗位状态 · E2E Example").selectOption("applied");
  await expect(page.getByLabel("岗位状态 · E2E Example")).toHaveValue(
    "applied",
  );
  await page.reload();
  await page.getByRole("button",{name:"全部岗位",exact:true}).click();
  await expect(page.getByLabel("岗位状态 · E2E Example")).toHaveValue(
    "applied",
  );
  await openPage(page, "个人资料库");
  await page.getByRole("button", {name:"新增一段"}).click();
  await page.getByLabel("材料标题").fill("Research story");
  await page.getByLabel("Research story 正文").fill("Analyzed 120 fictional survey responses.");
  await expect(page.getByText("编辑中",{exact:true})).toHaveCount(0);
  let dialog;
  await openPage(page, "招聘平台");
  await page.getByRole("button",{name:"全部岗位",exact:true}).click();
  await page
    .getByRole("button", { name: "E2E Example Product Analyst" })
    .click();
  await page.getByRole("button",{name:"编辑岗位",exact:true}).click();
  await page
    .getByRole("button", { name: "保存并新建简历" })
    .click();
  await expect(page.getByLabel("简历名称")).toHaveValue("E2E Example - Product Analyst");
  await page.getByLabel("简历正文").fill("Analyzed 120 fictional survey responses.");
  await expect(page.getByText("已保存",{exact:true})).toBeVisible();
  await openPage(page,"今日求职");
  await page.getByRole("button",{name:"投递与复盘"}).click();
  await page.getByRole("button",{name:"每周复盘"}).click();
  await page
    .getByRole("button", { name: "填写周报", exact: true })
    .first()
    .click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("投递岗位数", { exact: true })).toHaveValue(
    "1",
  );
  await dialog
    .getByLabel("下周重点")
    .fill("Prepare a second resume.");
  await dialog.getByRole("button", { name: "保存修改" }).click();
  await expect(page.getByText("Prepare a second resume.")).toBeVisible();
  await page
    .getByRole("button", { name: "设置与数据", exact: true })
    .click();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出完整备份" }).click();
  const file = await downloaded;
  const stream = await file.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const backup = JSON.parse(Buffer.concat(chunks).toString());
  expect(backup.data.jobs).toHaveLength(1);
  expect(backup.data.materials).toHaveLength(1);
  expect(backup.data.resumes).toHaveLength(1);
  expect(backup.data.reviews).toHaveLength(1);
  await page
    .getByRole("button", { name: "清除工作区", exact: true })
    .click();
  await page
    .getByRole("button", { name: "删除全部本地数据", exact: true })
    .click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page.getByLabel("恢复备份", { exact: true }).setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await page.getByRole("button", { name: "替换并恢复" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await openPage(page, "招聘平台");
  await page.getByRole("button",{name:"全部岗位",exact:true}).click();
  await expect(page.getByLabel("岗位状态 · E2E Example")).toHaveValue(
    "applied",
  );
  expect(errors).toEqual([]);
});

test("search, archive, delete, and rejected backups preserve the remaining workspace", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button",{name:"岗位管理",exact:true}).click();
  await addJob(page, "Fictional A");
  await addJob(page, "Fictional B");
  await page
    .getByPlaceholder("搜索公司、职位或备注…")
    .fill("Fictional A");
  await expect(page.locator(".tracker-table tbody tr")).toHaveCount(1);
  await page
    .getByRole("button", { name: "归档 Fictional A", exact: true })
    .click();
  await page.getByRole("button", { name: "已归档", exact: true }).click();
  await expect(page.locator(".tracker-table tbody tr")).toHaveCount(1);
  await page
    .getByRole("button", { name: "取消归档 Fictional A", exact: true })
    .click();
  await page.getByRole("button", { name: "全部记录" }).click();
  await page
    .getByRole("button", { name: "删除 Fictional A", exact: true })
    .click();
  await page
    .getByRole("button", { name: "删除记录", exact: true })
    .click();
  await expect(page.locator(".tracker-table tbody tr")).toHaveCount(1);
  await page
    .getByRole("button", { name: "设置与数据", exact: true })
    .click();
  await page.getByLabel("恢复备份", { exact: true }).setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"app":"OfferFlow","data":{"version":99}}'),
  });
  await expect(page.getByRole("alert")).toContainText("无效");
  await openPage(page, "招聘平台");
  await page.getByRole("button",{name:"全部岗位",exact:true}).click();
  await expect(page.locator(".tracker-table tbody tr")).toHaveCount(1);
});

test("desktop and mobile layouts stay within viewport and are interactive", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "设置与数据", exact: true })
    .click();
  await page.getByRole("button", { name: "加载演示数据" }).click();
  await expect(page.getByRole("status")).toContainText("已加载演示数据");
  await openPage(page, "招聘平台");
  await page.getByRole("button",{name:"全部岗位",exact:true}).click();
  await page.screenshot({
    path: testInfo.outputPath("desktop-applications.png"),
    fullPage: true,
  });
  await expect(page.locator(".tracker-table tbody tr")).toHaveCount(5);
  for (const name of [
    "招聘平台",
    "个人资料库",
    "简历工作室",
    "今日求职",

  ]) {
    await openPage(page, name);
    await expect(page.locator("main h1:visible")).toBeVisible();
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("aside nav button:visible")).toHaveCount(5);
  await openPage(page, "招聘平台");
  await page.getByRole("button",{name:"全部岗位",exact:true}).click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("mobile-applications.png"),
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "新增岗位", exact: true })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(
    await page
      .getByRole("dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("mobile-editor.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "关闭对话框" }).click();
});
