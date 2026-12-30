import { describe, it, expect } from "vitest";
import {
  indexScript,
  questionRange,
  searchScript,
} from "../src/questionIndex.js";
const doc = {
  id: "one",
  name: "Practice",
  resume_draft:
    "開始\nQ01　自己紹介をお願いします。\n朝です。\n短く話す場合\nこんにちは。\n次の話題\nQ02　希望年収は？\n応相談です。\n金額は未定",
};
const outline = doc.resume_draft.split("\n").map((text, i) => ({
  text,
  style: [
    "Heading1",
    "Heading2",
    "",
    "追加質問",
    "",
    "Heading1",
    "Heading2",
    "",
    "確認メモ",
  ][i],
  pageBreak: i === 5,
}));
const rows = indexScript(doc, outline);
const speech = indexScript({
  id: "two",
  name: "Presentation",
  resume_draft:
    "説明　1分で伝える\nこんにちは。\n説明　3分で話す\n詳細です。\n本題\nQ03　再現率は？\nExample 123",
});
const all = [...rows, ...speech];
describe("interview directory", () => {
  it("uses Word page breaks, preserves prompts, and keeps reminders separate", () => {
    expect(rows.map((r) => r.page)).toEqual([1, 2]);
    expect(rows[0].answer.map((r) => r.type)).toEqual([
      "body",
      "prompt",
      "body",
    ]);
    expect(rows[1].answer[1].type).toBe("note");
    expect(rows[0].answer.at(-1).text).toBe("こんにちは。");
  });
  it("distinguishes speaking notes from questions and supports text-only drafts", () => {
    expect(speech.map((i) => i.code)).toEqual(["1分", "3分", "Q03"]);
    expect(searchScript(all, "", "speech")).toHaveLength(2);
    expect(searchScript(all, "", "two")).toHaveLength(3);
    expect(searchScript(all, "3分钟")[0].code).toBe("3分");
    expect(indexScript({ ...doc, resume_draft: "Empty" })).toHaveLength(0);
  });
  it("searches current drafts by code, multilingual topic and answer text", () => {
    for (const [query, expected] of [
      ["自我介绍", "Q01"],
      ["給与", "Q02"],
      ["q2", "Q02"],
      ["Ｑ０１", "Q01"],
      ["召回率", "Q03"],
      ["EXAMPLE １２３", "Q03"],
    ]) {
      expect(searchScript(all, query)[0]?.code).toBe(expected);
    }
    expect(searchScript(all, "不存在")).toHaveLength(0);
    const changed = indexScript(
      { ...doc, resume_draft: doc.resume_draft.replace("朝です", "夜です") },
      outline,
    );
    expect(searchScript(changed, "夜")[0].code).toBe("Q01");
    expect(searchScript(changed, "朝")).toHaveLength(0);
  });
});

it("finds the matching PDF excerpt even when multiple questions share a page", () => {
  const viewport = {
    height: 840,
    convertToViewportPoint: (x, y) => [x, 840 - y],
  };
  const items = ["Q01", "Q02", "Q03", "Q01–Q03"].map((str, i) => ({
    str,
    height: 14,
    transform: [1, 0, 0, 1, 51, 720 - i * 200],
  }));
  expect(questionRange(items, viewport, "Q02")).toEqual([292, 492]);
  expect(questionRange(items, viewport, "Q03")).toEqual([492, 840]);
  expect(questionRange(items, viewport, "1分")).toEqual([0, 840]);
});
