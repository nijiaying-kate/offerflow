export const stages = [
  "岗位分析",
  "申请优势",
  "企业研究",
  "个人定位",
  "定制简历",
  "申请辅助",
  "面试辅助",
];
export const stageOutputs = (ai = {}, resume) => [
  ai.brief,
  ai.decision,
  ai.report,
  ai.strategy,
  resume?.resume_draft,
  ai.letter && ai.checks,
  ai.prep && ai.question,
];
