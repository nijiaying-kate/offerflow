import { it, expect } from "vitest";
import {
  newJob,
  blankState,
  saveEdit,
  reuseWorkspace,
  parseBackup,
  upsert,
  removeEntry,
} from "../src/model";
import { prepareBackup, verifyFile, limitMiB } from "../src/folderIO";
import { todayList } from "../src/strategy";

it("merges only edited fields without reverting history or recreating removed jobs", () => {
  const base = newJob({ company: "Fir", role: "Designer" });
  const original = { ...blankState(), jobs: [base] };
  const applied = upsert(original, "jobs", {
    ...base,
    status: "applied",
    priority: "high",
  });
  const mine = { ...base, notes: "Memo" };
  const merged = saveEdit(applied, "jobs", base, mine);
  expect(merged.jobs[0]).toMatchObject({
    notes: "Memo",
    status: "applied",
    priority: "high",
    events: applied.jobs[0].events,
  });
  expect(() =>
    saveEdit(merged, "jobs", base, { ...base, notes: "Other" }),
  ).toThrow("同一字段");
  expect(() =>
    saveEdit(removeEntry(merged, "jobs", base.id), "jobs", base, mine),
  ).toThrow("删除");
  expect(() => saveEdit(merged, "jobs", null, mine)).toThrow("已存在");
});
it("validates exported files with the restore parser, preserves old data and restricts preference keys", async () => {
  const data = blankState();
  const legacy = { app: "OfferFlow", data };
  const file = prepareBackup(legacy);
  expect((await verifyFile(new Blob([file.text]))).state).toEqual(data);
  expect(() =>
    prepareBackup({ ...legacy, data: { ...data, jobs: [newJob()] } }),
  ).toThrow("校验");
  const prefs = {
    "ragent-conditions": { technical: true },
    journeyBase: "example",
  };
  const pack = (p) =>
    JSON.stringify({ ...legacy, data: { ...data, platform_preferences: p } });
  expect(parseBackup(pack(prefs)).platform_preferences).toEqual(prefs);
  expect(() => parseBackup(pack({ "offerflow:auto-mail": "gmail" }))).toThrow();
  const text = async () => file.text;
  await expect(
    verifyFile({ size: limitMiB * 1024 * 1024, text }),
  ).resolves.toBeTruthy();
  await expect(
    verifyFile({ size: limitMiB * 1024 * 1024 + 1, text }),
  ).rejects.toThrow("超过");
});
it("keeps distinct same-job tasks without adding the matching queue row twice", () => {
  const j = newJob({ company: "Ash", role: "Planner" });
  const agenda = ["task", "apply"].map((kind) => ({
    id: j.id + kind,
    kind,
    job: j,
    title: kind,
    at: "2026-10-01",
  }));
  expect(
    todayList(
      agenda,
      [{ job: j, bucket: "优先投递" }],
      [],
      "2026-10-01T10:00",
    ).map((x) => x.title),
  ).toEqual(["task", "apply"]);
});

it("keeps unchanged collections stable while checking edits and independent snapshot changes", () => {
  const state = {
    ...blankState(),
    jobs: [newJob({ company: "Fir", role: "Analyst" })],
    jobPairs: [],
  };
  const [job] = state.jobs;
  expect(saveEdit(state, "jobs", job, structuredClone(job))).toBe(state);
  expect(() =>
    upsert(state, "jobs", { ...job, deadline: "2026-02-30" }),
  ).toThrow();
  const updated = upsert(state, "jobs", { ...job, notes: "New" });
  expect(updated.resumes).toBe(state.resumes);
  expect(saveEdit(updated, "jobs", job, { ...job, notes: "New" })).toBe(
    updated,
  );
  expect(reuseWorkspace(updated, structuredClone(updated))).toBe(updated);
  const other = structuredClone(updated);
  delete other.jobPairs;
  other.mail = [];
  const merged = reuseWorkspace(updated, other);
  expect(merged).toEqual(other);
  expect(merged.jobs).toBe(updated.jobs);
  other.jobs[0].notes = "Edited without a new timestamp";
  expect(reuseWorkspace(merged, other).jobs[0].notes).toBe(other.jobs[0].notes);
});
