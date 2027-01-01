import { test, expect, vi } from "vitest";
import { applicationDays, applicationTotals } from "../src/daily";
import { desktopItems, reminderPlan } from "../src/reminderPlan";
import { todayList } from "../src/strategy";
import { newJob } from "../src/model";
import { agenda } from "../src/mail";
import { bloomBridge } from "../bloomBridge";

vi.mock("vite", () => ({ loadEnv: () => ({}) }));

test("weekly counts preserve archive and source rows, with explicit transitive links only", () => {
  const week = "2026-06-01";
  const jobs = [week, "2026-05-31", "2026-06-07", week, ""].map(
    (applied_date, i) =>
      newJob({
        id: String(i),
        company: "Example",
        role: "Planner",
        is_archived: !i,
        status: "waiting_for_response",
        applied_date,
      }),
  );
  const grouped = applicationDays(jobs);
  const pairs = [
    ["0", "1"],
    ["1", "2"],
    ["2", "0"],
  ];
  expect(applicationTotals(grouped, week)).toEqual({ total: 3, unique: 3 });
  expect(applicationTotals(grouped, week, pairs)).toEqual({
    total: 3,
    unique: 2,
  });
  expect(applicationTotals(grouped, "2026-05-25", pairs)).toEqual({
    total: 1,
    unique: 1,
  });
  expect(grouped.get("unknown")[0].job).toBe(jobs[4]);
});

test("job deadlines, follow-ups and mail share urgency without hiding separate actions", () => {
  const clock = "2026-06-01T09:00";
  const job = newJob({
    company: "Example",
    role: "Planner",
    deadline: "2026-06-01",
    journey: { due: "2026-06-01T23:59" },
    next_action: "申请截止",
  });
  const state = { jobs: [job] };
  const rows = agenda(state);
  expect(reminderPlan(rows, clock, []).sections.今天).toHaveLength(1);
  const now = Date.parse(clock);
  expect(desktopItems(rows, {}, now)).toHaveLength(1);
  expect(desktopItems(rows, {}, now + 86400000)).toHaveLength(0);
  job.next_action = "准备材料";
  expect(reminderPlan(agenda(state), clock, []).sections.今天).toHaveLength(2);
  expect(reminderPlan([], clock, [{ job }]).pending).toBe(true);
  job.is_archived = true;
  expect(reminderPlan(agenda(state), clock, []).pending).toBe(false);
  state.mail = ["guopin", "outlook"].map((source) => ({
    id: source,
    source,
    jobId: job.id,
    actions: [
      { kind: "reply", at: "2026-06-01T09:15" },
      { kind: "assessment", at: "", uncertain: true },
    ],
  }));
  const mail = agenda(state);
  const plan = reminderPlan(mail, clock, []);
  expect(plan.sections.今天).toHaveLength(2);
  expect(plan.sections.待核对).toHaveLength(2);
  expect(
    desktopItems(mail, { outlook: true }, now).map((r) => r.item.mail.source),
  ).toEqual(["outlook"]);
});

test("career backup requires the exact loopback socket, host and origin on either workspace", () => {
  let serve;
  bloomBridge({
    config: { mode: "test", root: "." },
    middlewares: {
      use(fn) {
        serve = fn;
      },
    },
  });
  function status(port, host = port, origin = host) {
    const req = {
      url: "/__bloom_career",
      method: "POST",
      socket: { localPort: port, remoteAddress: "127.0.0.1" },
      headers: {
        host: "127.0.0.1:" + host,
        origin: "http://127.0.0.1:" + origin,
        "sec-fetch-site": "same-origin",
      },
    };
    const res = {
      setHeader() {},
      writeHead(n) {
        this.status = n;
        return this;
      },
      end() {},
    };
    serve(req, res);
    return res.status;
  }
  expect(status(5174)).toBe(404);
  expect(status(5173)).toBe(404);
  expect(status(5174, 5174, 5173)).toBe(403);
  expect(status(5218, 5174)).toBe(403);
  expect(status(5218)).toBe(403);
});

test("a queue item already shows its future deadline but keeps the separate interview", () => {
  const job = newJob({
    company: "Demo",
    role: "Engineer",
    deadline: "2026-06-03",
  });
  const rows = agenda({ jobs: [job] });
  rows.push({
    id: "invite",
    job,
    kind: "interview",
    label: "面试",
    at: "2026-06-04T14:00",
  });
  const focus = todayList(
    rows,
    [{ job, bucket: "优先投递" }],
    [],
    "2026-06-01T09:00",
  );
  expect(focus.map((x) => x.label)).toEqual(["核对后投递", "提前准备 · 面试"]);
});
