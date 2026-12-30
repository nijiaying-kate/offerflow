// Optional local aliases for interview preparation. Never bundle them in releases.
const aliases = import.meta.env.DEV
  ? Object.values(import.meta.glob("../private/interview-topics.json", {
      eager: true, import: "default",
    }))[0]
  : null;
const localTopics = Array.isArray(aliases)
  ? aliases.filter((entry) => typeof entry === "string" && entry.trim())
  : [];

// Search terms are bilingual hints, not a fixed list of questions or answers.
const topics = [
  "自我介绍 自我介紹 自己紹介",
  "本科 大学 学部",
  "修士 硕士 碩士",
  "为什么读博 读博 博士 博士課程",
  "转专业 転向 専攻 工学から",
  "留学 为什么来日本 来日本 为什么选择日本 来日 日本を選 なぜ日本の",
  "工作经历 工作履历 工作内容 职业经历 工作经验 职历 職務経験 職歴",
  "工作成果 业绩 仕事での成果",
  "公司 企业 企業 会社",
  "银行 銀行",
  "日本工作 为什么在日本工作 日本で働",
  ...localTopics,
  "实习 实训 実習 インターン internship",
  "研究介绍 研究紹介 研究について",
  "获奖 论文 受賞 論文",
  "技能 技術 得意な技術",
  "自我推销 个人优势 自我PR 自己PR",
  "优点 长处 优势 強み 長所 特に得意",
  "优缺点 缺点 短处 弱点 短所",
  "学生时代 ガクチカ 学生時代",
  "团队 合作 协作 チーム 協力",
  "失败 挫折 失敗",
  "困难 困难经历 難しかった 苦労",
  "评价 他人评价 周囲の人",
  "求职动机 志望动机 应聘理由 志望 応募",
  "职业规划 职业发展 キャリアプラン",
  "日语 日文 日本語",
  "英语 英文 英語",
  "语言能力 语言 語学力",
  "求职进度 求职状况 就職活動の状況 選考",
  "期望年薪 期望薪资 期望薪水 工资 薪资 薪酬 薪水 年薪 年収 給与 待遇",
  "工作地点 工作地 地点 勤務地",
  "福利 福利厚生",
  "入职 到岗 入职时间 到岗时间 入社 いつから 入行",
  "反问 逆質問 質問はありますか",
  "人工智能 AI",
  "机器学习 機械学習",
  "模型 モデル",
  "研究难点 研究で一番難しかった",
  "研究创新 创新点 工夫",
  "个人贡献 ご自身で担当 ご自身の役割",
  "跳槽 离职 退職 転職 進学",
  "一分钟 1分",
  "三分钟 3分",
  "风险 リスク",
  "金融科技 フィンテック fintech",
  "燃油 需求预测 需要予測 燃料需要",
  "生成式 生成式AI 生成AI",
  "贷款 信贷 融資",
  "支付 決済",
  "毛利润 毛利 売上総利益",
  "原油 油价 原油価格",
  "准确度 预测效果 改善 効果",
  "验证 可靠性 信頼性 検証",
  "漏判 漏报 見落とし 見つけられなかった",
  "召回率 再現率 recall",
  "准确率 正解率 accuracy",
  "误判 誤判定 高リスクと判定",
  "局限 限界",
  "落地 導入",
].map((group) => group.toLowerCase().split(" "));

const clean = (s) => s.normalize("NFKC").toLowerCase().trim();
const question = /^([A-Z]{1,3}\d{1,3})[\s.．:：、)）-]+(.+)$/i;
const speech = /^(.*?)(\d+)\s*分(?:間|版|で|の)/;
export function indexScript(doc, outline = []) {
  const lines = doc.resume_draft
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const source = new Map();
  let page = 1;
  for (const p of outline) {
    if (p.pageBreak) page++;
    const match = p.text.match(question);
    if (match) source.set(match[1], page);
    else if (p.style === "Heading1") source.set(p.text, page);
  }
  const entries = [];
  let entry,
    section = "";
  for (const [i, line] of lines.entries()) {
    const p = lines.length === outline.length ? outline[i] : null;
    const numbered = line.match(question);
    const short = line.normalize("NFKC").match(speech);
    const heading = p
      ? p.style === "Heading1"
      : line.length < 42 &&
        !/[。？?!！]$/.test(line) &&
        (short || question.test(lines[i + 1] || ""));
    if (heading) {
      section = line;
      entry = null;
    }
    if (numbered || (heading && short)) {
      const code = numbered ? numbered[1].toUpperCase() : short[2] + "分";
      entry = {
        key: doc.id + "/" + i,
        code,
        title: numbered ? numbered[2] : line,
        speech: !numbered,
        section,
        doc,
        page: source.get(numbered ? numbered[1] : line),
        answer: [],
      };
      entries.push(entry);
    } else if (entry) {
      const type =
        p?.style === "確認メモ"
          ? "note"
          : p?.style === "追加質問"
            ? "prompt"
            : "body";
      entry.answer.push({ type, text: line });
    }
  }
  return entries;
}

export function searchScript(entries, input, scope = "") {
  const words = clean(input)
    .replace(/^([a-z])\s*0?(\d)$/, (_, letter, n) => letter + "0" + n)
    .replace(/(\d+)\s*分钟/g, "$1分")
    .split(/\s+/)
    .filter(Boolean);
  const terms = words.map(
    (word) => topics.find((list) => list.includes(word)) || [word],
  );
  const matches = [];
  for (const item of entries) {
    if (scope && (scope === "speech" ? !item.speech : item.doc.id !== scope))
      continue;
    if (terms.length === 0) {
      matches.push({ item, score: 0 });
      continue;
    }
    const title = clean(item.code + " " + item.title);
    const body = clean(item.answer.map((a) => a.text).join(" "));
    const context = clean(item.section + " " + item.doc.name);
    let score = 0;
    const hit = terms.every((synonyms, i) => {
      const inText = (text) => synonyms.some((s) => text.includes(s));
      const value =
        words[i] === clean(item.code)
          ? 16
          : title.includes(words[i])
            ? 8
            : inText(title)
              ? 5
              : inText(body)
                ? 2
                : inText(context)
                  ? 1
                  : 0;
      score += value;
      return value > 0;
    });
    if (hit) matches.push({ item, score });
  }
  return matches.sort((a, b) => b.score - a.score).map(({ item }) => item);
}

// PDF baselines use the page origin. Leave room above each heading for furigana.
export function questionRange(items, viewport, code) {
  const headings = items
    .filter((item) => /^[A-Z]{1,3}\d{1,3}$/i.test(item.str?.trim()))
    .map((item) => ({
      code: item.str.trim().toUpperCase(),
      y: viewport.convertToViewportPoint(
        item.transform[4],
        item.transform[5],
      )[1],
      padding: 2 * item.height,
    }))
    .sort((a, b) => a.y - b.y);
  const i = headings.findIndex((h) => h.code === code);
  if (i < 0) return [0, viewport.height];
  const current = headings[i],
    next = headings[i + 1];
  const top = Math.max(0, current.y - current.padding);
  const bottom = next
    ? Math.min(viewport.height, next.y - next.padding)
    : viewport.height;
  return bottom > top ? [top, bottom] : [0, viewport.height];
}
