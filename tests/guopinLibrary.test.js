import { expect, it } from "vitest";
import { gpTracks, libraryForJob, gpFields } from "../src/guopinLibrary";
import { saveLibrary } from "../src/personalLibrary";
import { blankState, stateSchema } from "../src/model";

const gp = { source: "国聘网", location: "杭州" };
const row = (key, value, lang = "zh") => ({
  key, value, lang, source: "fixture", verified: true,
});
const scopes = Object.keys(gpTracks);
const records = [
  row("summary", "shared"), row("summary", "local", "ja"),
  row("gp:shared:education", "example"),
  row("gp:shared:privateJP", "blocked"),
  row("gp:general:case2", "one track only"),
  row("gp:finance:summary", "other translation", "en"),
  ...scopes.map(k => row("gp:" + k + ":summary", k)),
];
it("separates Guopin tracks before search and keeps answers contextual", () => {
  const original = blankState();
  const s = stateSchema.parse(saveLibrary(original, records, []));
  expect(s.jobs).toEqual(original.jobs);
  expect(s.resumes).toEqual(original.resumes);
  expect(s.materials).toEqual(original.materials);
  for (const track of scopes) {
    const picked = libraryForJob(s.library, gp, track, "zh");
    expect(picked.filter(x => x.key === "summary").map(x => x.value)).toEqual([track]);
    expect(picked.find(x => x.key === "summary").verified).toBe(false);
    expect(picked.find(x => x.key === "education").verified).toBe(true);
    expect(picked.some(x => x.key === "case2")).toBe(track === "general");
    expect(picked.some(x => x.value === "blocked")).toBe(false);
    const keys = gpFields(track).map(f => f[0]);
    expect(new Set(keys).size).toBe(keys.length);
  }
  const edit = row("gp:finance:summary", "edited");
  const next = saveLibrary(s, [edit], s.library);
  expect(next.library.length).toBe(records.length);
  expect(next.library.find(x => x.key === "summary").value).toBe("shared");
  expect(() => saveLibrary(next, [edit], [])).toThrow();
});
it("keeps market, platform, track and language independent", () => {
  for (const j of [{ source: "LinkedIn", location: "上海" }, { ...gp, direct_country: "JP" },
                   { ...gp, location: "東京" }, { source: "" }]) {
    expect(libraryForJob(records, j, "finance", "zh").map(x => x.value)).toEqual(["shared"]);
  }
  expect(libraryForJob(records, gp, "unknown", "zh").map(x => x.value)).toEqual(["shared"]);
  expect(libraryForJob(records, gp, "finance", "ja").map(x => x.value)).toEqual(["local"]);
  expect(libraryForJob(records, gp, "finance", "en").map(x => x.value)).toEqual(["other translation"]);
});
