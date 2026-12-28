import { it, expect, vi, afterEach } from "vitest";
import { findPosting, agentPosting } from "../src/agentPosting";
afterEach(() => vi.unstubAllGlobals());
it("matches recommendation and search URLs for one R-Agent posting only", () => {
  const url = "https://mypage.r-agent.com/joboffers/123";
  const job = { job_link: url + "?from=search" };
  expect(findPosting([job], url + "?from=recommend")).toBe(job);
  expect(findPosting([job], url + "4")).toBeUndefined();
  expect(
    findPosting([job], "https://example.org/joboffers/123"),
  ).toBeUndefined();
});
it("accepts only the requested id and keeps the observed application state", async () => {
  const win = new EventTarget();
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", {
    documentElement: { dataset: { offerflowRole: "read-v1" } },
  });
  win.addEventListener("offerflow-role-read", () => {
    for (const id of ["456", "123"])
      win.dispatchEvent(
        new CustomEvent("offerflow-role-result", {
          detail: { id, description: "JD " + id, observed: "requested" },
        }),
      );
  });
  await expect(agentPosting("123")).resolves.toMatchObject({
    jd: "JD 123",
    submitted: true,
  });
});
