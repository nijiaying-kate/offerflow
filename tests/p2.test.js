import { it, expect } from "vitest";
import {
  blankState,
  newJob,
  newResume,
  parseBackup,
  removeEntry,
} from "../src/model";
import { outcomes, aggregate, followups } from "../src/outcomes";
import { relationships, linkJobs } from "../src/relations";
import { changes, confirmChange, collisions } from "../src/schedule";
import { compareLines } from "../src/textDiff";
const job = (extra = {}) =>
  newJob({
    company: "North Lab",
    role: "Engineer",
    source: "LinkedIn",
    ...extra,
  });
const sent = job({
  status: "applied",
  applied_date: "2026-03-01",
  desk: { snapshotId: "v1", group: "", resumeId: "", receipt: "" },
});
const msg = (id, subject, at, kind = "interview") => ({
  id,
  subject,
  source: "paste",
  body: "",
  from: "Recruiter",
  jobId: sent.id,
  updated: "2026-03-01T00:00:00.000Z",
  receivedAt: "",
  actions: [{ kind, at, done: false, evidence: "", uncertain: false }],
});
const base = {
  ...blankState(),
  jobs: [sent],
  mail: [
    msg("a", "Interview", "2026-03-21T15:00"),
    msg("b", "面试时间调整至", "2026-03-22T10:00"),
  ],
};
it("counts recorded outcomes once, excludes leads and receipts, and attributes only archived versions", () => {
  const r = { ...newResume(sent), name: "Submitted" };
  const other = job({ status: "applied", applied_date: "2026-03-04" });
  const s = {
    ...blankState(),
    jobs: [
      {
        ...sent,
        status: "offer",
        events: [
          ...sent.events,
          { status: "interviewing", at: sent.created_at },
        ],
      },
      other,
      job(),
    ],
    mail: [
      { ...msg("1", "Application received", "", "receipt"), jobId: other.id },
    ],
    deskResumes: [{ id: "v1", file: r }],
    resumes: [{ ...r, name: "New draft" }],
  };
  const rows = outcomes(s);
  expect(aggregate(rows)).toMatchObject({
    total: 2,
    replies: 1,
    interviews: 1,
    offers: 1,
  });
  expect(rows[0].version).toContain("Submitted");
  expect(rows[1].version).toBeFalsy();
  expect(followups(rows, "2026-03-18").map((x) => x.job.id)).toEqual([
    other.id,
  ]);
  expect(followups(rows, "2026-03-09")).toHaveLength(0);
});
it("keeps external channels separate and permits reversible explicit associations", () => {
  const candidate = job({
    source: "Mynavi",
    company: "North Ltd",
    role: "Engineer",
  });
  const similar = job({
    source: "Mynavi",
    company: "Ｎｏｒｔｈ Lab",
    role: "Engineer",
  });
  const s = { ...base, jobs: [sent, candidate, similar] };
  const nearby = relationships(s).forJob(similar);
  expect(nearby.map((x) => x.job.id)).toEqual([sent.id]);
  expect(nearby[0].submitted).toBe(true);
  const linked = linkJobs(s, sent.id, similar.id, true);
  const copy = parseBackup(JSON.stringify({ app: "OfferFlow", data: linked }));
  expect(linked.jobs).toBe(s.jobs);
  expect(copy.jobs).toEqual(
    parseBackup(JSON.stringify({ app: "OfferFlow", data: s })).jobs,
  );
  expect(relationships(copy).forJob(sent)[0].linked).toBe(true);
  expect(linkJobs(copy, similar.id, sent.id, false).jobPairs).toHaveLength(0);
  expect(removeEntry(copy, "jobs", sent.id).jobPairs).toHaveLength(0);
});
it("requires an explicit same-job choice for changes and rejects stale confirmations", () => {
  const [change] = changes(base);
  expect(change.type).toBe("move");
  expect(change.options).toHaveLength(1);
  const s = confirmChange(base, change, change.options[0], "2026-03-22T10:30");
  expect(s.mail[0].actions[0].done).toBe(true);
  expect(s.mail[1].actions[0].at).toBe("2026-03-22T10:30");
  expect(changes(s)).toHaveLength(0);
  expect(() =>
    confirmChange(s, change, change.options[0], "2026-03-22T11:00"),
  ).toThrow();
  expect(base.mail[0].actions[0].done).toBe(false);
  const canceled = { ...base, mail: [base.mail[0], msg("c", "面接中止", "")] };
  const [c] = changes(canceled);
  expect(
    confirmChange(canceled, c, c.options[0]).mail.every(
      (m) => m.actions[0].done,
    ),
  ).toBe(true);
  const detached = {
    ...base,
    mail: [base.mail[0], { ...base.mail[1], jobId: "" }],
  };
  expect(changes(detached)[0].options).toHaveLength(0);
});
it("checks time collisions without equating date-only or uncertain appointments", () => {
  const slot = { kind: "interview", at: "2026-03-21T10:00" };
  expect(
    collisions(
      [
        slot,
        { ...slot, at: "2026-03-21T10:40" },
        { ...slot, uncertain: true },
        { ...slot, at: "2026-03-21" },
      ],
      "2026-03-01",
    ),
  ).toHaveLength(1);
});
it("preserves repeated lines and large edits in both diff directions", () => {
  for (const [a, b] of [
    ["A\nB\nA", "A\nA\nC"],
    ["A\n".repeat(2500), "B\n".repeat(2500)],
  ]) {
    const diff = compareLines(a, b);
    expect(
      diff
        .filter((x) => x.kind !== "add")
        .map((x) => x.line)
        .join("\n"),
    ).toBe(a);
    expect(
      diff
        .filter((x) => x.kind !== "remove")
        .map((x) => x.line)
        .join("\n"),
    ).toBe(b);
  }
});

