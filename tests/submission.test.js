import { it, expect } from "vitest";
import { blankState, newJob, upsert, parseBackup } from "../src/model";
import { readOriginal } from "../src/resumeImport";

const job = newJob({ company: "Example", role: "Engineer", status: "applied" });
const original = {
  name: "original.pdf",
  ext: "pdf",
  data: btoa("%PDF-1.7\nsample"),
};
const restore = (data) =>
  parseBackup(JSON.stringify({ app: "OfferFlow", data }));
it("keeps the exact attachment and answers per job across edits and backup", () => {
  const submission = {
    files: [original],
    motivation: " 志望動機\n\n本文 ",
    answers: "Answer",
    receipt: "Received",
  };
  const first = upsert(blankState(), "jobs", { ...job, submission });
  const second = upsert(
    first,
    "jobs",
    newJob({
      company: "Example",
      role: "Analyst",
      submission: { files: [], no_file: true, answers: "Message" },
    }),
  );
  const data = restore(
    upsert(second, "jobs", { ...first.jobs[0], status: "interviewing" }),
  );
  expect(data.jobs[0].submission).toEqual(submission);
  expect(data.jobs[1].submission.files).toEqual([]);
  expect(data.jobs[1].submission.no_file).toBe(true);
  expect(data.resumes).toHaveLength(0);
});
it("reads old backups and rejects contradictory or malformed files", async () => {
  const old = upsert(blankState(), "jobs", job);
  expect(restore(old).jobs[0].submission).toBeUndefined();
  const add = (submission) => upsert(old, "jobs", { ...job, submission });
  expect(() => add({ files: [original], no_file: true })).toThrow();
  expect(() =>
    add({ files: [{ ...original, data: btoa("not a pdf") }] }),
  ).toThrow();
  expect(() =>
    add({ files: [{ ...original, name: "../copy.pdf" }] }),
  ).toThrow();
  expect(
    await readOriginal(new File(["%PDF-1.7\nsample"], "original.pdf")),
  ).toEqual(original);
  await expect(readOriginal(new File(["plain"], "file.pdf"))).rejects.toThrow();
});
