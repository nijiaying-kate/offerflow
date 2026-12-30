import { it, expect } from "vitest";
import { parseBackup, blankState } from "../src/model";
import {
  situations,
  readWorkStyle,
  saveWorkStyle,
  interviewText,
} from "../src/workStyle.js";

const [scene, other] = situations;
const draft = {
  choice: "prototype",
  example: "Example case.",
  adjustment: "Example reflection.",
};

it("stores self-reports as private unverified notes, preserving unrelated records and checking for stale edits", () => {
  const one = saveWorkStyle(blankState(), scene, draft, []);
  const two = saveWorkStyle(one, other, { choice: "listen" }, []);
  const restored = parseBackup(JSON.stringify({ app: "OfferFlow", data: two }));
  expect(
    restored.library.every((r) => !r.verified && r.key.startsWith("private")),
  ).toBe(true);
  expect(restored.materials).toEqual([]);
  expect(readWorkStyle(restored.library, scene)).toEqual(draft);
  expect(() => saveWorkStyle(restored, scene, {}, [])).toThrow();
  const cleared = saveWorkStyle(restored, scene, {}, restored.library);
  expect(cleared.library).toHaveLength(1);
  expect(readWorkStyle(cleared.library, other).choice).toBe("listen");
});

it("requires a matching preference and actual evidence before producing interview wording", () => {
  expect(interviewText(scene, { ...draft, example: "  " })).toBe("");
  expect(interviewText(other, draft)).toBe("");
  expect(interviewText(scene, draft)).toBe(
    "遇到不明确的需求，我习惯先做一个小样，尽快拿到反馈。\nExample case.\nExample reflection.",
  );
});
