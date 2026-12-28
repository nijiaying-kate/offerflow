import { test, expect, vi, afterEach } from "vitest";
import { searchUrl, discover } from "../extension/linkedinSearch";
import { connectLinkedIn } from "../extension/linkedin";
import { planForSearch, rateJob } from "../src/linkedinProfile";
import { mergePosting } from "../src/linkedinJobs";
import { stateSchema, blankState } from "../src/model";
const plan = {
  country: "JP",
  days: 7,
  limit: 50,
  type: "F",
  work: "2",
  level: "3",
  easy: false,
  groups: [
    { term: "Sample Analyst", enabled: true },
    { term: "Other", enabled: false },
  ],
  exclude: "Sales",
  companies: "Example B",
};
const jp = planForSearch(plan, false);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
test("query encodes region, filters, offset and enabled groups", () => {
  expect(jp.groups).toEqual(["Sample Analyst"]);
  expect(
    Object.fromEntries(new URL(searchUrl(jp, jp.groups[0], 1)).searchParams),
  ).toMatchObject({
    geoId: "101355337",
    f_TPR: "r604800",
    start: "25",
    f_JT: "F",
    f_WT: "2",
    f_E: "3",
  });
  const cn = new URL(
    searchUrl(planForSearch({ ...plan, country: "CN" }, true), "测试", 0),
  );
  expect(cn.searchParams.get("geoId")).toBe("102890883");
  expect(cn.searchParams.has("f_TPR")).toBe(false);
});
test("rankings use evidence and missing JD is left ungraded", () => {
  const example = {
    role: "Sample Analyst",
    linkedin_jd: "Research PhD python sql RStudio",
  };
  const profile = { focus: ["analyst"], skills: ["python", "sql", "rstudio"] };
  // Keyword overlap alone no longer certifies direct experience.
  expect(rateJob(example, plan, profile).score).toBeLessThan(85);
  expect(rateJob({ ...example, linkedin_jd: "" }, plan, profile).grade).toBe(
    "?",
  );
  expect(
    rateJob({ role: "Unrelated", linkedin_jd: "Example" }, plan, profile).grade,
  ).toBe("D");
});
test("worker searches two regions, pages and filters, preserving history", async () => {
  vi.useFakeTimers();
  const tabs = new Map(),
    requests = [],
    messages = [];
  let counter = 0,
    start;
  const create = async ({ url }) => {
    const t = { id: ++counter, url, status: "complete" };
    tabs.set(t.id, t);
    return t;
  };
  vi.stubGlobal("chrome", {
    tabs: {
      create,
      get: async (id) => tabs.get(id),
      remove: async (id) => tabs.delete(id),
      update: async (id, { url }) => {
        tabs.get(id).url = url;
      },
    },
    scripting: {
      executeScript: async ({ target, func, args }) => {
        const params = new URL(tabs.get(target.tabId).url).searchParams;
        const cn = params.get("location") === "China";
        const last = !!params.get("start") || cn;
        if (func.name === "pageState")
          return [{ result: { cards: true, next: !last } }];
        if (func.name === "searchCards") {
          requests.push(params.get("location"));
          return [
            {
              result: (cn
                ? ["3", "4"]
                : last
                  ? ["2", "3"]
                  : ["1", "2", "5", "6"]
              ).map((id) => ({
                id,
                role: id === "5" ? "Sales" : "Sample",
                company: id === "6" ? "Example B" : "Example",
              })),
            },
          ];
        }
        return [{ result: { jd: "Description " + args[0] } }];
      },
    },
  });
  connectLinkedIn({
    sender: { origin: "http://127.0.0.1:5174", frameId: 0 },
    name: "linkedin-search",
    onDisconnect: { addListener() {} },
    onMessage: { addListener: (fn) => (start = fn) },
    postMessage: (m) => messages.push(m),
  });
  const task = start({ plans: [jp, { ...jp, country: "CN" }], known: ["1"] });
  await vi.runAllTimersAsync();
  await task;
  expect(messages.at(-1).error).toBe("");
  expect(requests).toEqual(["Japan", "Japan", "China"]);
  expect(messages.filter((m) => m.excluded)).toHaveLength(2);
  const rows = messages.filter((m) => m.row).map((m) => m.row);
  expect(rows.map((r) => r.id)).toEqual(["2", "3", "4"]);
  const data = stateSchema.parse(
    rows.reduce((s, r) => mergePosting(s, r, r.country), blankState()),
  );
  expect(data.jobs.every((j) => j.status === "to_review")).toBe(true);
  expect(data.jobs[2].linkedin_country).toBe("CN");
  data.jobs[0].status = "offer";
  expect(mergePosting(data, rows[0], "JP").jobs[0].status).toBe("offer");
  expect(tabs.size).toBe(0);
});
test("a stopped scan never creates another tab", async () => {
  const create = vi.fn();
  vi.stubGlobal("chrome", { tabs: { create } });
  for await (const _ of discover([jp], vi.fn(), vi.fn(), () => true, vi.fn()))
    throw Error("unexpected");
  expect(create).not.toHaveBeenCalled();
});

