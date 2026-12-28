import {isMynavi} from "./mynavi";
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty = JSON.stringify(value) !== JSON.stringify(initial);
  const close = () => {
    if (!busy && (!dirty || window.confirm("Discard unsaved changes?")))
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
                {input("deadline", "Deadline", {
                  type: "date",
                  min: value.open_date || undefined,
                })}
                {input("job_link", "Job link", {
                  type: "url",
                  placeholder: "https://",
                  wide: true,
                })}
                {input("source", "Source")}
                {select(
                  "materials_status",
                  "Materials status",
                  MATERIAL_STATUSES,
                )}
                {input("next_action", "Next action", { wide: true })}
                {isMynavi(value)&&area("linkedin_jd","Mynavi JD",9)}
                {(value.linkedin_country||value.source==="LinkedIn")&&area("linkedin_jd","LinkedIn JD",9)}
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
          <Button icon={Save} variant="primary" disabled={busy}>
            {busy ? "Saving..." : "Save changes"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
