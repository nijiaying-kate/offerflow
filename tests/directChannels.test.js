import { describe, expect, it } from "vitest";
import {
  directCountry,
  deadlineText,
  hiringText,
  directQueue,
  japanRows,
  officialLink,
} from "../src/directChannels";
import { blankState, newJob, upsert, parseBackup } from "../src/model";
const job = (changes = {}) =>
  newJob({
    company: "Example",
    role: "Engineer",
    source: "公司官网",
    ...changes,
  });
describe("Japanese direct applications", () => {
  it("includes old batch entries only when the source and market agree", () => {
    const old = job({ source: "企業官网", notes: "官网JP0101｜test" });
    const cn = job({ direct_country: "CN", notes: old.notes });
    const jp = job({ location: "Tokyo, Japan" });
    const generic = job({ source: "Job board", location: "Tokyo" });
    const li = job({ source: "LinkedIn", notes: old.notes });
    expect(japanRows([cn, generic, li, jp, old]).map((x) => x.job.id)).toEqual([
      jp.id,
      old.id,
    ]);
    expect(old.direct_country).toBeUndefined();
    expect(directCountry(cn)).toBe("CN");
    expect(directCountry(job())).toBeUndefined();
  });
  it("keeps a local favorite through backups without changing the job's application state", () => {
    const original = job({ direct_country: "JP", direct_question: "Which course?" });
    const state = upsert(blankState(), "jobs", original);
    const saved = upsert(state, "jobs", { ...original, direct_favorite: true });
    const restored = parseBackup(JSON.stringify({ app: "OfferFlow", data: saved }));
    expect(restored.jobs[0].direct_favorite).toBe(true);
    expect(restored.jobs[0].events).toEqual(original.events);
    expect(directQueue(restored.jobs[0])).toBe("review");
    expect(directQueue({ ...restored.jobs[0], status: "applied" })).toBe("sent");
  });
  it("keeps external applications and independent LinkedIn flags distinct", () => {
    const url = "https://example.org/careers";
    const j = job({
      source: "LinkedIn",
      direct_country: "JP",
      external_url: url,
      job_link: "https://linkedin.com/jobs/view/100",
    });
    expect(officialLink(j)).toBe(url);
    expect(officialLink({ ...j, source: "Mynavi" })).toBe(url);
    expect(
      directQueue(job({ direct_linkedin: "applied", priority: "high" })),
    ).toBe("pending");
    const question = job({ direct_question: "Which course?", priority: "low" });
    expect(directQueue(question)).toBe("review");
    expect(directQueue({...question, direct_receipt_pending:true})).toBe("receipt");
    const draft = job({ direct_ready: true, direct_draft: { files: [], no_file:true, answers:"Example" } });
    expect(directQueue({...draft, direct_draft:undefined})).toBe("pending");
    const saved = upsert(blankState(), "jobs", draft);
    const restored = parseBackup(JSON.stringify({ app:"OfferFlow", data:saved })).jobs[0];
    expect(directQueue(restored)).toBe("ready");
    expect(restored.submission).toBeUndefined();
    expect(directQueue({...restored,status:"applied"})).toBe("sent");
  });
  it("keeps unconfirmed attempts outside confirmed submissions and preserves existing data", () => {
    const other = job({ source: "Other" });
    const old = upsert(blankState(), "jobs", other);
    const pending = job({
      direct_country: "JP",
      direct_receipt_pending: true,
      direct_linkedin: "not_applied",
      status: "to_review",
    });
    const saved = upsert(old, "jobs", pending);
    const restored = parseBackup(
      JSON.stringify({ app: "OfferFlow", data: saved }),
    );
    expect(restored.jobs[0]).toEqual(old.jobs[0]);
    expect(restored.jobs[1].direct_linkedin).toBe("not_applied");
    expect(directQueue(restored.jobs[1])).toBe("receipt");
    const done = upsert(restored, "jobs", { ...pending, status: "applied" })
      .jobs[1];
    expect(directQueue(done)).toBe("sent");
    expect(directQueue({ ...done, is_archived: true })).toBe("archive");
    expect(directQueue(job({ status: "abandoned" }))).toBe("hold");
  });
});

it("distinguishes a missing deadline from an undated hiring rule", () => {
  const j = job({
    direct_country: "JP",
    direct_hiring: "graduate",
    direct_cohort: "2027/28",
    direct_checked: "2026-12-01",
    direct_deadline_rule: "capacity",
  });
  expect(deadlineText(job())).toBe("截止日待核实");
  expect(deadlineText({ ...j, direct_deadline_rule: "unpublished" })).toBe(
    "官网未公布",
  );
  expect(deadlineText(j)).toBe("招满即止");
  expect(hiringText(j)).toBe("新卒");
  expect(japanRows([j])[0].text).toContain("新卒2027/28招满即止");
  const state = upsert(blankState(), "jobs", j);
  const changed = upsert(state, "jobs", {
    ...j,
    deadline: "2027-01-08",
    direct_cutoff_time: "17:15",
  });
  expect(deadlineText(changed.jobs[0])).toBe("2027-01-08 17:15 JST");
  expect(changed.jobs[0].direct_deadline_rule).toBeUndefined();
  const cleared = upsert(changed, "jobs", { ...changed.jobs[0], deadline: "" });
  expect(cleared.jobs[0].direct_cutoff_time).toBeUndefined();
  expect(deadlineText(cleared.jobs[0])).toBe("截止日待核实");
  expect(() =>
    upsert(state, "jobs", {
      ...j,
      deadline: "2027-01-08",
      direct_cutoff_time: "31:80",
    }),
  ).toThrow();
});

it("leaves other channels without a verification date", () => {
  const other = job({source: "Other"});
  const {jobs} = upsert(blankState(), "jobs", other);
  expect(jobs[0].direct_checked).toBeUndefined();
  const data = upsert(blankState(), "jobs", {...other, direct_checked: ""});
  expect(JSON.stringify(data.jobs)).not.toContain("direct_checked");
});
