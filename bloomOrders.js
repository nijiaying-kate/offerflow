// Pure projection adapted from Life in Bloom's smartRecords and orderList.
// Keep mixed notes and non-career actions on the server.
const task = "待办",
  ow = (zh) => zh,
  tr = (s) => s,
  displayText = (x) => x.text;
const pad = (n) => String(n).padStart(2, "0"),
  date = (d) => new Date(d + "T12:00:00");
const key = (d) =>
  [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join("-");
function add(d, n) {
  const t = date(d);
  t.setDate(t.getDate() + n);
  return key(t);
}
const week = (d) => add(d, -((date(d).getDay() + 6) % 7));
const urlRE = /https?:\/\/[^\s<>"「」【】，。、；！？]+/gi;
function webLinks(text) {
  return [
    ...new Set(
      (text.match(urlRE) || [])
        .map((s) => s.replace(/[.,;:!?)）\]]+$/, ""))
        .filter((s) => {
          try {
            const u = new URL(s);
            return !!u.hostname && !u.username && !u.password;
          } catch {
            return false;
          }
        }),
    ),
  ];
}
const itemLinks = (x) => webLinks(x.text + "\n" + x.progress);
const compactText = (s) =>
  s.replace(urlRE, (m) =>
    webLinks(m)[0] ? "↗ " + new URL(webLinks(m)[0]).hostname : m,
  );
