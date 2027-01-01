// Plain text only. Extract candidates for review, never infer an application status.
const receipt =
  /(?:エントリー|応募)(?:を|の)?(?:受け?付け?(?:いたし|し)?ました|受付完了|受領しました|(?:いただき|頂き)?ありがとうございます)|thank you for (?:applying|your application)/i;
const result =
  /选考结果|面试结果|笔试结果|录用通知|未通过|未能进入|婉拒|選考結果|合否|不採用|内定|見送り|ご縁がなく|(?:job|employment) offer|interview (?:result|outcome)|not selected|not moving forward|unsuccessful|we regret|received your application|application (?:has been|was) received|application (?:status|update|received)|投递成功|收到.{0,8}简历/i;
const reply =
  /回复|回信|回覆|确认(?:出席|参加|是否|时间|邮件)|反馈.{0,5}(?:时间|意向)|要返信|出欠|(?:返信|回答|ご連絡)(?:期限|締切|を?お願い|を?お待ち|願|ください|下さい|して|いただ|頂|が必要|必須|のほど)|confirm (?:by|your|whether|attendance|availability|participation)|\b(?:reply|respond|rsvp)\b|response (?:by|required|deadline)|your availability/i;
const assessment =
  /笔试|考试|测评|测验|在线测试|適性(?:検査|試験|テスト)|SPI(?:3|検査|受検|テスト)|玉手箱|筆記試験|受検|受験|web\s*テスト|テストセンター|assessment|(?:coding|online|aptitude|written) test/i;
const interview =
  /面[试試]|面談|面接|面谈|[一二三终]面(?=邀请|时间|安排|通知|通过|定于|[:：\s]|$)|interview/i;
const deadline =
  /截止|截至|最晚|提交|补交|补充材料|报名期限|报名时间|材料递交|締[め切]|〆切|期限|提出|までに|(?:応募書類|履歴書|職務経歴書|エントリーシート).{0,30}(?:送付|添付|アップロード)|deadline|due (?:by|on|date)|submit|complete by|upload/i;
const context =
  /【国聘】|招聘|求职|网申|申请材料|岗位|职位|投递|报名截止|面邀|简历|应聘|选考|录用|校招|社招|採用|選考|応募|エントリー|履歴書|職務経歴|会社説明会|内定|recruit|hiring|candidate|résumé|(?:job|employment) (?:application|offer)|your application|application (?:received|status|deadline)|thank you for applying|(?:resume|cv) (?:for|to|by)\b/i;
const promotion =
  /职位推荐|为你推荐|岗位推荐|求人情報|おすすめの求人|新着求人|求人特集|job alerts?|jobs? (?:for you|you may like|matching)|recommended jobs|(?:are|is) hiring\b|new jobs similar to|hiring trends|newsletter|interview tips|面试技巧|退订职位|unsubscribe from .{0,20}alerts/i;
const registration =
  /スカウト(?:メール|が届き)|(?:会員|マイページ|サービス)(?:の)?登録|ご登録(?:いただき|ありがとうございます|が完了)|年末年始(?:の)?休業|休業(?:に伴う|日のお知らせ)/;
const serviceNote =
  /自動返信|ご不明|ご質問|改めてご連絡|返信に.{0,4}時間|ご連絡(?:いたします|します|までに)|お待ちください|年末年始休業/;
const shortcut = /返信する場合はこちら|応募依頼フォームはこちら/;
const accountNotice =
  /验证码|动态密码|重置密码|認証コード|パスワード再設定|ログイン通知|ワンタイム|verification code|one.time (?:pass|code)|security code|password reset|sign.in alert/i;
const historical =
  /感谢.{0,16}参加|ご参加いただき|ご参加頂き|thank you for (?:attending|interviewing)|not (?:been )?scheduled/i;
const change =
  /取消|变更|改期|改为|调整为|调整至|延期|変更|中止|キャンセル|候補日|cancell?(?:ed|ation)|reschedul|postpon|choose (?:a|one)|time slots|(?:或|または| or )\s*\d{1,2}[:点時]/i;
const relative =
  /今天|明天|后天|下周|日内|小时内|明日|本日|来週|日以内|時間以内|today|tomorrow|next week|within \d+ (?:days|hours)/i;

function kindOf(line) {
  if (reply.test(line)) return "reply";
  if (result.test(line) || receipt.test(line)) return "result";
  if (assessment.test(line)) return "assessment";
  if (deadline.test(line)) return "deadline";
  if (interview.test(line)) return "interview";
  return "";
}

const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const month =
  "(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?";
const dates = new RegExp(
  "(?<![\\d./-])(?<!\\d:)(?:(?:(\\d{4})[./年-])?(\\d{1,2})[./月-](\\d{1,2})日?|" +
    "(?:\\b" +
    month +
    "\\s+(\\d{1,2})(?:st|nd|rd|th)?|(\\d{1,2})\\s+" +
    month +
    ")(?:,?\\s+(\\d{4}))?)(?!\\d|[./-]\\d)",
  "gi",
);
const clock =
  /(?<![\d+-])(?<!\d:)(?:(上午|早上|中午|下午|晚上|午前|午後)\s*)?(\d{1,2})(?::(\d{2})|[时時点](?:(\d{1,2})分?|半)?|(?=\s*[ap]\.?m\.?\b))\s*([ap]\.?m\.?)?/i;
