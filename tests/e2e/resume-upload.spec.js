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
  await click("Resume workspaces");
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
  await click("Resume workspaces");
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
    const dl = page.waitForEvent("download");
    await click("下载原件 · " + ext);
    const stream = await (await dl).createReadStream();
    const chunks = [];
    for await (const c of stream) chunks.push(c);
    expect(Buffer.concat(chunks).equals(buffer)).toBe(true);
  }
});
