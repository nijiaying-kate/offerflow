// Shared by the local planner and the Codex bridge. The task determines its owner and data scope.
const post = "company role jd";
const match = post + " brief profile";
const positioning = match + " evidence gaps report sources angle";
const practice = post + " resume report sources lessons";
function task(input, output, optional = "") {
  const required = output.split(" ");
  return {
    fields: input.split(" "),
    required,
    output: optional ? [...required, ...optional.split(" ")] : required,
  };
}
export const agents = {
  discovery: {
    name: "岗位发现",
    instruction: "整理多平台岗位，只从招聘原文提取要求和限制，保留不确定项。",
    tasks: {
      intent: task("text", "intent", "query market language focus"),
      identify: task("text", "company role jd", "deadline"),
      brief: task(post, "brief"),
    },
  },
  research: {
    name: "企业研究",
    instruction:
      "只调查公开企业资料，不搜索候选人。每个关键判断都应能追溯到链接。",
    web: true,
    tasks: { research: task("company role", "report sources", "companyBrief") },
  },
  match: {
    name: "人岗匹配",
    instruction:
      "用岗位原文校验岗位摘要，区分硬性条件、偏好和未知项。只用 profile 中的经历作为个人事实。证据不足时建议核实。",
    tasks: {
      fit: task(
        match,
        "decision evidence",
        "gaps recommendation strength risk nextStep",
      ),
      strategy: task(positioning, "strategy"),
      audit: task(
        match + " resume evidence sources report language",
        "verdict feedback",
      ),
    },
  },
  resume: {
    name: "简历定制",
    instruction:
      "按匹配证据和定位起草。整份简历只采纳 profile 能支持的事实，局部改写仅用 excerpt 中的事实，不把调研内容或岗位要求写成本人经历。",
    tasks: {
      story: task("profile language format angle role limit", "document"),
      rewrite: task("excerpt company role jd language angle goal limit", "paragraph"),
      prepare: task(
        positioning + " strategy language voice revision previous",
        "resume",
      ),
    },
  },
  application: {
    name: "投递管理",
    instruction:
      "准备供本人核对的申请材料或定位稿。清单和动机用当前 resume 作为事实来源，按题写作时仅用 profile。沟通仅依据用户指定的摘录和意向。不得宣称已提交或收到回执。",
    tasks: {
      apply: task(
        post + " brief resume report sources language voice angle",
        "checks letter",
      ),
      correspondence: task("company role language scene excerpt instructions", "document"),
      compose: task(post + " profile language voice format prompt angle", "document"),
    },
  },
  coach: {
    name: "面试教练",
    instruction:
      "围绕岗位原文和给定的简历提问，引用调研时注明来源。lessons 仅作练习提示，不能视为个人经历。",
    tasks: {
      debrief: task("role round language history", "report"),
      practice: task(practice + " focus", "prep question"),
      interview: task(
        practice + " prep history round question answer focus",
        "question",
        "feedback",
      ),
    },
  },
};

export function owner(kind) {
  const agent = Object.values(agents).find((a) => Object.hasOwn(a.tasks, kind));
  if (!agent) throw Error("未知的专业任务");
  return agent;
}
export function agentInput(kind, data) {
  const { fields } = owner(kind).tasks[kind];
  const input = {};
  for (const field of fields) {
    const value = data[field];
    if (typeof value === "string") input[field] = value;
    if (field === "history" && Array.isArray(value))
      input.history = value.slice(-4).map(({ question, answer }) => ({
        question: typeof question === "string" ? question.slice(0, 2000) : "",
        answer: typeof answer === "string" ? answer.slice(0, 2000) : "",
      }));
  }
  return input;
}
