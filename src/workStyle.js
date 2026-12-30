import { saveLibrary } from "./personalLibrary.js";

export const situations = [
  {
    id: "ambiguity",
    question: "需求还不明确时，你会先做什么？",
    opening: "遇到不明确的需求，我习惯先",
    options: [
      [
        "clarify",
        "和对方确认目标和验收标准",
        "澄清目标",
        "如果对方暂时说不清需求，你会怎么推动第一步？",
      ],
      [
        "prototype",
        "做一个小样，尽快拿到反馈",
        "主动试验",
        "怎么控制试错成本，避免大家过早认定第一版方案？",
      ],
      [
        "research",
        "查找相似案例，验证关键假设",
        "分析判断",
        "信息仍不完整时，怎样决定何时停止调研？",
      ],
    ],
  },
  {
    id: "disagreement",
    question: "团队有分歧时，你会先做什么？",
    opening: "团队出现分歧时，我倾向于先",
    options: [
      [
        "listen",
        "听清各方顾虑，找出共同目标",
        "倾听协调",
        "如果无法达成共识，怎样及时作出决定？",
      ],
      [
        "compare",
        "用相同的指标比较不同方案",
        "理性决策",
        "有些顾虑难以量化，你怎样把它们纳入决策？",
      ],
      [
        "recommend",
        "提出自己的建议，邀请大家反驳",
        "主动表达",
        "怎么让不习惯当场表达的人也能参与？",
      ],
    ],
  },
  {
    id: "pressure",
    question: "交付时间突然提前，你会先做什么？",
    opening: "交付时间突然提前时，我通常先",
    options: [
      [
        "prioritize",
        "区分必须交付和可以推迟的部分",
        "取舍能力",
        "怎样确认推迟的部分不会影响后续工作？",
      ],
      [
        "coordinate",
        "和协作方重新安排分工",
        "协调资源",
        "如果暂时没有人能帮忙，你会怎么调整计划？",
      ],
      [
        "risk",
        "找出最可能拖慢进度的环节",
        "风险意识",
        "你会给风险排查留多久，怎样保证按时开始执行？",
      ],
    ],
  },
];

const fields = ["choice", "example", "adjustment"];
const key = (scene, field) => "privateWorkStyle:" + scene.id + ":" + field;

export function readWorkStyle(library, scene) {
  return Object.fromEntries(
    fields.map((field) => [
      field,
      library.find((row) => row.lang === "zh" && row.key === key(scene, field))
        ?.value || "",
    ]),
  );
}

export function saveWorkStyle(state, scene, draft, base) {
  const changes = fields.map((field) => ({
    key: key(scene, field),
    lang: "zh",
    source: "性格分析 · 本人自评",
    value: draft[field]?.trim() || "",
    verified: false,
  }));
  return saveLibrary(state, changes, base);
}

export function interviewText(scene, { choice, example, adjustment }) {
  const option = scene.options.find(([id]) => id === choice);
  if (!option || !example.trim()) return "";
  return [scene.opening + option[1] + "。", example.trim(), adjustment.trim()]
    .filter(Boolean)
    .join("\n");
}
