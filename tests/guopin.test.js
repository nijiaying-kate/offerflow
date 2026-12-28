import { test, expect, vi, afterEach } from "vitest";
import { readGuopin } from "../extension/guopinRead";
afterEach(() => vi.unstubAllGlobals());
test("reads a visible job and ignores search pages and unrelated hosts", () => {
  const page = new URL("https://www.iguopin.com/job?id=19&utm_source=test");
  vi.stubGlobal("location", page);
  const body = { innerText: "搜索" };
  vi.stubGlobal("document", {
    body,
    title: "Example role",
    querySelectorAll: () => [],
    querySelector: () => null,
  });
  expect(readGuopin()).toBeUndefined();
  body.innerText =
    "示例有限公司\n报名截止：2030年3月1日\n岗位职责：Example\n立即投递";
  expect(readGuopin()).toMatchObject({
    company: "示例有限公司",
    deadline: "2030-03-01",
    job_link: "https://www.iguopin.com/job?id=19",
    notes: "Example",
  });
  page.hostname = "fakeiguopin.com";
  expect(readGuopin()).toBeUndefined();
});
