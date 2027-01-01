import { test, expect } from "@playwright/test";
import JSZip from "jszip";
test("import Word and PDF locally, preserve originals and avoid overwrites", async ({
  page,
}) => {
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const input = page.getByLabel("选择简历文件");
  const dialog = page.getByRole("dialog");
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Example</w:t></w:r></w:p><w:p><w:r><w:t>日本語 &amp; 中文</w:t></w:r></w:p></w:body></w:document>',
  );
  const word = await zip.generateAsync({ type: "nodebuffer" });
  await page.goto("/");
  await click("简历工作室");
  await click("上传简历");
  await input.setInputFiles({
    name: "Bad.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("invalid"),
  });
  await expect(dialog.getByRole("alert")).toBeVisible();
  await input.setInputFiles({
    name: "Sample.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: word,
  });
  await expect(dialog).toContainText("日本語 & 中文");
  await click("保存到基础简历");
  await expect(dialog).not.toBeVisible();
  await expect(page.getByLabel("简历正文")).toHaveValue(
    "Example\n日本語 & 中文",
  );
  const source = await page.context().newPage();
  await source.setContent("<h1>PDF example</h1><p>Research experience</p>");
  const pdf = await source.pdf();
  await source.close();
  await click("上传简历");
  await input.setInputFiles({
    name: "Sample.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await expect(dialog).toContainText("Research experience", { timeout: 15000 });
  await click("保存到基础简历");
  await expect(dialog).not.toBeVisible();
  await expect(page.getByLabel("简历名称")).toHaveValue("Sample (2)");
  await page.getByLabel("简历正文").fill("Edited");
  await page.getByLabel("简历正文").blur();
  await expect(page.getByText("已保存", { exact: true })).toBeVisible();
  await page.reload();
  await click("简历工作室");
  for (const [name, ext, buffer] of [
    ["Sample (2)", "PDF", pdf],
    ["Sample", "DOCX", word],
  ]) {
    await page
      .getByRole("navigation", { name: "简历目录" })
      .getByRole("button", { name: new RegExp(ext) })
      .click();
    await expect(page.getByLabel("简历名称")).toHaveValue(name);
    if (ext === "PDF")
      await expect(page.getByLabel("简历正文")).toHaveValue("Edited");
    await page.locator(".rs-more > summary").click();
    const dl = page.waitForEvent("download");
    await click("下载原件 · " + ext);
    const stream = await (await dl).createReadStream();
    const chunks = [];
    for await (const c of stream) chunks.push(c);
    expect(Buffer.concat(chunks).equals(buffer)).toBe(true);
  }
});

test("named resume tabs keep uploads together across reloads", async ({
  page,
}) => {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Example</w:t></w:r></w:p></w:body></w:document>',
  );
  const buffer = await zip.generateAsync({ type: "nodebuffer" });
  await page.goto("/#resumes");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("新建简历");
  const directory = page.getByRole("navigation", { name: "简历目录" });
  for (const name of ["Profile", "Experience", "Resume"]) {
    await click("上传简历");
    await page.getByLabel("选择简历文件").setInputFiles({
      name: name + ".docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer,
    });
    const tab = page.getByLabel("简历分页（可选）");
    if (name === "Profile") await tab.fill("Review / A");
    await expect(tab).toHaveValue("Review / A");
    await click("保存到「Review / A」");
    await expect(page.getByRole("dialog", { name: "上传简历" })).toHaveCount(0);
    await expect(page.getByLabel("简历名称")).toHaveValue(name);
  }
  await page.reload();
  await expect(
    directory.getByRole("heading", { name: "Review / A 3" }),
  ).toBeVisible();
  await expect(directory.getByText("新简历 1")).toHaveCount(0);
  await page.getByRole("link", { name: /全部简历/ }).click();
  await expect(directory.getByText("新简历 1")).toBeVisible();
  await expect(
    directory.getByRole("heading", { name: "基础简历 1" }),
  ).toBeVisible();
  await page.getByRole("link", { name: /Review \/ A/ }).click();
  await expect(directory.getByRole("button", { name: /DOCX/ })).toHaveCount(3);
});
