import { parseBackup } from "./model";
const pattern = /^offerflow-\d{4}-\d\d-\d\d-version-[a-f0-9-]+\.json$/;
// Plain JSON, including older exports above the former 150 MiB import limit.
// Bound the single-string parse on both sides, before writing or reading a file.
export const limitMiB = 320;
export function fileSize(bytes) {
  return bytes < 1048576
    ? Math.ceil(bytes / 1024) + " KB"
    : (bytes / 1048576).toFixed(1) + " MB";
}
function checkSize(size) {
  if (!size || size > limitMiB * 1024 * 1024)
    throw Error("备份文件为空或超过 " + limitMiB + " MB，未更改任何记录。");
}
function validated(text) {
  try {
    return parseBackup(text);
  } catch {
    throw Error("备份校验失败，文件无效或含缺失的关联记录。");
  }
}
export function prepareBackup(wrapper) {
  const text = JSON.stringify(wrapper);
  const size = new Blob([text]).size;
  checkSize(size);
  validated(text);
  return { text, size };
}
export async function verifyFile(file) {
  checkSize(file?.size);
  const text = await file.text();
  return { text, state: validated(text) };
}
export async function writeVerified(folder, entry, data) {
  const { text: body, size } = prepareBackup(data);
  const name = "offerflow-" + entry.day + "-" + entry.id + ".json";
  if (!pattern.test(name)) throw Error("版本编号无效");
  let existing;
  try {
    existing = await folder.getFileHandle(name);
  } catch (e) {
    if (e.name !== "NotFoundError") throw e;
  }
  const handle =
    existing || (await folder.getFileHandle(name, { create: true }));
  if (!existing) {
    const writer = await handle.createWritable();
    try {
      await writer.write(body);
      await writer.close();
    } catch (e) {
      await writer.abort().catch(() => {});
      throw e;
    }
  }
  const file = await handle.getFile();
  const checked = await verifyFile(file);
  if (
    checked.text !== body &&
    JSON.stringify(JSON.parse(checked.text).data) !== JSON.stringify(data.data)
  )
    throw Error("回读内容不一致，原文件已保留。");
  return { name, stamp: file.lastModified, size };
}
export async function backupsIn(folder) {
  const rows = [];
  for await (const handle of folder.values()) {
    if (handle.kind === "file" && pattern.test(handle.name)) {
      const file = await handle.getFile();
      rows.push({ name: file.name, stamp: file.lastModified, handle });
    }
  }
  return rows.sort((a, b) => b.stamp - a.stamp);
}
