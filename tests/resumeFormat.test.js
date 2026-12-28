import { test, expect } from "vitest";
import { paragraphs, sections, wordRow } from "../src/resumeFormat";
test("history template uses separate rows but preserves clipboard text", () => {
  const address = "現住所　　東京都　　　希望職種　　研究開発";
  const rows = paragraphs(
    "履 歴 書    SAMPLE\n基本情報\n" +
      address +
      "\n学歴\n2024 年 04 月　大学院　入学",
  );
  expect(rows[3].parts).toEqual(["希望職種", "研究開発"]);
  expect(sections(rows)[1].lines).toEqual([address]);
  expect(wordRow(rows[2])).toContain("<w:tbl>");
  expect(rows.at(-1).parts[0]).toBe("2024 年 04 月");
});
test("research and career templates keep dates distinct from content", () => {
  const rows = paragraphs(
    "Sample    RESEARCH\nRESEARCH EXPERIENCE\nInstitute    Jul 2023 – Present\nRisk modeling",
  );
  expect(rows[2].kind).toBe("role");
  expect(wordRow(rows[2])).toContain("<w:tab/>");
  expect(rows[3].kind).toBe("topic");
  const jp = paragraphs("職 務 経 歴 書\n共同研究｜技術開発");
  expect(jp[1].kind).toBe("project");
  expect(wordRow(jp[1])).toContain("技術開発");
});
