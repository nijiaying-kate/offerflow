export const stages = [
  "岗位分析",
  "申请优势",
  "企业研究",
  "个人定位",
  "定制简历",
  "申请辅助",
  "面试辅助",
];
export function needsEvidence(ai, resume) {
  return Boolean(
    ai?.retrieval &&
    (!ai.inputs?.prepare ||
      !ai.citations?.length ||
      ai.citations.some((c) => !resume?.resume_draft?.includes(c.quote))),
  );
}
export const stageOutputs = (ai = {}, resume) => [
  ai.brief,
  ai.decision,
  ai.report,
  ai.strategy,
  !needsEvidence(ai, resume) && resume?.resume_draft,
  (!ai.retrieval || ai.inputs?.apply) && ai.letter && ai.checks,
  (!ai.retrieval || ai.inputs?.practice) && ai.prep && ai.question,
];