function infer(x) {
  const base = x.d,
    y = +base.slice(0, 4),
    hints = {},
    uncertain = new Set();
  const raw = x.text.replace(urlRE, " ").normalize("NFKC");
  const suggest = (k, v) => {
    if (!v || (k === "d" ? x.d === v || x.flowSync : x[k]) || uncertain.has(k))
      return;
    if (hints[k] && hints[k] !== v) {
      delete hints[k];
      uncertain.add(k);
    } else hints[k] = v;
  };
  const rules = [
    /房租|缴费|购物|市役所|买菜|rent\b|買い物|家賃/i,
    /论文|論文|研究|学习|勉強|thesis|paper\b|study\b/i,
    /项目|会议|工作|会議|project|meeting/i,
    /求职|应募|応募|面接|面试|简历|投递|说明会|説明会|採用|招聘|履歴書|web\s*test|\b(?:ES|CFN|interview|resume|career[s]?|recruit)\b/i,
    /灵感|アイデア|\bidea\b/i,
    /小红书|小紅書|开发|開発|编程|趣味|兴趣|coding|development|xiaohongshu/i,
  ];
  const groups = rules
    .map((re, i) =>
      re.test(
        raw +
          " " +
          itemLinks(x)
            .map((u) => new URL(u).hostname)
            .join(" "),
      )
        ? i + 1
        : 0,
    )
    .filter(Boolean);
  if (groups.length === 1) suggest("group", groups[0]);
  if (x.type === task && !x.flowSync && !x.cycle) {
    if (/本周|这周|今週|this week/i.test(raw)) suggest("bucket", 1);
    if (/稍后|以后再|あとで|later\b/i.test(raw)) suggest("bucket", 2);
    const repeat = [
      /每天|每日|毎日|\bdaily\b|every day/i,
      /工作日|平日|weekdays/i,
      /每周|毎週|weekly|every week/i,
      /每月|毎月|monthly|every month/i,
    ];
    repeat.forEach((r, i) => {
      if (r.test(raw)) suggest("cycle", i + 1);
    });
  }
  const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
  const tokens =
    /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?|(?<!\d)(?:(\d{4})[年./-])?(\d{1,2})[月./-](\d{1,2})(?!\d)日?|今天|今日|明天|明日|后天|明後日|today|tomorrow|(?:下周|下星期|来週の?)[一二三四五六日天月火水木金土]|next\s+(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*/gi;
  const dueWord =
    /截止|截至|最晚|之前|以前|期限|締切|締め切り|まで|deadline|\bdue\b|\bby\b/i;
  const mailWord = /邮件|邮件中|邮件里|メール|\be-?mail\b/i;
  for (const part of raw.split(/[\n，。；;]|,(?!\s*\d{4})/)) {
    const dates = [...part.matchAll(tokens)];
    for (const [i, m] of dates.entries()) {
      const before = part.slice(
        i ? dates[i - 1].index + dates[i - 1][0].length : 0,
        m.index,
      );
      const after = part.slice(m.index + m[0].length, dates[i + 1]?.index);
      const role = /^(?:\s|的|标记的)*(邮件|メール|e-?mail)/i.test(after)
        ? "mail"
        : /^(?:\s|日)*(截止|截至|之前|まで|締切|期限|deadline|due)/i.test(after)
          ? "due"
          : dueWord.test(before.slice(-15))
            ? "due"
            : mailWord.test(before.slice(-15))
              ? "mail"
              : dates.length === 1 && dueWord.test(part)
                ? "due"
                : dates.length === 1 && mailWord.test(part)
                  ? "mail"
                  : "d";
      let dayKey;
      if (m[1] || m[5]) {
        const year = m[3] || m[4],
          month = m[1] ? months.indexOf(m[1].toLowerCase()) + 1 : +m[5];
        const suffix = "-" + pad(month) + "-" + pad(+(m[2] || m[6]));
        let yr = +year || y;
        if (!year && role === "mail" && yr + suffix > base) yr--;
        if (
          !year &&
          role !== "mail" &&
          yr + suffix < base &&
          +base.slice(5, 7) - month >= 6
        )
          yr++;
        dayKey = yr + suffix;
        if (!Number.isFinite(+date(dayKey)) || key(date(dayKey)) !== dayKey)
          continue;
      } else if (/^(下|来|next)/i.test(m[0])) {
        const wd = m[0].slice(-1);
        const n = /^next/i.test(m[0])
          ? "mon tue wed thu fri sat sun"
              .split(" ")
              .indexOf(m[0].trim().split(/\s+/)[1].slice(0, 3).toLowerCase())
          : ["一月", "二火", "三水", "四木", "五金", "六土", "日天"].findIndex(
              (s) => s.includes(wd),
            );
        dayKey = add(week(base), 7 + n);
      } else
        dayKey = add(
          base,
          /后天|明後日/.test(m[0])
            ? 2
            : /明天|明日|tomorrow/i.test(m[0])
              ? 1
              : 0,
        );
      if (
        role === "d" &&
        (dates.length > 1 ||
          /(?:每天|每周|每月|毎日|毎週|毎月|every |weekly|daily|monthly)/i.test(
            part,
          ))
      )
        continue;
      if (
        role !== "d" ||
        (x.type === task &&
          !x.done &&
          !/延期|延迟|変更|推迟|postpon/i.test(part))
      )
        suggest(role, dayKey);
    }
    if (
      x.type === task &&
      !x.done &&
      !x.flowSync &&
      !dueWord.test(part) &&
      !mailWord.test(part)
    ) {
      for (const t of part.matchAll(
        /(下午|晚上|上午|午前|午後)?\s*(?<!\d)(\d{1,2}|[一二三四五六七八九十])(?::(\d\d)|[点時](半|\d{1,2})?分?|\s*(am|pm)\b)\s*(am|pm)?/gi,
      )) {
        let h = Number(t[2]) || "零一二三四五六七八九十".indexOf(t[2]);
        if (t[2] === "00" || t[2] === "0") h = 0;
        const min = t[4] === "半" ? 30 : +(t[3] || t[4] || 0);
        if (/下午|晚上|午後|pm/i.test(t[0]) && h < 12) h += 12;
        if (/上午|午前|am/i.test(t[0]) && h === 12) h = 0;
        if (h >= 0 && h < 24 && min < 60)
          suggest("time", pad(h) + ":" + pad(min));
      }
    }
  }
  if (hints.bucket && (hints.d || hints.cycle)) delete hints.bucket;
  if (x.bucket) {
    delete hints.d;
    delete hints.cycle;
  }
  if (
    !hints.mail &&
    !hints.due &&
    !hints.d &&
    !hints.cycle &&
    !x.due &&
    !x.mail &&
    itemLinks(x).length &&
    raw.trim().length < 15 &&
    x.type === task &&
    !x.flowSync &&
    !x.cycle
  )
    suggest("bucket", 2);
  if (x.done || x.type !== task || x.flowSync) {
    delete hints.bucket;
    delete hints.cycle;
  }
  if (x.progress && !x.mail && !hints.mail) {
    const dates = x.progress
      .split("\n")
      .filter((s) => mailWord.test(s))
      .map((text) => infer({ ...x, text, progress: "" }).mail)
      .filter(Boolean);
    if (new Set(dates).size === 1) suggest("mail", dates[0]);
  }
  return hints;
}
function smartSource(x) {
  const mask = (s) =>
    String(s || "")
      .replace(/https?:\/\/[^\s]+/gi, (u) => {
        try {
          return new URL(u).hostname;
        } catch {
          return "";
        }
      })
      .replace(/\b(?:sk-|ghp_|github_pat_)[\w-]{12,}/g, "…");
  return {
    text: mask(x.text),
    progress: mask(x.progress),
    planned: x.d,
    time: x.time,
    deadline: x.due,
    mail: x.mail,
    kind: x.type === task ? "task" : "note",
    important: !!x.important,
    completed: x.done,
  };
}
const orderLabels = () => [
  ow("全部", "All", "すべて"),
  ow("学业", "Studies", "学業"),
  ow("求职", "Job search", "就活"),
  ow("兴趣", "Interests", "趣味"),
  ow("其他", "Other", "その他"),
  ow("待核实", "Verify", "要確認"),
];
function orderGroup(x, a, split) {
  if (split && a.manualGroup) return a.manualGroup;
  if (x.group && !(split && a.manualGroup === 0))
    return { 2: 1, 4: 2, 5: 3, 6: 3 }[x.group] || 4;
  if (x.flowSync || x.offerFlow) return 2;
  const match = (s) => {
    if (
      /面试|面談|面接|面谈|求职|就活|简历|履历|申请职位|应聘|内推|实习|投递|应募|选考|選考|応募|採用|募集|招聘|履歴|内定|説明会|说明会|转职|転職|job\b|interview|resume|résumé|recruit|career|hiring|internship|\b(cfn|es|offer)\b/i.test(
        s,
      )
    )
      return 2;
    if (
      /小红书|小紅書|开发|開発|编程|兴趣|趣味|做游戏|摄影|写真撮影|创作|写代码|プログラミング|github|coding|programming|develop(ment)?|xiaohongshu|hobb(y|ies)|photography/i.test(
        s,
      )
    )
      return 3;
    if (
      /学业|学術|学位|科研|论文|論文|投稿|查重|审稿|査読|答辩|答弁|毕业|卒業|学术|研究|课程|授業|学习|学習|勉強|教务|导师|博士|教授|thesis|dissertation|research|study|academ|paper\b|defen[cs]e|graduate/i.test(
        s,
      )
    )
      return 1;
  };
  return (
    match([a.title, split ? "" : x.text].join(" ")) ||
    match(a.category || "") ||
    match(a.evidence || "") ||
    4
  );
}
const finishedAction = (a) =>
  /^(?:(?:已)?(?:完成|提交完毕|办结|结束)|完了(?:済み)?|対応済み|終了|done|completed|finished|closed)(?:$|[\s（(·。，,])/i.test(
    (a.status || "").trim(),
  ) || /^\s*[-*]?\s*\[x\]/i.test(a.evidence || "");

export function careerRows(db) {
  const smartCache = db.smartOverview.entries;
  const lang = ["zh", "en", "ja"].indexOf(db.language);
  function smartRecords() {
    const byStamp = new Map(smartCache.map((c) => [c.stamp, c]));
    return db.items
      .filter((x) => !x.demo && !x.done)
      .map((x) => {
        const source = smartSource(x),
          stamp = JSON.stringify([x.id, lang, source]);
        return { x, source, stamp, hit: byStamp.get(stamp) };
      });
  }
  function orderList(records) {
    const orderHits = new Map(records.map((r) => [r.x, r.hit]));
    const list = [];
    for (const x of db.items) {
      if (x.done) continue;
      const hit = orderHits.get(x);
      const actions = hit?.actions?.length ? hit.actions : [{}];
      const split = actions.length > 1;
      const hints = split ? {} : infer(x);
      for (const a of actions) {
        if (a.deletedOn || a.checked || finishedAction(a)) continue;
        const title =
          (!split && x.alias) || a.title || compactText(displayText(x));
        const group = orderGroup(x, a, split);
        const iso = (v) =>
          /^\d{4}-\d\d-\d\d$/.test(v) &&
          Number.isFinite(+date(v)) &&
          key(date(v)) === v
            ? v
            : "";
        const due = (!split && x.due) || iso(a.deadline) || hints.due || "";
        const timing = a.when || "";
        const noteDate =
          !/截止|締切|期限|deadline|due\b|邮件|メール|email/i.test(timing) &&
          iso(timing.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0]);
        const planned = x.type === task && !x.bucket ? x.d : noteDate || "";
        const mail = (!split && (x.mail || hints.mail)) || "";
        const verify = !!(
          a.uncertain ||
          (!x.due && hints.due && !a.deadline) ||
          (!x.mail && hints.mail)
        );
        const status = verify
          ? orderLabels()[5]
          : a.status ||
            (x.type === task ? ow("待处理", "Open", "未対応") : tr("随手记"));
        list.push({
          x,
          a,
          pending: !hit && !x.demo,
          split,
          title,
          group,
          due,
          planned,
          mail,
          status,
          verify,
          pinned: a.pinned ?? !!x.important,
        });
      }
    }
    return list;
  }
  return orderList(smartRecords())
    .filter((r) => r.group === 2 && !r.x.demo)
    .map(
      ({
        x,
        a,
        title,
        planned,
        due,
        mail,
        status,
        verify,
        pinned,
        split,
        pending,
      }) => ({
        title,
        planned,
        plan:
          ["", "本周", "稍后", "未安排"][x.bucket] ||
          [planned, x.time].filter(Boolean).join(" "),
        due,
        mail,
        status,
        verify,
        pinned,
        pending,
        when: a.when,
        next: a.next,
        evidence: a.evidence,
        links:
          split && x.type !== task ? webLinks(a.evidence || "") : itemLinks(x),
      }),
    )
    .sort(
      (a, b) =>
        Number(b.pinned) - Number(a.pinned) ||
        Number(!a.due) - Number(!b.due) ||
        a.due.localeCompare(b.due),
    );
}
