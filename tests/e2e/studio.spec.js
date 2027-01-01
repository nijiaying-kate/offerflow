import { test, expect } from "@playwright/test";
import JSZip from "jszip";
test("Resume editor, independent copies, exports and frozen snapshots", async ({
  page,
}) => {
  await page.goto("/");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("简历工作室");
  await click("新建简历");
  const body = page.getByLabel("简历正文");
  await page.getByLabel("简历名称").fill("Base");
  await body.fill("Example\nEDUCATION\n日本語 & <research>");
  const preview = page.locator(".rs-pages article").first();
  await expect(preview).toContainText("日本語 & <research>");
  await expect(body).toBeFocused();
  const left = await body.boundingBox();
  const right = await preview.boundingBox();
  expect(left.x + left.width).toBeLessThanOrEqual(right.x);
  await page.locator(".rs-more > summary").click();
  await click("创建岗位版");
  await expect(page.getByLabel("简历名称")).toHaveValue("Base · 副本");
  await body.fill("Candidate\nRESEARCH\n研究室 & <AI>");
  await page.locator(".rs-more > summary").click();
  await click("保存投递快照");
  await expect(body).toHaveJSProperty("readOnly", true);
  await click("Base");
  await expect(body).toHaveValue(/EDUCATION/);
  await click("Base · 副本");
  await expect(body).toHaveValue(/研究室/);
  const dl = page.waitForEvent("download");
  await click("Word");
  const zip = await JSZip.loadAsync(
    await (await dl).createReadStream().then(async (s) => {
      const chunks = [];
      for await (const c of s) chunks.push(c);
      return Buffer.concat(chunks);
    }),
  );
  expect(await zip.file("word/document.xml").async("string")).toContain(
    "研究室 &amp; &lt;AI&gt;",
  );
  await expect(page.locator(".rs-pages article").first()).toContainText(
    "研究室",
  );
  await click("A4 预览");
  await expect(page.locator(".rs-pages article")).toHaveCount(1);
  const pdf = await page.pdf({ preferCSSPageSize: true });
  expect(pdf.subarray(0,4).toString()).toBe("%PDF");
  await click("编辑");
  await body.fill("Candidate\n" + "Long paragraph ".repeat(1400));
  await expect(body).toBeFocused();
  expect(await page.locator(".rs-pages article").count()).toBeGreaterThan(1);
  await page.reload();
  await click("简历工作室");
  await click("Base");
  await expect(body).toHaveValue(/EDUCATION/);
});
test("all three public templates open without a profile", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "简历工作室" }).click();
  for (const [name, kind] of [
    ["English Resume", "research"],
    ["履歴書", "history"],
    ["職務経歴書", "career"],
  ]) {
    await page.getByRole("button", { name, exact: true }).first().click();
    await expect(page.locator(".rs-pages article." + kind)).toHaveCount(1);
  }
});
