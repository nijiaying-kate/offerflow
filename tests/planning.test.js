import { test, expect } from "vitest";
import { period, upcoming, schedule } from "../src/planning";
import { blankState, parseBackup, meta } from "../src/model";
test("automatic and manual horizons and current work", () => {
  const day = "2026-12-26";
  const task = { horizon: "auto", deadline: "2027-01-01", status: "todo" };
  expect(period(task, day)).toBe("short");
  expect(period({ ...task, deadline: "2027-01-02" }, day)).toBe("medium");
  expect(period({ ...task, deadline: "2027-01-25" }, day)).toBe("long");
  expect(period({ ...task, horizon: "long" }, day)).toBe("long");
  expect(upcoming(task, day)).toBe(true);
  expect(upcoming({ ...task, status: "done" }, day)).toBe(false);
});
test("schedule omits obsolete deadlines after submission", () => {
  expect(
    schedule([
      { journey: {}, status: "waiting_for_response", deadline: "2027-01-01" },
    ])[0].when,
  ).toBe("");
});
test("restore tasks and legacy workspaces", () => {
  const data = blankState();
  const restore = () => parseBackup(JSON.stringify({ app: "OfferFlow", data }));
  delete data.tasks;
  expect(restore().tasks).toEqual([]);
  data.tasks = [
    {
      ...meta(),
      title: "Example",
      project: "Research",
      deadline: "",
      notes: "",
      priority: false,
      status: "todo",
      completed: null,
      horizon: "long",
    },
  ];
  expect(restore().tasks).toEqual(data.tasks);
});
