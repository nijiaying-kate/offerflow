import { test, expect } from "vitest";
import { extractMailActions } from "../src/mailDates.js";

const receivedAt = "2026-12-29T12:00:00Z";
const actions = (body, subject = "") =>
  extractMailActions({ subject, body, receivedAt });
function local(absolute) {
  const date = new Date(absolute);
  return new Date(+date - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}

test("separates the response deadline and interview from a single invitation", () => {
  expect(
    actions(
      "请于2027年1月4日 18:00 前回复。面试时间：2027年1月5日 14:30。",
      "面试邀请",
    ),
  ).toMatchObject([
    { kind: "reply", at: "2027-01-04T18:00", uncertain: false },
    { kind: "interview", at: "2027-01-05T14:30", uncertain: false },
  ]);
});
test("keeps the response deadline separate from the interview and converts Beijing time", () => {
  const rows = actions(
    "请于12月31日 23:30（北京时间）前回复，面试时间：1月5日下午3点半（日本時間）。",
    "面试邀请",
  );
  expect(rows).toMatchObject([
    { kind: "reply", at: local("2026-12-31T23:30+08:00"), uncertain: false },
    {
      kind: "interview",
      at: local("2027-01-05T15:30+09:00"),
      uncertain: false,
    },
  ]);
  expect(rows[0].evidence).toContain("前回复");
  expect(
    actions("2027年1月2日 8:00-09:00 (北京时间) 在线笔试。"),
  ).toMatchObject([
    { kind: "assessment", at: local("2027-01-02T08:00+08:00") },
  ]);
  expect(actions("面试日期：2027-01-05\n时间：下午3点")).toMatchObject([
    { kind: "interview", at: "2027-01-05T15:00" },
  ]);
});
test("converts a Japanese slot and ignores addresses and the quoted invitation", () => {
  expect(
    actions(
      "面接会場：東京都千代田区1-1-1\n面接日時：１月８日（金）午後２時３０分～３時３０分（日本時間）\n1月6日までにご返信ください\n差出人: Example\n面接日時：1月7日",
      "面接のご案内",
    ),
  ).toMatchObject([
    { kind: "interview", at: local("2027-01-08T14:30+09:00") },
    { kind: "reply", at: "2027-01-06" },
  ]);
});
test("extracts two actions even without punctuation, supports English month names and AM/PM", () => {
  expect(
    actions(
      "Please respond by Jan. 2, 2027 at 12:30 AM for your interview on 5 January 2027 at 2 pm.",
      "Interview invitation",
    ),
  ).toMatchObject([
    { kind: "reply", at: "2027-01-02T00:30" },
    { kind: "interview", at: "2027-01-05T14:00" },
  ]);
});
test("handles a reply deadline before the interview in one Chinese phrase", () => {
  expect(
    actions("请于1月2日 18:00前确认是否参加1月3日 14:00的面试。"),
  ).toMatchObject([
    { kind: "reply", at: "2027-01-02T18:00" },
    { kind: "interview", at: "2027-01-03T14:00" },
  ]);
});
test("inherits a heading, preserves a date-only deadline, and avoids duplicate alerts", () => {
  expect(
    actions("截止时间：2027-01-05\n请于1月5日之前完成测评", "在线测评邀请"),
  ).toMatchObject([{ kind: "assessment", at: "2027-01-05", uncertain: false }]);
  expect(actions("提交截止：2027/01/03", "申请材料补交")).toMatchObject([
    { kind: "deadline", at: "2027-01-03" },
  ]);
  expect(
    actions("Date: 2027-01-02\nTime: 09:00-10:00 JST", "Interview"),
  ).toMatchObject([{ kind: "interview", at: local("2027-01-02T09:00+09:00") }]);
});
test("requires manual review for changes, relative dates, ambiguous options and invalid times", () => {
  for (const text of [
    "面试时间改为1月6日 15:00",
    "面试时间：2027年1月6日10:00 或 14:00",
    "Interview cancelled January 9",
    "面接候補日 1/8 または 1/9",
    "面试定在明天",
    "面试时间: 2027-02-29",
    "面试时间: 1月5日25:30",
    "Interview Jan 5 at 2pm PST",
    "Interview on 01/05",
  ]) {
    expect(actions(text), text).toMatchObject([{ uncertain: true }]);
  }
  expect(actions("请在明天前回复", "招聘通知")[0].at).toBe("");
  expect(actions("筆記試験は1月5日\n筆記試験は1月6日")).toMatchObject([
    { uncertain: true },
    { uncertain: true },
  ]);
});
test("saves an undated result without promoting a historical date to a task", () => {
  expect(
    actions("感谢您参加12月20日的面试，您未通过此次选拔。", "面试结果通知"),
  ).toMatchObject([{ kind: "result", at: "", uncertain: true }]);
  expect(
    actions("We regret that your application was not selected."),
  ).toMatchObject([{ kind: "result", at: "" }]);
  expect(actions("详情请登录个人中心查看。", "校园招聘进度通知")).toMatchObject(
    [{ kind: "followup", at: "" }],
  );
});
test("ignores generic traffic, marketing, quoted replies, URLs and no-reply text", () => {
  for (const [body, subject] of [
    ["Please submit a report by Jan 5.", "Deadline"],
    ["Please reply before 2027-01-05.", "Reply required"],
    ["请于1月5日前回复。", "提交截止"],
    ["支払い期限: 1月5日", "提出期限"],
    ["We regret this billing error.", "Payment unsuccessful"],
    ["求职平台验证码 012345，请保密", "求职平台验证码"],
    ["Your login code expires January 4", "Security"],
    ["Interview with your dream team.", "Job alert"],
    ["面试截止1月8日", "为你推荐新职位"],
    ["All set.\nOn Tue, Jan 5, Example wrote:\nInterview on Jan 8", "Re: OK"],
  ])
    expect(actions(body, subject)).toEqual([]);
  expect(
    actions(
      "请勿回复。https://example.org/2026-12-30\n面试时间：1月4日",
      "面试邀请",
    ),
  ).toMatchObject([{ kind: "interview", at: "2027-01-04" }]);
});

test("skips hiring digests, scout shortcuts, registrations and holiday notices", () => {
  for (const [subject, body] of [
    ["Example teams are hiring", "Apply by January 5."],
    ["New jobs similar to Analyst", "Hiring managers are waiting."],
    ["Hiring trends this month", "Please reply."],
    ["新しいスカウトが届きました", "面談をご希望の方は返信する場合はこちら"],
    ["応募先のご案内", "応募依頼フォームはこちら"],
    ["採用マイページ登録完了", "応募後の選考について"],
    [
      "年末年始休業に伴うお知らせ",
      "1月3日までにいただいたご応募への返信にはお時間がかかります。",
    ],
  ])
    expect(actions(body, subject), subject).toEqual([]);
});
test("a Japanese receipt doesn't turn service hours into a reply deadline", () => {
  expect(
    actions(
      "自動返信メールです。年末年始休業のため、1月4日までにいただいたメールの返信にお時間を頂戴します。改めてご連絡いたしますのでお待ちください。今後の選考は面接を予定しています。結果は1月8日までにご連絡いたします。ご不明点はご連絡ください。",
      "エントリーを受け付けました",
    ),
  ).toMatchObject([{ kind: "result", at: "" }]);
  expect(
    actions(
      "ご応募ありがとうございます。1月3日までに履歴書をアップロードしてください。",
      "エントリー受付完了",
    ),
  ).toMatchObject([{ kind: "deadline", at: "2027-01-03" }]);
});
test("keeps document requests, tests and genuine interviews with portal links", () => {
  expect(
    actions("職務経歴書を添付してご送付ください。", "応募書類のお願い"),
  ).toMatchObject([{ kind: "deadline", at: "" }]);
  expect(
    actions("1月8日 17時までにSPI3を受検してください。", "適性テストのご案内"),
  ).toMatchObject([{ kind: "assessment", at: "2027-01-08T17:00" }]);
  expect(
    actions("面接日時：1月4日 14:00\n返信する場合はこちら", "一次面接のご案内"),
  ).toMatchObject([{ kind: "interview", at: "2027-01-04T14:00" }]);
});
