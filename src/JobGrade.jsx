import { weights } from "./ragent";
const names = {
  relevance: "工作内容",
  skills: "技术技能",
  requirements: "必須",
  experience: "工作及研究经验",
  finance: "金融",
  doctorate: "博士",
  english: "英语",
  chinese: "中文",
  japanese: "日语",
};
export function gradeBreakdown(analysis) {
  if (!analysis?.points) return "缺少 JD，暂不评级";
  return Object.entries(names)
    .map(
      ([key, label]) => label + " " + analysis.points[key] + "/" + weights[key],
    )
    .join("\n");
}
export default function JobGrade({ analysis }) {
  if (!analysis || analysis.grade === "?") return "待补 JD";
  return (
    <>
      {analysis.grade} / {analysis.score}
      {analysis.gradeType && (
        <span
          style={{
            display: "block",
            color: analysis.gradeType === "挑战型" ? "#9a4900" : "#146452",
          }}
        >
          {analysis.gradeType}
        </span>
      )}
    </>
  );
}
