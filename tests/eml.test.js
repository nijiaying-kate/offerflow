import { describe, expect, test, vi } from "vitest";
import { parseEml } from "../src/eml";

const parse = (input) =>
  parseEml(new TextEncoder().encode(input.replaceAll("\n", "\r\n")));
const base64 = (text) => Buffer.from(text).toString("base64");

describe("offline email import", () => {
  test("reads folded subject, encoded sender, timezone and quoted printable including soft breaks", () => {
    expect(
      parse(`From: =?utf-8?Q?Example_Team?= <jobs@example.org>
Subject: =?UTF-8?B?${base64("面接")}?=
 =?utf-8?q?=E9=80=9A=E7=9F=A5?=
Date: Sat, 5 Oct 2030 11:30:00 +0900
Content-Type: text/plain; charset=UTF-8
Content-Transfer-Encoding: quoted-printable

=E9=9D=A2=E6=8E=A5 10/15 1=
4:30
ref=3Ds_1`),
    ).toEqual({
      from: "Example Team <jobs@example.org>",
      subject: "面接通知",
      receivedAt: "2030-10-05T02:30:00.000Z",
      body: "面接 10/15 14:30\nref=s_1",
    });
  });

  test("ignores text attachments, nested messages and body alternatives when plain text exists", () => {
    const message = parse(`Subject: 选考时间
Content-Type: multipart/mixed;
 boundary="outer.1"

Preamble
--outer.1
Content-Type: text/plain
Content-Disposition: attachment; filename=instructions.txt

wrong date
--outer.1
Content-Type: text/plain; name="resume.txt"

private
--outer.1
Content-Type: message/rfc822

Subject: Old

old text
--outer.1
Content-Type: multipart/alternative; boundary=outer.1alt

--outer.1alt
Content-Type: text/html

<p>Other formatting</p>
--outer.1alt
Content-Type: text/plain; charset="utf-8"
Content-Transfer-Encoding: Base64

${base64("请于 1 月 4 日前回复。")}
--outer.1alt--
--outer.1--`);
    expect(message).toEqual({
      subject: "选考时间",
      from: "",
      receivedAt: "",
      body: "请于 1 月 4 日前回复。",
    });
  });

  test("extracts inert HTML text without links, scripts, comments, or requests", () => {
    const network = vi.spyOn(globalThis, "fetch").mockRejectedValue(Error());
    try {
      const { body, receivedAt } = parse(`Date: not a date
Content-Type: text/html; charset=utf-8

<html><head><title>hidden</title><style>deadline 1/1</style></head>
<body><!-- Tracker --><img src="https://example.org/x?a=1>b">
<div>Interview&nbsp;1/9&#x20;15&#58;00</div>
<p>A &amp; B <a href="https://example.org/a">schedule</a></p>
<script>alert('x')</script></body></html>`);
      expect(body).toEqual("Interview 1/9 15:00\nA & B schedule");
      expect(receivedAt).toBe("");
      expect(network).not.toHaveBeenCalled();
    } finally {
      network.mockRestore();
    }
  });

  test("honors legacy charsets and preserves raw UTF-8 headers", () => {
    const email = parse(`From: 招聘组 <hr@example.org>
Content-Type: text/plain; charset=gb2312
Content-Transfer-Encoding: quoted-printable

=D6=D0=CE=C4`);
    expect(email.from).toContain("招聘组");
    expect(email.body).toBe("中文");
  });

  test("rejects unsupported or empty exports instead of creating empty reminders", () => {
    expect(() => parse("an Outlook binary or empty text")).toThrow(/eml/);
    expect(() => parse("Subject: Example\n\n")).toThrow(/正文/);
    expect(() => parse("Content-Type: application/pdf\n\n123")).toThrow(/正文/);
    expect(() =>
      parse("Subject: Broken\nContent-Transfer-Encoding: base64\n\n?!"),
    ).toThrow(/Base64/);
    expect(() => parseEml(new Uint8Array(16 * 1024 * 1024))).toThrow(/15 MB/);
  });
});
