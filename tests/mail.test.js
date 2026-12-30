import { expect, test } from "vitest";
import {
  mailboxOf,
  agenda,
  calendarFile,
  readMessage,
  saveMails,
  reviseMail,
  localTime,
} from "../src/mail";
import { newJob, blankState, removeEntry, parseBackup } from "../src/model";

const invite = {
  id: "123",
  from: "Example",
  subject: "面试邀请",
  body: "请于2027年1月4日 18:00 前回复。面试时间：2027年1月5日 14:30。",
  receivedAt: "2027-01-01T00:00:00.000Z",
};
const original = readMessage(invite, "outlook");
const backup = (data) =>
  parseBackup(JSON.stringify({ app: "OfferFlow", data }));
test("preserves edits on re-sync, rejects stale writers and de-duplicates paste and file imports", () => {
  const loaded = saveMails(blankState(), [original]);
  const revised = reviseMail(loaded, original, {
    ...original,
    actions: original.actions.map((a) => ({ ...a, done: a.kind === "reply" })),
  });
  const next = saveMails(revised, [
    readMessage(invite, "outlook"),
    readMessage({ ...invite, id: "" }, "eml"),
  ]);
  expect(next.mail).toHaveLength(1);
  expect(agenda(next).map((x) => x.kind)).toEqual(["interview"]);
  expect(() => reviseMail(next, { ...original, updated: "" }, null)).toThrow();
  expect(reviseMail(next, next.mail[0], null).mail).toEqual([]);
  const paste = (time) =>
    readMessage({ ...invite, id: "", receivedAt: time }, "paste");
  expect(
    saveMails(blankState(), [
      paste(invite.receivedAt),
      paste("2027-01-01T00:02:00.000Z"),
    ]).mail,
  ).toHaveLength(1);
});
test("keeps acknowledgements and job alerts out of the agenda", () => {
  const m = readMessage(
    {
      subject: "【Example】エントリーを受け付けました",
      body: "公司已收到应聘。预览未列明截止时间。",
    },
    "digest",
  );
  expect(m.actions).toMatchObject([{ kind: "receipt", done: true }]);
  expect(
    readMessage(
      { subject: "New jobs similar to Developer", body: "Interview tips" },
      "outlook",
    ),
  ).toBeNull();
  expect(agenda({ jobs: [], mail: [m] })).toEqual([]);
});
test("combines local job dates, Japan cutoffs, interviews, and dated replies without changing job state", () => {
  const job = newJob({
    company: "Example",
    role: "Analyst",
    deadline: "2027-01-03",
    direct_cutoff_time: "19:00",
  });
  const applied = newJob({
    ...job,
    id: "applied",
    status: "applied",
    deadline: "2027-01-02",
  });
  const state = {
    ...blankState(),
    jobs: [job, applied],
    mail: [{ ...original, jobId: job.id }],
  };
  const events = agenda(state);
  expect(events.map((e) => e.at)).toEqual([
    localTime("2027-01-03T19:00+09:00"),
    "2027-01-04T18:00",
    "2027-01-05T14:30",
  ]);
  expect(backup(state).mail[0].jobId).toBe(job.id);
  expect(backup(removeEntry(state, "jobs", job.id)).mail[0].jobId).toBe("");
  expect(() => backup({ ...state, jobs: [] })).toThrow();
  expect(() => backup({ ...state, mail: [original, original] })).toThrow();
  expect(backup(blankState()).mail).toBeUndefined();
});
test("escapes calendar text, preserves a date without a time and does not export uncertain dates", () => {
  const date = readMessage(
    {
      ...invite,
      subject: "Interview\nBEGIN:ATTENDEE",
      body: "Interview on January 5, 2027",
    },
    "outlook",
  );
  const file = calendarFile(date, 0);
  expect(file).toContain("DTSTART;VALUE=DATE:20270105");
  expect(file).not.toContain("\nBEGIN:ATTENDEE");
  expect(calendarFile(original, 0)).toContain("TRIGGER:-PT1H");
  expect(calendarFile(readMessage({ body: "请补交资料" }, "paste"), 0)).toBe(
    "",
  );
});

test("distinguishes Guopin from Outlook and converts explicit Beijing times", () => {
  const msg = {
    ...invite,
    subject: "【国聘】Example 笔试通知",
    body: "笔试时间：2027年1月5日 18:00 北京时间。",
  };
  const row = readMessage(msg, "guopin");
  const noZone = readMessage(
    { ...msg, body: msg.body.replace("北京时间", "") },
    "guopin",
  );
  expect(noZone.actions[0].uncertain).toBe(true);
  expect(row.actions).toMatchObject([
    {
      kind: "assessment",
      at: localTime("2027-01-05T10:00:00.000Z"),
      uncertain: false,
    },
  ]);
  const state = saveMails(blankState(), [row, row, readMessage(msg, "digest")]);
  expect(backup(state).mail.map((m) => m.source)).toEqual(["digest", "guopin"]);
  const receipt = readMessage(
    { ...invite, subject: "【国聘】投递成功", body: "国聘网已收到简历。" },
    "guopin",
  );
  expect(receipt.actions).toMatchObject([{ kind: "receipt", done: true }]);
});

test("separates manual mailbox ownership on sync and backup without changing legacy imports", () => {
  for (const source of ["paste", "eml"]) {
    const old = readMessage(invite, source);
    const local = readMessage(invite, source, "guopin");
    const state = backup(
      saveMails(blankState(), [
        old,
        local,
        readMessage(invite, source, "outlook"),
        local,
      ]),
    );
    expect(state.mail.map(mailboxOf)).toEqual(["guopin", "outlook"]);
    expect(state.mail[0].actions.every((a) => a.uncertain)).toBe(true);
    expect(state.mail[1].actions.some((a) => !a.uncertain)).toBe(true);
  }
});
