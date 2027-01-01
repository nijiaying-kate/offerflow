import { useState } from "react";
import { skills, suggestSkill, taskFor } from "./resumeSkillTask.js";
import { newResume } from "./model";
import "./resumeSkills.css";
export default function ResumeSkills({ r, jobs, copy, create }) {
  const job = jobs.find((j) => j.id === r.job_id);
  const [manual, setManual] = useState(""),
    [goal, setGoal] = useState(""),
    [custom, setCustom] = useState(null),
    [result, setResult] = useState("");
  const id = manual || suggestSkill(job, r);
  const jd =
    custom ??
    (r.job_description ||
      job?.journey?.jd ||
      job?.linkedin_jd ||
      job?.r_agent?.description ||
      job?.notes ||
      "");
  const installed = import.meta.env.LOCAL_RESUME_SKILLS;
  const prompt = taskFor(id, r, job, jd, goal);
  const ready = !!r.resume_draft.trim();
  return (
    <details className="rs-notes rs-skills">
      <summary>
        简历技能 · {skills[id]}　
        {installed ? installed.length + "/5 已检测" : "Codex"}
      </summary>
      <p>
        进取型 · ① 核对岗位与正文　② 复制任务到 Codex 新对话　③
        将改写正文粘回并另存。网页不会自动发送资料。
      </p>
      <div className="rs-skill-grid">
        <label>
          选择技能
          <select value={manual} onChange={(e) => setManual(e.target.value)}>
            <option value="">自动推荐 · {skills[suggestSkill(job, r)]}</option>
            {Object.entries(skills).map(([key, title]) => (
              <option key={key} value={key}>
                {title} · {key}
              </option>
            ))}
          </select>
        </label>
        <label>
          本次要求
          <input
            placeholder="如：能源版自评 200 字，保留项目指标"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
          />
        </label>
      </div>
      {installed && !installed.includes(id) && (
        <p role="alert">本机未检测到此技能，请检查安装目录后重启开发服务器。</p>
      )}
      <label>
        岗位说明 · {job ? job.company + " / " + job.role : "未关联，可手动粘贴"}
        <textarea
          rows={3}
          placeholder="仅供本次任务使用。请移除岗位备注中的隐私信息。"
          value={jd}
          onChange={(e) => setCustom(e.target.value)}
        />
      </label>
      <details>
        <summary>预览将复制的资料 · 含简历正文和岗位信息</summary>
        <textarea rows={8} aria-label="任务预览" readOnly value={prompt} />
      </details>
      <button disabled={!ready} onClick={() => copy(prompt)}>
        复制 Codex 任务
      </button>
      {!ready && <span> 请先填写简历正文</span>}
      <label>
        改写后的完整正文
        <textarea
          rows={4}
          placeholder="只粘贴正文。切换简历前请另存，临时内容不会自动保存。"
          value={result}
          onChange={(e) => setResult(e.target.value)}
        />
      </label>
      <button
        disabled={!result.trim()}
        onClick={() =>
          create({
            ...newResume(job),
            name: r.name + " · " + skills[id],
            tailored: true,
            job_description: jd,
            resume_draft: result.trim(),
            revision_notes:
              "来源：" + r.name + " · $" + id + " · 请核对事实与时间线",
          })
        }
      >
        另存为技能优化版
      </button>
    </details>
  );
}
