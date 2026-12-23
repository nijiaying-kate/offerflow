import { test, expect } from "vitest";
import { prepare, patchJobs, jobId } from "../src/linkedinJobs";
import { stateSchema, blankState } from "../src/model";
import { applicationDays } from "../src/daily";
import { summarize } from "../src/channels";
const url = "https://www.linkedin.com/jobs/view/123/";
test("normalize job IDs across tracking, search and archived jobs", () => {
  const input = [
    url + "?trk=1",
    "https://jp.linkedin.com/jobs/view/dev-123",
    "https://linkedin.com/jobs/search/?currentJobId=123",
    "https://badlinkedin.com/jobs/view/123",
  ].join("\n");
  const result = prepare(input, [], "JP");
  expect(result.rows).toHaveLength(1);
  expect(result.errors).toHaveLength(1);
  expect(result.duplicates).toHaveLength(2);
  expect(
    prepare(url, [{ ...result.rows[0], is_archived: true }], "JP").rows,
  ).toHaveLength(0);
  expect(jobId("javascript:alert(1)")).toBe("");
});
test("batch application history survives archive and backup schema", () => {
  const jobs = prepare(
    "url,company,role,location,method,external,deadline\n" +
      url +
      ',Example,"Role, A",Tokyo,官网,https://example.org,2027-01-01\n' +
      url.replace("123", "124") +
      ",Example,B,Tokyo,Easy Apply",
    [],
    "JP",
  ).rows;
  expect(jobs).toHaveLength(2);
  const ids = new Set(jobs.map((j) => j.id));
  const state = stateSchema.parse(
    patchJobs(
      patchJobs({ ...blankState(), jobs }, ids, { status: "applied" }),
      ids,
      { is_archived: true },
    ),
  );
  expect(state.jobs[0].direct_country).toBe("JP");
  expect(summarize(state.jobs)).toMatchObject({ companies: 1, roles: 2 });
  expect([...applicationDays(state.jobs).values()][0]).toHaveLength(2);
});
import { mergePosting } from "../src/linkedinJobs";
test("capture fills missing details without losing edits or application history", () => {
  const old = {
    ...prepare(url, [], "JP").rows[0],
    company: "Custom",
    notes: "Keep",
    status: "applied",
    is_archived: true,
  };
  const state = { ...blankState(), jobs: [old] };
  const row = {
    id: "123",
    company: "Other",
    role: "Role",
    jd: "Job description",
  };
  const next = stateSchema.parse(
    mergePosting(mergePosting(state, row, "CN"), row, "CN"),
  );
  expect(next.jobs).toHaveLength(1);
  expect(next.jobs[0]).toMatchObject({
    company: "Custom",
    notes: "Keep",
    linkedin_country: "JP",
    is_archived: true,
    status: "applied",
    linkedin_jd: row.jd,
    role: row.role,
  });
});