import { experienceHint, conflictsWithFullTime } from "../src/linkedinProfile";
test("distinguish a candidate's experience from company age and handle ranges", () => {
  expect(experienceHint("創業170年以上の歴史。実務経験5年以上")).toEqual({
    minimum: 5,
    label: "5年以上",
  });
  expect(
    experienceHint(
      "40 years in the market. 10–15+ years of experience in analytics",
    ).minimum,
  ).toBe(10);
  expect(experienceHint("具有3至5年相关工作经验").minimum).toBe(3);
  expect(
    experienceHint("Over 100 years of experience delivering services"),
  ).toBeUndefined();
  expect(
    experienceHint(
      "5 years of experience or 2 years of experience with a doctorate",
    ).minimum,
  ).toBe(2);
});
test("full-time selection excludes internships and flags overly senior roles", () => {
  const profile = { focus: ["analyst"], skills: ["python", "sql", "rstudio"] };
  const job = {
    role: "Analyst",
    linkedin_jd: "PhD machine learning python sql RStudio. 10–15+ years of experience",
  };
  expect(rateJob(job, plan, profile).grade).toBe("C");
  for (const title of [
    "インターンシップ",
    "工程师实习",
    "ML Intern",
    "Research Internship",
  ])
    expect(conflictsWithFullTime(title, plan)).toBe(true);
  expect(conflictsWithFullTime("International Analyst", plan)).toBe(false);
  expect(conflictsWithFullTime("Intern", { type: "I" })).toBe(false);
});

import { scoreLinkedIn } from "../src/linkedinScore";
import { gradeFor, weights } from "../src/ragent";
test("shared rubric rewards verified experience and caps material gaps", () => {
  const input = {
    role: "Data Scientist",
    evidence: {
      tasks: "time series modeling, finance, machine learning research",
      required: "PhD python sql pytorch english",
      matched: true,
      explicit: true,
    },
    skills: ["python", "sql", "pytorch"],
    focus: [],
    related: [],
  };
  const score = (extra) =>
    scoreLinkedIn({ ...input, evidence: { ...input.evidence, ...extra } });
  const best = score({});
  expect(best.grade).toBe("S");
  expect(best.grade).toBe(gradeFor(best.score));
  expect(Object.keys(best.points)).toEqual(Object.keys(weights));
  expect(score({ specific: true })).toMatchObject({
    grade: "A",
    gradeType: "挑战型",
    score: 84,
  });
  expect(score({ explicit: false })).toMatchObject({
    grade: "A",
    gradeType: "匹配型",
  });
  expect(score({ degreeGap: true }).score).toBeLessThanOrEqual(74);
  expect(score({ languageGap: true }).score).toBeLessThanOrEqual(64);
  expect(score({ matched: false }).score).toBeLessThanOrEqual(64);
  expect(scoreLinkedIn({ ...input, mismatch: true }).grade).toBe("D");
});
test("newly captured records are graded without changing original events", () => {
  const row = {
    id: "81012",
    role: "Analyst",
    jd: "Time series forecasting using Python and SQL",
    term: "Analyst",
  };
  const job = mergePosting(blankState(), row, "JP").jobs[0];
  const copy = structuredClone(job);
  const result = rateJob(job, plan);
  expect(result.grade).toBe(gradeFor(result.score));
  expect(rateJob(job, { ...plan, groups: [] }).score).toBe(result.score);
  expect(job).toEqual(copy);
});
