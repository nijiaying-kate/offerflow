import { test, expect } from "vitest";
import { extract, retryDelay } from "../posting";
test("extract a public job posting", () => {
  const job = {
    "@type": "JobPosting",
    title: "Analyst",
    hiringOrganization: { name: "Example" },
    description: "<p>SQL</p>",
    validThrough: "2027-04-05T23:00:00Z",
  };
  expect(
    extract(
      '<script type="application/ld+json">' +
        JSON.stringify({ "@graph": [job] }) +
        "</script>",
    ),
  ).toEqual({
    company: "Example",
    role: "Analyst",
    deadline: "2027-04-05",
    jd: "SQL",
  });
});
test("strip scripts from posting text", () =>
  expect(extract("<main>Research<script>hidden</script></main>").jd).toBe(
    "Research",
  ));
test("read the exact Zoho role from escaped JSON, without executing scripts", () => {
  const jobs = [
    { id: "101", Job_Description: "Wrong role" },
    {
      id: "102",
      Posting_Title: "Data & AI",
      City: "Tokyo",
      Japanese_Level: "N2",
      Date_Opened: "2026-12-22",
      Job_Description:
        '<div class="req">Build data-driven products with Python and statistical models.</div><h3>Requirements</h3>SQL',
    },
  ];
  const raw = JSON.stringify(jobs)
    .replaceAll("\\", "\\\\")
    .replaceAll('"', "\\x22")
    .replaceAll("&", "\\x26")
    .replaceAll("-", "\\-");
  const html =
    '<meta property="og:site_name" content="Example"><script>var jobs = JSON.parse(\'' +
    raw +
    "');throw Error()</script>";
  const url = new URL(
    "https://example.zohorecruit.com/jobs/Careers/102?source=test",
  );
  const result = extract(html, url);
  expect(result).toMatchObject({
    company: "Example",
    role: "Data & AI",
    deadline: "",
  });
  expect(result.jd).toContain("Japanese Level: N2");
  expect(result.jd).toContain("data-driven");
  expect(result.jd).toContain("Requirements");
  url.pathname = "/jobs/Careers/103";
  expect(extract(html, url).jd).toBe("");
});
test("prefer a dated Workday entry form deadline over posting expiration", () => {
  const url = new URL(
    "https://example.wd1.myworkdayjobs.com/ja-JP/Example/job/123",
  );
  const html =
    '<script type="application/ld+json">' +
    JSON.stringify({
      "@type": "JobPosting",
      datePosted: "2026-12-12",
      validThrough: "2027-08-01",
      description: "■エントリーシート提出締切日 2期選考：1月31日（日）23:59",
    }) +
    "</script>";
  expect(extract(html, url).deadline).toBe("2027-01-31");
  expect(extract(html.replace("（日）", "（土）"), url).deadline).toBe("");
});
test("honor long retry delays and back off when omitted", () => {
  expect(retryDelay("120", 0)).toBe(120000);
  expect(retryDelay(undefined, 1)).toBeGreaterThan(retryDelay(undefined, 0));
});
