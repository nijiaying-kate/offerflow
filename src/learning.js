import { sameJobRoot } from "./jobGroups";
import { outcomes, grouped } from "./outcomes";
import { sampleRows } from "./strategy";
import { today } from "./model";
import { redact } from "./knowledge";

export function learning(state, day = today()) {
  const root = sameJobRoot(state.sameJobPairs);
  const signals = new Map(),
    memory = state.memory || {};
  function add(field, text, reason, id) {
    const value = text?.trim().slice(0, 180);
    if (!value || value === "未分类") return;
    const key = field + "|" + value;
    if (
      memory.ignored?.includes(key) ||
      memory[field]?.includes(value) ||
      memory.lessons?.some((x) => x.text === value)
    )
      return;
    if (!signals.has(key))
      signals.set(key, { key, field, value, reason, ids: new Set() });
    signals.get(key).ids.add(id);
  }
  for (const j of state.jobs) {
    const role = j.role_category || j.role;
    if (j.status === "abandoned") add("avoid", role, "主动放弃", root(j.id));
    else if (j.local_favorite || j.direct_favorite)
      add("roles", role, "主动收藏", root(j.id));
  }
  for (const note of state.interviewNotes || []) {
    for (const text of new Set((note.improve || "").split(/[\n。；]/)))
      if (text.trim().length >= 4)
        add("lesson", redact(text), "复盘中反复提到", note.id);
  }
  for (const r of state.resumes) {
    if (
      r.captured_at ||
      r.is_template ||
      !r.job_id ||
      r.updated_at === r.created_at
    )
      continue;
    for (const line of r.resume_draft.split("\n").slice(0, 60)) {
      const verb = line
        .replace(/^[\s•*-]+/, "")
        .match(
          /^(主导|推动|设计并实现|构建|独立完成|设计|实现|牵头|開発|推進|Led|Built|Designed|Delivered|Developed)/iu,
        )?.[1];
      if (verb)
        add(
          "voice",
          "优先使用「" + verb + "」一类主动表达，限事实支持的场景",
          "不同岗位的简历常用",
          root(r.job_id),
        );
    }
  }
  const sample = sampleRows(outcomes(state), state.sameJobPairs, true, 30, day);
  const groups = ["direction", "source", "version"].flatMap((field) =>
    grouped(sample, field)
      .filter(
        (g) =>
          g.total >= 5 &&
          g.key &&
          !["未分类", "多个版本", "多方向", "跨平台"].includes(g.key),
      )
      .map((g) => ({ ...g, field })),
  );
  const suggestions = [...signals.values()]
    .filter((s) => s.ids.size >= 3)
    .map((s) => ({ ...s, reason: s.reason + " · " + s.ids.size + " 次" }));
  for (const g of groups) {
    const key = "roles|" + g.key;
    if (
      g.field === "direction" &&
      g.interviews >= 3 &&
      !memory.roles?.includes(g.key) &&
      !memory.ignored?.includes(key) &&
      !suggestions.some((x) => x.key === key)
    )
      suggestions.push({
        key,
        field: "roles",
        value: g.key,
        reason: g.total + " 次投递获得 " + g.interviews + " 次面试",
      });
  }
  return { suggestions, groups };
}
export function respondToSuggestion(current, s, accept) {
  if (!accept)
    return {
      ...current,
      ignored: [...new Set([s.key, ...(current.ignored || [])])].slice(0, 300),
    };
  if (s.field === "lesson") {
    if (current.lessons.some((l) => l.text === s.value)) return current;
    return {
      ...current,
      lessons: [
        {
          id: crypto.randomUUID(),
          active: true,
          share: false,
          text: s.value,
          updated: new Date().toISOString(),
        },
        ...current.lessons,
      ],
    };
  }
  if (!["roles", "voice", "avoid"].includes(s.field))
    throw Error("请重新选择建议");
  if (current[s.field]?.includes(s.value)) return current;
  const value = [current[s.field], s.value].filter(Boolean).join("、");
  if (value.length > 300) throw Error("偏好超过 300 字，请先精简。");
  return { ...current, [s.field]: value };
}
