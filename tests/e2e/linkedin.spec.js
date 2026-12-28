import { test, expect } from "@playwright/test";
test("LinkedIn queue, company portal, daily activity and persistence", async ({
  page,
}) => {
  await page.goto("/#linkedin");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("+ 批量导入");
  const input = page.getByLabel("岗位链接列表");
  await input.fill(
    "https://linkedin.com/jobs/view/123/\tExample Labs\tEngineer\tTokyo\t官网\thttps://example.org/apply\nhttps://linkedin.com/jobs/view/123/?trk=x",
  );
  await expect(page.getByText(/可导入 1 · 重复 1/)).toBeVisible();
  await click("加入投递队列");
  await expect(page.getByText("打开申请 ↗")).toHaveAttribute(
    "href",
    "https://example.org/apply",
  );
  await click("已投递");
  await click("已投递 1");
  await expect(page.getByLabel("投递日期")).toBeVisible();
  await click("招聘平台");
  await expect(page.locator(".hub-summary strong").first()).toHaveText("1");
  await expect(page.locator(".hub-summary strong").nth(1)).toHaveText("1");
  await page.getByLabel("Example Labs 进度").selectOption("interviewing");
  await expect(page.getByLabel("Example Labs 进度")).toHaveValue(
    "interviewing",
  );
  await click("今日求职");
  await click("投递与复盘");
  await expect(page.locator(".activity")).toContainText("Example Labs");
  await page.reload();
  await click("招聘平台");
  await page.locator(".sectionLinks").getByText("LinkedIn").click();
  await click("面试 1");
  await page.getByLabel("选择当前显示岗位").check();
  await click("批量归档");
  await click("已归档 1");
  await click("恢复");
  await click("面试 1");
});

import { connectLinkedIn } from "../../extension/linkedin.js";
test("search scans rendered cards, skips existing IDs and saves JD", async ({
  page,
  context,
}) => {
  const search = await context.newPage();
  const detail = await context.newPage();
  const searchUrl = "https://www.linkedin.com/jobs/search/?keywords=example";
  await context.route("https://www.linkedin.com/**", (r) =>
    r.fulfill({
      contentType: "text/html; charset=utf-8",
      body:
        r.request().url() === searchUrl
          ? "<ul>" +
            [123, 123, 124]
              .map(
                (id) =>
                  '<li data-occludable-job-id="' +
                  id +
                  '"><a href="/jobs/view/' +
                  id +
                  '/"><strong>Test role</strong></a><div class="artdeco-entity-lockup__subtitle">Example Labs</div><div class="artdeco-entity-lockup__caption">Tokyo</div></li>',
              )
              .join("") +
            "</ul>"
          : '<h1>Test role</h1><div id="job-details">Sample description ' +
            new URL(r.request().url()).pathname +
            '</div><button class="jobs-apply-button">Easy Apply</button>',
    }),
  );
  await search.goto(searchUrl);
  let visits = 0;
  const load = async ({ url }) => {
    visits++;
    await detail.goto(url);
    return { id: 2 };
  };
  global.chrome = {
    tabs: {
      query: async () => [{ id: 1, url: searchUrl }],
      create: load,
      update: (_, options) => load(options),
      get: () => Promise.resolve({ status: "complete", url: detail.url() }),
      remove: async () => {},
    },
    scripting: {
      executeScript: async ({ target, func, args }) => [
        {
          result: await (target.tabId === 1 ? search : detail).evaluate(
            func,
            args[0],
          ),
        },
      ],
    },
  };
  await page.exposeFunction("mockPort", async (known) => {
    let start;
    const replies = [];
    connectLinkedIn({
      name: "linkedin-search",
      sender: { origin: "http://127.0.0.1:5174", frameId: 0 },
      onDisconnect: { addListener() {} },
      onMessage: { addListener: (f) => (start = f) },
      postMessage: (data) => replies.push(data),
    });
    await start({ known });
    return replies;
  });
  await page.goto("/#linkedin");
  await page.evaluate(() => {
    document.documentElement.dataset.offerflowLinkedin = "1";
    window.addEventListener("offerflow-li-start", async (e) => {
      for (const detail of await window.mockPort(e.detail))
        window.dispatchEvent(
          new CustomEvent("offerflow-li-result", { detail }),
        );
    });
  });
  const scan = page.getByRole("button", { name: "抓取当前搜索页" });
  await scan.click();
  await expect(page.getByText(/本页完成 · 新增 2/)).toBeVisible({
    timeout: 15000,
  });
  await scan.click();
  await expect(
    page.getByText(/本页完成 · 新增 0 · 补充 0 · 跳过 2/),
  ).toBeVisible();
  expect(visits).toBe(2);
  await page.reload();
  await page.getByRole("button", { name: "JD", exact: true }).first().click();
  await expect(page.locator("dialog article")).toContainText(
    "Sample description",
  );
  delete global.chrome;
});

