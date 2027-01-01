import { deadlines } from "./planRules";
import { postingOf } from "./jobPacket";
import { sameJobRoot } from "./jobGroups";
import { jobFacts, localTime, pastCutoff } from "./lifecycle";
import { timing, collisions } from "./schedule";
import { preferenceMatch } from "./knowledge";
import { languages } from "./writing";
import { sameData, upsert } from "./model";

export const prompts = {
  today: "安排今天的求职计划",
  compare: "筛选并对比岗位",
  resume: "定制简历",
  practice: "准备面试",
  research: "调研公司",
  apply: "准备投递",
  review: "求职复盘",
  memory: "调整求职偏好",
};
export function intentOf(text, jobs = []) {
  const has = (pattern) => pattern.test(text);
  const intent = has(/自动投递|帮我投递|发邮件|发送邮件|删除|撤回|提交申请/)
    ? "unknown"
    : has(/复盘|周报|统计|回顾/)
      ? "review"
      : has(/偏好|记忆/)
        ? "memory"
        : has(/面试|技术面|初面|终面|面接|interview/i)
          ? "practice"
          : has(/简历|履歴|résumé|resume|cv\b/i)
            ? "resume"
            : has(/调研|调查|企业研究/)
              ? "research"
              : has(/动机|求职信|准备投递|准备申请|自己PR|ES回答/i)
                ? "apply"
                : has(/比较|对比|筛|值得投|推荐|找工作|岗位|职位|对照/)
                  ? "compare"
                  : has(/今日|今天|计划|安排|待办|简报|明天|日程/)
                    ? "today"
                    : "unknown";
  const company = jobs.find(
    (j) =>
      j.company?.length >= 2 &&
      text.toLowerCase().includes(j.company.toLowerCase()),
  )?.company;
  const english = text
    .match(/[a-z][a-z0-9+#.-]*(?: +[a-z][a-z0-9+#.-]*)*/gi)
    ?.filter((t) => !/^(cv|interview|resume|pr|es)$/i.test(t))
    .sort((a, b) => b.length - a.length)[0];
  const keyword = text.match(
    /数据分析|数据科学|算法|研究员|机器学习|产品经理|销售|开发|上海|成都|杭州|东京/,
  )?.[0];
  const market = has(/日本|东京|大阪|東京/)
    ? "JP"
    : has(/国内|中国|上海|成都|杭州/)
      ? "CN"
      : "";
  const language = has(/日语|日文|日本語/)
    ? "日本語"
    : has(/英文|英语/)
      ? "English"
      : has(/中文|汉语/)
        ? "中文"
        : "";
  const focus =
    intent === "practice"
      ? [language, text.match(/技术面|初面|业务面|终面|行为面|压力面/)?.[0]]
          .filter(Boolean)
          .join(" ")
      : "";
  return {
    intent,
    query: company || english || keyword || "",
    market,
    language,
    focus,
  };
}
export function safeIntent(r) {
  return {
    intent: Object.hasOwn(prompts, r.intent) ? r.intent : "unknown",
    query: (r.query || "").slice(0, 100),
    market: ["JP", "CN"].includes(r.market) ? r.market : "",
    language: languages.includes(r.language) ? r.language : "",
    focus: (r.focus || "").slice(0, 160),
  };
}
export function matchingRows(rows, plan, pairs) {
  const root = sameJobRoot(pairs),
    seen = new Set(),
    q = plan.query.trim().toLowerCase();
  return rows.filter((row) => {
    const j = row.job;
    if (plan.market && row.region !== plan.market) return false;
    if (
      q &&
      ![j.company, j.role, j.location, j.role_category, row.source]
        .join(" ")
        .toLowerCase()
        .includes(q) &&
      !preferenceMatch({ enabled: true, roles: q }, row).points
    )
      return false;
    const key = root(j.id);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
export function constraints(row) {
  const text = postingOf(row.job);
  return [
    ...new Set(
      text
        .split(/[\n。；]/)
        .filter((s) =>
          /必须|至少|以上|限[报招]|[0-9一二三四五六七八九十]+年|应届|必須|国籍|签证|JLPT|TOEIC|visa|required|must |years of/i.test(
            s,
          ),
        )
        .map((x) => x.trim().slice(0, 120)),
    ),
  ].slice(0, 3);
}
export const blocked = (row) => ["暂缓", "不考虑"].includes(row.bucket);
export function dailyDigest(rows, ranked, clock, limits = deadlines(rows, clock, ranked)) {
  const now = Date.parse(clock),
    within = (at) =>
      at && Date.parse(at) >= now && Date.parse(at) <= now + 48 * 3600000;
  const active = ranked.filter((r) => !blocked(r));
  const due = limits.filter(g=>g.band===0).map(g=>g.rows[0]);
  const replies = new Set(
    rows.filter((r) => r.kind === "reply" && r.mail).map((r) => r.mail.id),
  ).size;
  const interviews = rows.filter(
    (r) =>
      r.kind === "interview" && !r.limit &&
      !r.uncertain &&
      r.at &&
      timing(r, clock) !== "late" &&
      (within(r.at) || timing(r, clock) === "ongoing"),
  );
  const recent = active.filter(
    (r) =>
      r.job.created_at &&
      localTime(r.job.created_at).slice(0, 10) === clock.slice(0, 10),
  );
  const conflicts = collisions(rows, clock).filter((pair) =>
    pair.some((r) => within(r.at) || timing(r, clock) === "ongoing"),
  );
  return { due, replies, interviews, recent, conflicts };
}
export function saveBatchFit(
  s,
  original,
  patch,
  key,
  observed,
  clock = localTime(Date.now()),
) {
  const current = s.jobs.find((x) => x.id === original.id);
  if (!current || !sameData(current, original))
    throw Error("岗位已更新，请重新筛选。");
  const info = jobFacts(current, observed);
  if (!info.pending || pastCutoff(info.end, clock))
    throw Error("该岗位已不可申请，请核实。");
  const journey = current.journey || {
    jd: postingOf(current),
    due: "",
    research: "",
    log: [],
  };
  if (!journey.jd.trim()) throw Error("请补充岗位原文");
  return upsert(s, "jobs", {
    ...current,
    journey: {
      ...journey,
      ai: {
        ...journey.ai,
        ...patch,
        inputs: { ...journey.ai?.inputs, fit: key },
      },
      log: [
        ...journey.log,
        { at: new Date().toISOString(), note: "人岗匹配 Agent · 批量评估" },
      ],
    },
  });
}
