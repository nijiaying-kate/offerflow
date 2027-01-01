import { test, expect } from "@playwright/test";
import JSZip from "jszip";
test("Word with optional PDF and independent read-only template", async ({
  page,
}) => {
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const input = page.getByLabel("选择简历文件");
  const zip = new JSZip();
  const xml =
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tr><w:tc><w:p><w:r><w:t>名前</w:t><w:br/><w:t>Example</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>';
  zip.file("word/document.xml", xml);
  zip.file("word/media/photo.jpg", "original image");
  const doc = {
    name: "Sample.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: await zip.generateAsync({ type: "nodebuffer" }),
  };
  const pdf = {
    name: "Sample.pdf",
    mimeType: "application/pdf",
    buffer: await page.pdf(),
  };
  await page.goto("/");
  await click("简历工作室");
  await click("上传简历");
  await input.setInputFiles([doc, { ...pdf, name: "Mismatch.pdf" }]);
  await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
  await input.setInputFiles([pdf, doc]);
  await click("保存到基础简历");
  await click("原件预览");
  await expect(page.getByTitle("原件版式预览")).toBeVisible();
  await click("编辑");
  await page.locator(".rs-more > summary").click();
  await click("创建岗位版");
  await expect(page.getByLabel("简历名称")).toHaveValue("Sample · 副本");
  const body = page.getByLabel("简历正文");
  await expect(body).toHaveValue("名前\nExample");
  await body.fill("名前\nEdited & <>");
  const dl = page.waitForEvent("download");
  await click("保留版式导出 Word");
  const chunks = [];
  for await (const c of await (await dl).createReadStream()) chunks.push(c);
  const output = await JSZip.loadAsync(Buffer.concat(chunks));
  expect(await output.file("word/document.xml").async("string")).toContain(
    xml.replace("Example", "Edited &amp; &lt;&gt;"),
  );
  expect(await output.file("word/media/photo.jpg").async("string")).toBe(
    "original image",
  );
  await body.fill("added\n名前\nEdited");
  await click("保留版式导出 Word");
  await expect(page.getByText(/请保留原有行数/)).toBeVisible();
  await click("上传简历");
  await input.setInputFiles([pdf, doc]);
  await page.getByLabel("作为只读原模板保存").check();
  await click("保存到原模板");
  await expect(body).toHaveCount(0);
  await expect(page.getByTitle("原件版式预览")).toBeVisible();
  await page.reload();
  await click("简历工作室");
  await expect(body).toHaveValue("名前\nExample");
  await expect(page.getByText("我的原模板")).toBeVisible();
});
