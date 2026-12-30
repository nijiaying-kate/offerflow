import {isMynavi} from "./mynavi";
import {directCountry, hiringTypes, deadlineRules} from "./directChannels";
import {isLinked} from "./linkedinJobs";
import { SubmissionFields } from "./Submission";
import { useState } from "react";
import { Save, Plus } from "lucide-react";
import { Button, Field, Select, Modal } from "./components";
import {
  STATUSES,
  PRIORITIES,
  MATERIAL_STATUSES,
  MATERIAL_TYPES,
  label,
  today,
  weeklyCounts,
} from "./model";

export default function Editor({
  kind,
  initial,
  state,
  onSave,
  onClose,
  onResume,
}) {
  const [value, setValue] = useState(structuredClone(initial));
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty = JSON.stringify(value) !== JSON.stringify(initial);
  const close = () => {
    if (!busy && !reading && (!dirty || window.confirm("Discard unsaved changes?")))
      onClose();
  };
  const set = (key, v) => setValue((current) => ({ ...current, [key]: v }));
  const input = (key, title, options = {}) => (
    <Field key={key} title={title} wide={options.wide}>
      <input
        value={value[key] ?? ""}
        onChange={(e) =>
          set(
            key,
            options.type === "number" ? Number(e.target.value) : e.target.value,
          )
        }
        {...options}
        wide={undefined}
      />
    </Field>
  );
  const area = (key, title, rows = 4) => (
    <Field key={key} title={title} wide>
      <textarea
        value={value[key] ?? ""}
        rows={rows}
        onChange={(e) => set(key, e.target.value)}
      />
    </Field>
  );
  const select = (key, title, options) => (
    <Field title={title}>
      <Select
        value={value[key] ?? ""}
        options={options}
        onChange={(e) => set(key, e.target.value)}
      />
    </Field>
  );
  const save = async (event) => {
    event.preventDefault();
    if (reading || busy) return;
    setBusy(true);
    setError("");
    try {
      await onSave(kind, value);
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const exists = state[kind].some((x) => x.id === initial.id);
  const noun = {
    jobs: "opportunity",
    materials: "material",
    reviews: "weekly review",
  }[kind];
  return (
    <Modal
      title={`${exists ? "Edit" : "New"} ${noun}`}
      onClose={close}
    >
      <form onSubmit={save}>
        <fieldset disabled={busy} className="editor-body">
          <div className="form-grid">
            {kind === "jobs" && (
              <>
                {input("company", "Company *", {
                  required: true,
                  autoFocus: true,
                })}
                {input("role", "Role *", { required: true })}
                {select("status", "Status", STATUSES)}
                {select("priority", "Priority", PRIORITIES)}
                {input("role_category", "Role category")}
                {input("location", "Location")}
                {(value.status==="applied"||value.applied_date||value.requested_at||value.r_agent?.observed==="requested"||value.events?.some(e=>e.status==="applied"))&&input("applied_date","实际投递日期（可补填或更正）",{type:"date",max:today(),wide:true})}
                {input("open_date", "Open date", { type: "date" })}
                {input("deadline", directCountry(value)==="JP" ? "申请截止日期（官网有明确日期时填写）" : "Deadline", {
                  type: "date",
                  min: value.open_date || undefined,
                })}
                {input("job_link", "Job link", {
                  type: "url",
                  placeholder: "https://",
                  wide: true,
                })}
                {input("source", "Source")}
                {!isLinked(value) && !isMynavi(value) && !value.r_agent && value.source !== "国聘网" && (
                  <Field title="官网投递地区">
                    <select value={value.direct_country || ""} onChange={e=>set("direct_country",e.target.value || undefined)}>
                      <option value="">{directCountry({...value,direct_country:undefined}) === "JP" ? "自动识别为日本" : "未指定"}</option>
                      <option value="JP">日本</option>
                      <option value="CN">中国</option>
                    </select>
                  </Field>
                )}
                {directCountry(value) === "JP" && <>
                  <Field title="招聘类型">
                    <select value={value.direct_hiring || ""} onChange={e=>set("direct_hiring",e.target.value || undefined)}>
                      <option value="">类型待核实</option>
                      {Object.entries(hiringTypes).map(([id,title])=><option key={id} value={id}>{title}</option>)}
                    </select>
                  </Field>
                  {input("direct_cohort","届别或经验要求",{placeholder:"如 2027 届、需 2 年经验", maxLength:100})}
                  {value.deadline ? input("direct_cutoff_time","截止时间（日本时间，可选）",{type:"time"}) :
                    <Field title="未注明具体截止日期时">
                      <select value={value.direct_deadline_rule || ""} onChange={e=>set("direct_deadline_rule",e.target.value || undefined)}>
                        <option value="">截止日待核实</option>
                        {Object.entries(deadlineRules).map(([id,title])=><option key={id} value={id}>{title}</option>)}
                      </select>
                    </Field>}
                  {input("direct_checked","官网核查日",{type:"date",max:today()})}
                  {(isLinked(value) || isMynavi(value)) && input("external_url","官网申请链接",{type:"url",wide:true})}
                  <Field title="LinkedIn 投递记录">
                    <select value={value.direct_linkedin || ""} onChange={e=>set("direct_linkedin",e.target.value || undefined)}>
                      <option value="">未核实</option>
                      <option value="applied">已在 LinkedIn 投递</option>
                      <option value="not_applied">未在 LinkedIn 投递</option>
                    </select>
                  </Field>
                  {["to_review","to_apply","resume_in_progress"].includes(value.status) &&
                    <Field title="提交结果待核实（暂勿重复投递）">
                      <input type="checkbox" checked={!!value.direct_receipt_pending} onChange={e=>set("direct_receipt_pending",e.target.checked)}/>
                    </Field>}
                </>}
                {select(
                  "materials_status",
                  "Materials status",
                  MATERIAL_STATUSES,
                )}
                {input("next_action", "Next action", { wide: true })}
                {isMynavi(value)&&area("linkedin_jd","Mynavi JD",9)}
                {(value.linkedin_country||value.source==="LinkedIn")&&area("linkedin_jd","LinkedIn JD",9)}
                {directCountry(value) === "JP" && ["to_review","to_apply","resume_in_progress"].includes(value.status) && !value.direct_receipt_pending && <>
                  {input("direct_question", "待审问题（只填需要本人决定的新问题）", { wide: true, maxLength: 400 })}
                  <SubmissionFields
                    draft
                    value={value.direct_draft}
                    onChange={next => setValue(prev => ({...prev, direct_draft: next, direct_ready: false}))}
                    reading={reading}
                    setReading={setReading}
                  />
                  {!value.direct_question?.trim() && (value.direct_draft?.files.length > 0 || value.direct_draft?.no_file) && value.direct_draft?.answers?.trim() &&
                    <Field title="官网已填完，等本人确认提交">
                      <input type="checkbox" checked={!!value.direct_ready} onChange={e=>set("direct_ready",e.target.checked)}/>
                    </Field>}
                </>}
                <SubmissionFields
                  value={value.submission}
                  onChange={next => set("submission", next)}
                  reading={reading}
                  setReading={setReading}
                />
                {area("notes", "Notes")}
                {exists && (
                  <div className="wide linked-section">
                    <h3>Resume workspaces</h3>
                    {state.resumes
                      .filter((r) => r.job_id === value.id)
                      .map((r) => (
                        <p key={r.id}>
                          {r.name}
                          <span className="muted">
                            {r.is_final_version ? " / Final" : " / Draft"}
                          </span>
                        </p>
                      ))}
                    <Button
                      type="button"
                      icon={Plus}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onSave(kind, value);
                          await onResume(value);
                        } catch (e) {
                          setError(e.message);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      Save & create resume workspace
                    </Button>
                  </div>
                )}
              </>
            )}
            {kind === "materials" && (
              <>
                {input("title", "Title *", { required: true, autoFocus: true })}
                {select("type", "Type", MATERIAL_TYPES)}
                {input("tags", "Tags", {
                  placeholder: "Research, leadership, analysis",
                })}
                {input("role_categories", "Relevant role categories")}
                <Field title="Experience / story *" wide>
                  <textarea
                    required
                    rows={7}
                    value={value.body}
                    onChange={(e) => set("body", e.target.value)}
                  />
                </Field>
                {area("quantified_results", "Results & metrics", 3)}
                {area("resume_phrasing", "Resume phrasing")}
                {area("interview_phrasing", "Interview phrasing")}
              </>
            )}
            {kind === "reviews" && (
              <>
                <Field title="Week starting *">
                  <input
                    type="date"
                    required
                    value={value.week_start_date}
                    onChange={(e) => {
                      const week = e.target.value;
                      setValue((v) => ({
                        ...v,
                        week_start_date: week,
                        ...(week ? weeklyCounts(state.jobs, week) : {}),
                      }));
                    }}
                  />
                </Field>
                <div className="field">
                  <span>Tracker snapshot</span>
                  <Button
                    type="button"
                    onClick={() =>
                      setValue((v) => ({
                        ...v,
                        ...weeklyCounts(state.jobs, v.week_start_date),
                      }))
                    }
                  >
                    Refresh counts
                  </Button>
                </div>
                {[
                  "jobs_discovered",
                  "jobs_imported",
                  "jobs_applied",
                  "interviews_received",
                  "responses_received",
                  "rejections_received",
                  "offers_received",
                ].map((key) =>
                  input(key, label(key), {
                    type: "number",
                    min: 0,
                    step: 1,
                    required: true,
                  }),
                )}
                {area(
                  "top_active_opportunities",
                  "Top active opportunities",
                  3,
                )}
                {area("main_blockers", "Main blockers", 3)}
                {area(
                  "resume_or_strategy_changes",
                  "Strategy & resume changes",
                  3,
                )}
                {area("next_week_priorities", "Next week priorities", 4)}
                {area("energy_notes", "Energy & confidence", 3)}
                {area("freeform_reflection", "Reflection", 5)}
              </>
            )}
          </div>
        </fieldset>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <span className="muted">
            {dirty
              ? "Unsaved changes"
              : exists
                ? "Saved on this device"
                : "New record"}
          </span>
          <Button type="button" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button icon={Save} variant="primary" disabled={busy || reading}>
            {busy ? "Saving..." : "Save changes"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
