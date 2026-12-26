import { test, expect } from "vitest";
import { careerRows } from "../bloomOrders";
test("mirror only unfinished career actions with matching source, excluding mixed originals", () => {
  const x = {
    id: "abc",
    text: "private https://example.org",
    type: "随手记",
    d: "2027-01-01",
    progress: "",
    done: "",
    time: "",
  };
  const stamp = JSON.stringify([
    x.id,
    0,
    {
      text: "private example.org",
      progress: "",
      planned: x.d,
      time: "",
      kind: "note",
      important: false,
      completed: "",
    },
  ]);
  const hit = {
    stamp,
    actions: [
      { title: "准备面试", deadline: "2027-01-04" },
      { title: "写论文" },
      { title: "投递", checked: true },
      { title: "面谈", deletedOn: x.d },
      { title: "面试稿", manualGroup: 1 },
    ],
  };
  const db = { language: "zh", items: [x], smartOverview: { entries: [hit] } };
  const rows = careerRows(db);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    title: "准备面试",
    due: "2027-01-04",
    links: [],
  });
  expect(JSON.stringify(rows)).not.toContain("private");
  x.text = "写论文";
  expect(careerRows(db)).toEqual([]);
});