import { searchCards, readPosting } from "../../extension/linkedin.js";
test("modern search excludes the selected detail link and reads all 25 cards", async ({
  page,
}) => {
  await page.route("https://www.linkedin.com/**", (r) =>
    r.fulfill({
      contentType: "text/html; charset=utf-8",
      body: r.request().url().includes("search-results")
        ? '<a href="/jobs/view/100/">Selected role</a>' +
          Array.from(
            { length: 25 },
            (_, i) =>
              '<div role="button" componentkey="job-card-component-ref-' +
              (i + 100) +
              '"><p>Selected, Role<br>Role</p><p>Example</p><p>Shanghai</p></div>',
          ).join("")
        : "<section><div><h2>About the job</h2></div><p>Example specification… more</p></section><h2>About the company</h2>",
    }),
  );
  await page.goto(
    "https://www.linkedin.com/jobs/search-results/?currentJobId=100",
  );
  const rows = await page.evaluate(searchCards);
  expect(rows).toHaveLength(25);
  expect(rows[0]).toMatchObject({
    company: "Example",
    location: "Shanghai",
    role: "Role",
    id: "100",
  });
  await page.goto("https://www.linkedin.com/jobs/view/100/");
  expect((await page.evaluate(readPosting, "100")).jd).toBe(
    "Example specification",
  );
});

test("search settings persist, active search stays separate from the queue", async ({
  page,
}) => {
  await page.goto("/#linkedin");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("搜索条件 ▾");
  await page.getByPlaceholder("新增关键词").fill("Synthetic research");
  await click("＋ 添加");
  await page.reload();
  await page.evaluate(() => {
    document.documentElement.dataset.offerflowLinkedin = "1.6.0";
    window.addEventListener("offerflow-li-start", (e) => {
      const plan = e.detail.plans[0];
      const emit = (detail) =>
        window.dispatchEvent(
          new CustomEvent("offerflow-li-result", { detail }),
        );
      emit({
        row: {
          country: plan.country,
          term: plan.groups.at(-1),
          role: "Synthetic research",
          company: "Example Labs",
          jd: "Example",
          id: "999",
        },
      });
      emit({ done: true });
    });
  });
  await click("搜索新岗位");
  await expect(page.getByRole("button", { name: "新发现 1" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const reason = page.locator("td.li-reason");
  await expect(reason).toContainText("匹配");
  await expect(reason).toContainText("待核实");
  await expect(
    page.getByRole("button", { name: "Example Labs 评级理由" }),
  ).toHaveText(/^[SABCD] \/ \d+/);
  await click("Example Labs 评级理由");
  await expect(page.getByRole("dialog")).toContainText("Synthetic research");
  await click("关闭");
  await click("加入队列");
  await click("待投递 1");
  await expect(page.getByLabel("岗位", { exact: true })).toHaveValue(
    "Synthetic research",
  );
});
