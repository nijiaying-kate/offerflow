import { test, expect } from "vitest";
import { flowRows, receive } from "../src/bloomSync";
test("only linked tasks accept plans and completion, independent of application status", () => {
  const s = {
    jobs: [
      {
        id: "abc",
        company: "Test",
        role: "Engineer",
        status: "saved",
        next_action: "Prepare",
        notes: "secret",
        deadline: "2027-01-31",
      },
    ],
    tasks: [],
    resumes: [],
  };
  const [r] = flowRows(s);
  expect(JSON.stringify(r)).not.toContain("secret");
  const update = {
    key: r.key,
    done: true,
    doneAt: 20,
    scheduledAt: 10,
    d: "2027-01-01",
    time: "14:00",
  };
  const next = receive(s, [update, { ...update, key: "foreign" }]);
  expect(next.jobs).toBe(s.jobs);
  expect(Object.keys(next.bloomPlans)).toEqual([r.key]);
  expect(receive(next, [update])).toBe(next);
  expect(
    flowRows(
      receive(next, [
        { ...update, done: false, doneAt: 19, scheduledAt: 21, time: "16:00" },
      ]),
    )[0],
  ).toMatchObject({ done: true, time: "16:00", deadline: "2027-01-31" });
});