const zones =
  /北京时间|中国标准时间|中国時間|北京時間|日本时间|日本時間|東京時間|\b[a-z]{2,15} standard time|(?<![a-z])(?:JST|[CEPM][SD]T|UTC|GMT)\b(?:\s*[+-]\d{1,2}(?::?\d{2})?)?|\+0[89]:?00|(?<=:\d{2})Z\b/gi;
const pad = (n) => String(n).padStart(2, "0");
const dayKey = (d) =>
  [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join("-");
function timeZone(text) {
  const offsets = (text.match(zones) || []).map((z) => {
    if (/北京|中国|china|[+]0?8(?::?00)?$/i.test(z)) return "+08:00";
    if (/日本|東京|jst|japan|[+]0?9(?::?00)?$/i.test(z)) return "+09:00";
    if (/^(?:UTC|GMT|Z)$/i.test(z)) return "Z";
    return "?";
  });
  return new Set(offsets).size > 1 ? "?" : offsets[0];
}

function when(match, line, received, zone) {
  const [token, y, m, d, mf, dl, df, ml, ey] = match;
  const month = m
    ? +m
    : months.indexOf((mf || ml).slice(0, 3).toLowerCase()) + 1;
  const day = +(d || dl || df);
  let year = +(y || ey || received.getFullYear());
  // A December invitation can be for January. A January reminder can quote December.
  if (!y && !ey) {
    if (month - received.getMonth() - 1 < -6) year++;
    if (month - received.getMonth() - 1 > 6) year--;
  }
  const key = [year, pad(month), pad(day)].join("-");
  const test = new Date(key + "T12:00:00Z");
  if (!Number.isFinite(+test) || test.toISOString().slice(0, 10) !== key)
    return "";
  const time = clock.exec(line.replace(token, " ").replace(zones, ""));
  if (!time) return key;
  const [, period, hour, minute, mins, ampm] = time;
  let h = +hour;
  const min = +(minute || mins || (time[0].includes("半") ? 30 : 0));
  if (h > 23 || min > 59 || (ampm && (!h || h > 12)) || zone === "?") return "";
  if ((/^p/i.test(ampm) || /下午|晚上|午後|中午/.test(period)) && h < 12)
    h += 12;
  if ((/^a/i.test(ampm) || /上午|午前/.test(period)) && h === 12) h = 0;
  const at = key + "T" + pad(h) + ":" + pad(min);
  if (!zone) return at;
  const local = new Date(at + zone);
  return (
    dayKey(local) + "T" + pad(local.getHours()) + ":" + pad(local.getMinutes())
  );
}

function clean(text) {
  return text
    .slice(0, 40000)
    .normalize("NFKC")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(
      /(?:no[- ]?reply|do not reply|请勿回复|无需回复|返信不要|送信専用)/gi,
      " ",
    )
    .split(
      /^(?:>|[ \t]*-{2,}\s*(?:Original Message|原始邮件)|On .{1,300}wrote:|(?:发件人|差出人|From):)/im,
      1,
    )[0]
    .replace(
      /\n[ \t]*(?=(?:(?:时间|時刻|時間|time)\s*:|(?:日本時間|北京时间|JST))\s*(?:午前|午後|上午|下午|晚上|中午)?\s*\d|\d{1,2}:\d{2})/gi,
      " ",
    );
}

// Split two explicit requests even when the sender omitted punctuation.
// Keep ranges or alternative interview slots together for manual review.
function clauses(line) {
  const matches = [...line.matchAll(dates)];
  if (matches.length !== 2) return [line];
  const start = matches[0].index + matches[0][0].length;
  const middle = line.slice(start, matches[1].index);
  const mark = middle.search(
    /(?:请(?:于|在)|面试(?:时间|安排)|面接日時|(?:please )?(?:reply|respond|rsvp)|(?:your )?interview (?:on|is|at))/i,
  );
  const cut = mark < 0 ? matches[1].index : start + mark;
  const left = line.slice(0, cut).trim(),
    right = line.slice(cut).trim();
  const first = kindOf(left),
    second = kindOf(right);
  return first && second && first !== second ? [left, right] : [line];
}

export function extractMailActions(
  { subject = "", body = "", receivedAt, source },
  now = new Date(),
) {
  const received = new Date(receivedAt || now);
  const heading = clean(subject).trim();
  const text = heading + "\n" + clean(body);
  if (
    accountNotice.test(subject) ||
    (!interview.test(subject) &&
      !assessment.test(subject) &&
      accountNotice.test(text.slice(0, 300)))
  )
    return [];
  // A portal link on a scout or registration notice isn't a request from a recruiter.
  if (
    (registration.test(text.slice(0, 240)) || shortcut.test(text)) &&
    !receipt.test(text) &&
    !/(?:面接|面談)(?:のご案内|日時|日程)|受検|受験|書類提出|ご提出|ご送付|選考結果/.test(
      text,
    )
  )
    return [];
  // Generic reminders to reply, upload files or meet deadlines are not job signals.
  if (
    promotion.test(subject || body.slice(0, 120)) ||
    !(context.test(text) || interview.test(text) || assessment.test(text))
  )
    return [];
  const lines = text
    .split(
      /[\n。;!?！]+|(?<!\b(?:jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec))\.\s+|,(?!\s*(?:\d{1,2}:|\d{4}(?![\d年./-])))/i,
    )
    .map((l) => l.trim())
    .filter(Boolean)
    .flatMap(clauses);
  const zone = timeZone(text);
  const review = change.test(text);
  const actions = new Map();
  let last = "";
  for (const line of lines) {
    if (
      /(?:未(?:列明|注明|提供|明确)|没有|暂无)(?:具体|明确的?)?(?:截止|面试时间)|no (?:specified )?deadline/i.test(
        line,
      ) ||
      shortcut.test(line) ||
      historical.test(line) ||
      /^(?:sent|date sent|发信时间|发送时间|送信日時)\s*:/i.test(line)
    )
      continue;
    const direct = kindOf(line);
    if (
      direct !== "result" &&
      serviceNote.test(line) &&
      !/ご提出|受検|受験|ご返信ください/.test(line)
    )
      continue;
    const matches = [...line.matchAll(dates)];
    const inherited = matches.length || relative.test(line);
    const kind =
      direct === "deadline" &&
      last === "assessment" &&
      /^(?:deadline|截止时间|受検期限)/i.test(line)
        ? "assessment"
        : direct || (inherited ? last : "");
    if (!kind) continue;
    last = kind;
    const conflict = matches.length > 1;
    const at =
      !matches.length || conflict || kind === "result"
        ? ""
        : when(
            matches[0],
            line,
            Number.isFinite(+received) ? received : now,
            timeZone(line) || zone,
          );
    const numeric =
      /^\d{1,2}[./-]\d{1,2}$/.test(matches[0]?.[0]) &&
      !/[\u3040-\u9fff]/.test(line);
    const uncertain =
      !at ||
      (source === "guopin" &&
        at.includes("T") &&
        (!zone || /时区(?:未注明|不明|待核对)/.test(line))) ||
      numeric ||
      review ||
      relative.test(line) ||
      (!direct && !/^(?:日時|日期|时间|date|time|\d)/i.test(line));
    const start = Math.max(0, (matches[0]?.index || 0) - 80);
    const evidence = line.slice(start, start + 200);
    const id = kind + "|" + at;
    // Multiple obligations can share a single completion deadline.
    if (at && /截止|完成期限|期限|締切|までに|deadline|complete by/i.test(line) && !reply.test(line) && !["result","receipt"].includes(kind)) {
      const extra = [];
      if (assessment.test(line)) extra.push("assessment");
      if (interview.test(line) && /AI|録画|录制|视频|完成|video|recorded/i.test(line)) extra.push("interview");
      if (/\bES\b|履歴書|エントリーシート|申请材料|简历提交|补交/i.test(line)) extra.push("deadline");
      if (extra.length && kind==="deadline" && !extra.includes("deadline") && /AI\s*(?:面试|面接|interview)|録画面接/i.test(line)) {
        for (const k of extra) actions.set(k+"|"+at,{kind:k,at,evidence,uncertain});
        continue;
      }
      for (const k of extra) if(!actions.has(k+"|"+at))actions.set(k+"|"+at,{kind:k,at,evidence,uncertain});
    }
    if (!actions.has(id) || !at)
      actions.set(id, { kind, at, evidence, uncertain });
    if (actions.size > 24) break;
  }
  const candidates = [...actions.values()].filter(
    (item) =>
      item.kind !== "interview" ||
      item.at ||
      !actions.has("result|") ||
      /邀请|ご案内|invitation/i.test(item.evidence),
  );
  const all = candidates.filter((item) => {
    // A generic invitation or acknowledgment in a subject isn't a second task.
    if (item.at || relative.test(item.evidence) || review) return true;
    if (
      item.kind === "result" &&
      receipt.test(item.evidence) &&
      candidates.some((a) => a.kind !== "result")
    )
      return false;
    if (
      item.kind === "interview" &&
      item.evidence === heading &&
      candidates.some((a) => a.kind === "reply")
    )
      return false;
    return true;
  });
  const unique = all.filter(
    (a) =>
      !all.some(
        (b) =>
          a.kind === b.kind &&
          b.at.length > a.at.length &&
          b.at.startsWith(a.at),
      ),
  );
  for (const item of unique) {
    if (unique.some((other) => other !== item && item.kind === other.kind))
      item.uncertain = true;
  }
  if (!unique.length && context.test(subject) && !promotion.test(body)) {
    return [
      {
        kind: "followup",
        at: "",
        evidence: subject.slice(0, 200),
        uncertain: true,
      },
    ];
  }
  return unique;
}
