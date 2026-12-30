import { it, expect } from "vitest";
import { monthlyDeadlines } from "../src/guopinMonth";
it("orders Beijing deadlines without changing source records or inventing times", () => {
  const j = (role, time = "", extra = {}) => ({
    role,
    company: "示例公司",
    source: "国聘网",
    status: "to_review",
    events: [],
    deadline: "2027-01-31",
    notes: "【报名截止】2027-01-31 " + time + "（北京时间）",
    ...extra,
  });
  const list = [
    j("late", "23:59:59"),
    j("unknown"),
    j("midnight", "00:00:00", { status: "applied" }),
    j("early", "12:15:40", {
      deadline: "2027-01-01",
      status: "abandoned",
      company: "示例乙",
    }),
    j("second", "12:14:01"),
    j("minute", "12:14", { status: "resume_in_progress" }),
    j("old", "", { deadline: "2026-01-01" }),
    j("archived", "", { is_archived: true }),
    j("other", "", { source: "LinkedIn" }),
    j("none", "", { deadline: "" }),
  ];
  const { entries, employers } = monthlyDeadlines(list, "2027-01");
  expect(entries.map((x) => x.job.role)).toEqual([
    "early",
    "midnight",
    "minute",
    "second",
    "late",
    "unknown",
  ]);
  expect(entries[0].stamp).toBe("2027-01-01");
  expect(entries.map((x) => x.group).slice(0, 3)).toEqual([
    "已放弃",
    "已投递",
    "未投递",
  ]);
  expect(employers).toBe(2);
  expect(list[0].role).toBe("late");
});
