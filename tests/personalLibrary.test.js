import { it, expect } from "vitest";
import { collectSuggestions, saveLibrary } from "../src/personalLibrary";
import { parseBackup, blankState } from "../src/model";

it("groups suggestions without guessing dates or merging conflicting accounts", () => {
  const data = collectSuggestions(
    [{ title: "教育经历", body: "Example College" }],
    [
      {
        name: "Test",
        resume_draft:
          "Email: a@example.org\nEmail: b@example.org\nEducation\nExample College\nSkills\nJava\nPassport: dummy",
      },
    ],
  );
  expect(data.get("education")).toHaveLength(1);
  expect(data.get("email")).toHaveLength(2);
  expect(data.get("skills")[0].value).toBe("Java");
  expect(data.has("years")).toBe(false);
});
it("supports legacy exports, languages, conflict detection and protected answers", () => {
  const restore = (data) =>
    parseBackup(JSON.stringify({ app: "OfferFlow", data }));
  const s = restore(blankState());
  const row = {
    key: "skills",
    value: "Example",
    source: "Demo",
    verified: true,
    lang: "en",
  };
  const next = restore(
    saveLibrary(s, [row, { ...row, lang: "ja" }, { ...row, key: "visa" }], []),
  );
  expect(next.library.map((x) => x.verified)).toEqual([true, true, false]);
  expect(() => saveLibrary(next, [row], [])).toThrow();
  expect(
    saveLibrary(next, [{ ...row, value: "" }], next.library).library,
  ).toHaveLength(2);
  expect(() =>
    restore({ ...next, library: [...next.library, next.library[0]] }),
  ).toThrow();
});
