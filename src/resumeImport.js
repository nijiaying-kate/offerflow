import { documentText, applyWordEdits } from "./wordEdits";
import { newResume, download } from "./model";
const mime = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  pdf: "application/pdf",
};
export async function openDocx(bytes) {
  const { default: JSZip } = await import("jszip");
  const archive = await JSZip.loadAsync(bytes);
  const part = archive.file("word/document.xml");
  if (!part) throw Error("不是有效的 Word 文档，请另存为 .docx。");
  const xml = await new Promise((resolve, reject) => {
    let value = "";
    const reader = part.internalStream("string");
    reader
      .on("data", (chunk) => {
        value += chunk;
        if (value.length > 12000000) {
          reader.pause();
          reject(Error("Word 正文过大，请精简后重试。"));
        }
      })
      .on("end", () => resolve(value))
      .on("error", reject)
      .resume();
  });
  if (/<!DOCTYPE/i.test(xml)) throw Error("不支持此文档结构。");
  const document = new DOMParser().parseFromString(xml, "application/xml");
  if (document.querySelector("parsererror"))
    throw Error("无法读取 Word 文档。");
  return { archive, document };
}
export async function downloadEditedWord(original, draft) {
  const bytes = Uint8Array.from(atob(original.data), (c) => c.charCodeAt(0));
  const { archive, document } = await openDocx(bytes);
  if (documentText(document) === draft) return downloadOriginal(original);
  applyWordEdits(document, draft);
  if (documentText(document) !== draft)
    throw Error("导出前核对未通过，请下载原件后用 Word 调整。");
  const xml = new XMLSerializer().serializeToString(document);
  archive.file("word/document.xml", xml);
  const edited = await archive.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
  });
  download(edited, "edited-" + original.name, mime.docx);
}
export async function openPdf(bytes) {
  const [pdf, { default: worker }] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdf.GlobalWorkerOptions.workerSrc = worker;
  return pdf.getDocument({
    data: bytes,
    isEvalSupported: false,
    useSystemFonts: true,
  });
}
async function pdfText(bytes) {
  const task = await openPdf(bytes);
  try {
    const doc = await task.promise;
    if (doc.numPages > 100) return "";
    const pages = [];
    for (let page = 1; page <= doc.numPages; page++) {
      const ref = await doc.getPage(page);
      const { items } = await ref.getTextContent();
      let text = "",
        lastY;
      for (const item of items) {
        if (!("str" in item)) continue;
        const y = item.transform[5];
        if (
          lastY !== undefined &&
          Math.abs(y - lastY) > Math.max(3, item.height * 0.6) &&
          !text.endsWith("\n")
        )
          text += "\n";
        text += item.str + (item.hasEOL ? "\n" : "");
        lastY = y;
      }
      pages.push(text.trim());
      ref.cleanup();
    }
    return pages.filter(Boolean).join("\n\n");
  } finally {
    await task.destroy();
  }
}
function encode(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 32768)
    binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(binary);
}
async function readFile(file) {
  if (!file.size || file.size > 8 * 1024 * 1024)
    throw Error("请选择非空且不超过 8 MB 的文件。");
  const ext = file.name.split(".").pop().toLowerCase();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const signatures = {
    doc: [208, 207, 17, 224, 161, 177, 26, 225],
    docx: [80, 75, 3, 4],
    pdf: [37, 80, 68, 70, 45],
  };
  if (
    !Object.hasOwn(signatures, ext) ||
    !signatures[ext].every((n, i) => bytes[i] === n)
  )
    throw Error("文件格式不符，请选择 Word 或 PDF 原件。");
  return { bytes, original: { name: file.name, ext, data: encode(bytes) } };
}
export async function readOriginal(file) {
  return (await readFile(file)).original;
}
export async function readResume(file) {
  const { bytes, original } = await readFile(file);
  const { ext } = original;
  let draft = "",
    warning = "";
  if (ext === "docx") {
    try {
      draft = documentText((await openDocx(bytes)).document);
    } catch {
      throw Error("无法读取 Word 文档，请解除密码或重新另存为 DOCX。");
    }
  }
  if (ext === "pdf") {
    try {
      draft = await pdfText(bytes);
    } catch (e) {
      if (e.name === "PasswordException")
        warning = "PDF 有密码保护，仅保存原件。";
      else if (e.name === "InvalidPDFException")
        throw Error("PDF 已损坏，请重新导出。");
      else warning = "文字解析失败，可先保存原件。";
    }
  }
  if (draft.length > 500000) {
    draft = "";
    warning = "正文过长，仅保存原件。";
  }
  if (!draft.trim() && !warning)
    warning =
      ext === "doc"
        ? "旧版 DOC 仅保存原件。请另存为 DOCX 后上传以提取文字。"
        : "未提取到文字。可保存原件，稍后手动填写正文。";
  return {
    record: {
      ...newResume(),
      name: file.name.replace(/\.[^.]+$/, "").trim() || "我的简历",
      original,
      resume_draft: draft.trim(),
    },
    warning,
  };
}
export function downloadOriginal(original) {
  const bytes = Uint8Array.from(atob(original.data), (c) => c.charCodeAt(0));
  download(bytes, original.name, mime[original.ext]);
}

export async function readResumePair(files) {
  if (files.length === 1) return readResume(files[0]);
  const word = files.find((f) => /\.docx?$/i.test(f.name));
  const pdf = files.find((f) => /\.pdf$/i.test(f.name));
  const stem = (f) => f.name.replace(/\.[^.]+$/, "").normalize("NFC");
  if (files.length !== 2 || !word || !pdf || stem(word) !== stem(pdf))
    throw Error("请选择一份简历，或同时选择 Word 与同名 PDF 预览。");
  const preview = await readOriginal(pdf);
  if (preview.data.length > 1500000)
    throw Error("配套预览过大，请压缩至 1 MB 或单独上传 Word。");
  const result = await readResume(word);
  result.record.original_preview = preview.data;
  return result;
}