it("attributes a confirmed frozen copy across platforms without relying on a changing draft", async () => {
  const { confirmVersion } = await import("../src/jobPacket");
  const job = { ...sent, desk: undefined };
  const draft = newResume(job);
  const frozen = {
    ...draft,
    id: "demo-copy",
    captured_at: new Date().toISOString(),
    name: "Version one",
  };
  const s = { ...blankState(), jobs: [job], resumes: [draft, frozen] };
  expect(() => confirmVersion(s, job, draft.id)).toThrow();
  const next = confirmVersion(s, job, frozen.id);
  expect(outcomes(removeEntry(next, "resumes", frozen.id))[0].version).toBe(
    "Version one",
  );
  expect(outcomes(confirmVersion(next, next.jobs[0], ""))[0].version).toBe("");
  expect(s.jobs[0].status).toBe(next.jobs[0].status);
});
it("recognizes interview changes from imported messages without discarding separate reply tasks", async () => {
  const { readMessage } = await import("../src/mail");
  for (const subject of [
    "面接日程変更のお知らせ",
    "Interview rescheduled",
    "面试改期通知",
    "面接中止のお知らせ",
    "Interview canceled",
    "面试取消",
  ]) {
    const notice = readMessage(
      { subject, body: "", receivedAt: base.mail[0].updated },
      "outlook",
    );
    expect(notice, subject).not.toBeNull();
    expect(changes({ mail: [notice] }), subject).toHaveLength(1);
  }
});
it("requires a choice for multiple appointments and keeps unrelated actions pending", () => {
  const more = {
    ...base.mail[1],
    actions: [
      ...base.mail[1].actions,
      ...msg("x", "Other", "2026-03-24T15:00").actions,
      ...msg("y", "Reply", "", "reply").actions,
    ],
  };
  const s = { ...base, mail: [base.mail[0], more] };
  const [change] = changes(s);
  expect(() =>
    confirmChange(s, change, change.options[0], "2026-03-22T11:00"),
  ).toThrow();
  const next = confirmChange(
    s,
    change,
    change.options[0],
    "2026-03-22T11:00",
    0,
  );
  expect(next.mail[1].actions.slice(1)).toEqual(more.actions.slice(1));
  expect(
    changes({ ...s, mail: [{ ...base.mail[0], mailbox: "guopin" }, more] })[0]
      .options,
  ).toHaveLength(0);
});
