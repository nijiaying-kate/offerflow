# Data Model

> Historical OfferFlow design document. For OfferBloom 3.0, see the [design history](design-history.md), [architecture](architecture.md) and [user guide](workbench.md).

## 1. Purpose

This document defines the initial data model for OfferFlow as a local-first personal job search web app.

The model is intentionally small. It supports the MVP without introducing authentication, cloud sync, multi-user ownership, or external account credentials.

## 2. Core Entities

MVP entities:

1. Job
2. Import Batch
3. Imported Job Row
4. Material
5. Resume Workspace
6. Weekly Review
7. Screening Preference

## 3. Job

The Job entity represents one tracked job opportunity in the Application Tracker.

Suggested fields:

- `id`
- `status`
- `priority`
- `company`
- `role`
- `role_category`
- `location`
- `open_date`
- `deadline`
- `source`
- `job_link`
- `next_action`
- `materials_status`
- `notes`
- `is_archived`
- `created_at`
- `updated_at`

Status values:

- `to_review`
- `to_apply`
- `resume_in_progress`
- `applied`
- `assessment`
- `interviewing`
- `waiting_for_response`
- `offer`
- `rejected`
- `abandoned`

Priority values:

- `high`
- `medium`
- `low`
- `unsure`

Materials status values:

- `not_started`
- `needs_tailored_resume`
- `resume_ready`
- `needs_additional_materials`
- `final_version_submitted`

## 4. Import Batch

The Import Batch entity represents one CSV, Excel, or paste import session.

Suggested fields:

- `id`
- `import_method`
- `source_name`
- `original_filename`
- `raw_preview`
- `field_mapping`
- `screening_preferences_snapshot`
- `created_at`
- `confirmed_at`

Import method values:

- `csv`
- `excel`
- `paste_table`
- `paste_text`

## 5. Imported Job Row

The Imported Job Row entity represents a parsed row before or during confirmation.

Suggested fields:

- `id`
- `import_batch_id`
- `company`
- `role`
- `role_category`
- `location`
- `open_date`
- `deadline`
- `source`
- `job_link`
- `notes`
- `screening_status`
- `duplicate_status`
- `selected_for_import`
- `created_job_id`
- `raw_row`

Screening status values:

- `recommended`
- `maybe`
- `not_recommended`
- `not_checked`

Duplicate status values:

- `unique`
- `possible_duplicate`
- `duplicate`
- `not_checked`

## 6. Material

The Material entity stores reusable personal career content.

Suggested fields:

- `id`
- `title`
- `type`
- `tags`
- `role_categories`
- `body`
- `quantified_results`
- `resume_phrasing`
- `interview_phrasing`
- `created_at`
- `updated_at`

Material type values:

- `education`
- `internship`
- `work_experience`
- `project`
- `research`
- `skill`
- `achievement`
- `self_introduction`
- `star_story`
- `behavioral_example`
- `failure_reflection`
- `career_motivation`

## 7. Resume Workspace

The Resume Workspace entity links a target job or role category to resume preparation notes and materials.

Suggested fields:

- `id`
- `name`
- `role_category`
- `target_company`
- `target_role`
- `job_id`
- `job_link`
- `job_description`
- `job_description_keywords`
- `matched_material_ids`
- `resume_draft`
- `resume_file_path`
- `revision_notes`
- `is_final_version`
- `created_at`
- `updated_at`

### Linked facts and job records

Each language variant in the local library has a unique key and language pair. Individual facts use a stable `fact:<category>:<id>` key shared across languages. A statement stores its optional title, value, source, verification state and update time. Existing profile fields remain readable under their original keys.

Optional `fact_links` on a resume preserve the exact statement, language, source and timestamp in use. Updating the library never rewrites resume text. A user can approve a replacement when the original statement occurs exactly once. Captured resumes and application desk snapshots retain their original versions.

The role detail and interview views join mail, notes and drafts by job ID. Only an explicit desk snapshot reference or a saved submission identifies an application file. The workflow's optional AI recommendation is distinct from the legacy experience classification. It can affect the queue after platform checks and never alters application status.

## 8. Weekly Review

The Weekly Review entity stores lightweight progress reflection.

Suggested fields:

- `id`
- `week_start_date`
- `jobs_discovered`
- `jobs_imported`
- `jobs_applied`
- `interviews_received`
- `responses_received`
- `rejections_received`
- `offers_received`
- `top_active_opportunities`
- `main_blockers`
- `resume_or_strategy_changes`
- `next_week_priorities`
- `energy_notes`
- `freeform_reflection`
- `created_at`
- `updated_at`

## 9. Screening Preference

The Screening Preference entity stores reusable rules for import screening.

Suggested fields:

- `id`
- `name`
- `include_keywords`
- `exclude_keywords`
- `target_locations`
- `role_categories`
- `company_types`
- `deadline_required`
- `eligibility_notes`
- `created_at`
- `updated_at`

## 10. Relationships

Recommended relationships:

- A Job may have zero or many Resume Workspaces.
- A Resume Workspace may link to one Job.
- A Resume Workspace may link to many Materials.
- An Import Batch has many Imported Job Rows.
- An Imported Job Row may create one Job.
- Weekly Reviews summarize Jobs but do not need strict foreign key links in the MVP.

## 11. Local Storage Notes

The implemented v0.1 uses IndexedDB through Dexie. The complete personal workspace is validated and saved atomically as a versioned record. Job status events support historical weekly counts. See [MVP Implementation Notes](mvp-implementation.md) for implemented fields and simplifications.

Any database files, uploaded documents, exports, or private user data must remain outside Git history.

## Local analysis and recovery

The optional job flag `local_favorite` is a private bookmark. Existing Japan direct favorites keep using `direct_favorite`. R-Agent interest still requires platform confirmation. The shared pause control uses the existing `desk.later` flag. Neither action creates a submission event.

The optional `jobPairs` collection stores manually linked job ID pairs. Only links explicitly marked as the same opening enter the optional `sameJobPairs` subset used for reporting and ranking. Older comparison links remain independent. Removing a job or link drops the corresponding same-opening markers. Links never combine application events, change platform quotas or replace a posting. A job's optional `followupAfter` is a local date for postponing a reminder.

The application desk's `snapshotId` remains authoritative. For a submission without one, the user can associate a frozen resume through `confirmedSnapshotId`. Both point to saved copies in `deskResumes`. A missing reference stays unattributed. A mutable draft, a matching company name or a filename alone cannot identify the version sent.

Mail can carry an optional `scheduleReview` value of `move`, `cancel` or `ignore`. Confirming a change checks both message revisions and the selected action. It marks the original action complete and records a replacement time on the new notice when appropriate. It preserves the original message bodies and unrelated actions.

The existing IndexedDB workspace store also contains a `history-index` and at most seven `version-*` records. A version holds workspace data and usage, excluding history itself. Restoration validates the selected backup and saves a rollback copy in the same read-write transaction. Exported versions use the existing OfferFlow backup format. Clearing the workspace clears local version history too.

### Decision support and backup directories

All P3 fields are optional additions. A job can carry `employerType` and `offerTerms` with currency (CNY or JPY), monthly salary, annual bonus, monthly deductions, rent, other expenses, monthly overtime hours, location and growth notes. The optional workspace value `cnyPer100Jpy` is a user-entered scenario rate. No rates or tax values are fetched. Display strings are localized separately from stored enum values.

An interview note can store `preparedFor` (the scheduled local date or date and time) and `prepDone` (checked preparation items). A mail action can have an integer `minutes` between 1 and 1440. For conflict detection, timed interviews and assessments default to 60 minutes. End times are exclusive. Unconfirmed and all-day entries are excluded. A confirmed move carries over the original duration unless the replacement supplies one.

The IndexedDB workspace row `backup-folder` holds a browser directory handle, connection token and last verified version metadata. It is excluded from portable exports. Clearing local history disconnects the folder. The optional mirror writes immutable JSON copies of local versions to an OfferFlow Backups subdirectory, reads back the file and validates its data against the snapshot. Exported files contain private data in plain text. Local version rotation never deletes them. The local workspace remains usable after permission loss. Reauthorize manually or use a complete JSON export. Restore requires preview and confirmation and retains the previous workspace as a local version.

### Local edits and derived views

An editor compares changed fields with the latest record inside the IndexedDB transaction. Saving an unchanged draft preserves the record timestamp. Ordinary edits validate the affected record and validate the full workspace on read and before commit. An identical result can skip the main write. Daily snapshots, restore points, workspace replacement and rating rollback checks keep their existing transaction boundaries.

The dashboard, queue, application log and analytics share in-memory submission history. Confirmed same-job links still control deduplicated totals. Similarity warnings never merge records. Time-sensitive decisions use the local clock and the relevant platform time zone. Queue checks are recalculated from current records before a desk action. Derived results do not change the backup format.

### Local search and career memory

Existing records stay in the same workspace. The optional `memory` object holds ranking preferences, a salary reminder, the opt-in for using verified career facts, and user-confirmed lessons with independent active and interview-sharing flags. Lessons have unique IDs and an update time. Unset memory requires no migration. Full JSON exports and version snapshots include these fields in plain text. Clearing the workspace removes them. Restoring a file replaces the current memory, including its sharing choices. Deleting a lesson leaves the original interview note, review and older backups untouched.

Retrieval builds passages from the current workspace on demand. No vector service, persistent search index or duplicate document store is required. Model contexts use numbered excerpts. A generated resume can link to existing materials. The job's optional AI metadata stores stage input digests, a research timestamp, the retrieval digest and returned quote-to-source references. A changed retrieval digest disables the old mapping. A reference indicates a model attribution and requires human review.

### Specialist handoffs

The specialist registry is application code. It adds no database tables, account settings or required backup fields. The existing journey log records the specialist responsible for a completed task. Stage inputs are calculated from the fields the owner can receive. A different input can trigger a new result on the next requested run. A draft awaiting source review has no reusable preparation digest. Generating a new version keeps earlier text and clears the dependent application and practice digests. The interface marks retained results as historical until those stages run again. Shortlists, attachment warnings, duplicate checks and time conflicts are derived without modifying platform records, mail or calendar entries.

### Planning, feedback and generated materials

Optional memory fields store accepted wording preferences and ignored suggestion keys. Pending suggestions are recomputed from source records. The optional job AI fields include the latest resume review with an input digest, the motivation language and independent document versions. Replacing a generated motivation with different content archives the previous text. Each generated resume uses a new ID. These optional values travel with full workspace backups. Existing backups require no conversion.

The task center stores device settings, daily counts and up to 60 recent dispatch or reuse events in local storage under `offerflow.taskMeter`. Events contain task type, timestamps, duration and a short outcome without prompts, company names, model answers or free-form error messages. The counter uses the browser's local day and Web Locks when available to coordinate tabs. It stays outside backup data and is removed by a full workspace clear.

### Optional career tools data

The version 1 workspace accepts optional answerBank entries, mockSessions and weeklyActions. Answers keep a language, company label, prompt, explicit approval timestamp and text. Mock sessions keep their own turns, report, job reference and date. They do not create interview events. Removing a job clears its mock reference. Weekly checkmarks store the target Monday and action title. These records travel in the existing JSON backup and use the same local storage transaction.

Resume records may include draftLanguage and lockedParagraphs with exact line offsets and source text. Job application documents may include prompt, limit, unit and breaks. Newly sourced company summaries carry the original company name, research timestamp and source list. Old documents and snapshots require no migration. The new fields are optional and older records need no backfill.

### Application packages and practice

All additions are optional in the version 1 workspace. Existing records need no conversion.

- `applicationForms` holds a standalone draft and per-job drafts. Stored fields include questions, answers, last edited question, checks, attachment data and selected documents. Conflicting edits are rejected. `packHistory` preserves confirmed file lists with their own content, job, date, resume snapshot reference and writing emphasis. Removing a linked job detaches its drafts and history.
- `projectStories` holds contribution answers and selected versions by source material. Only the first four answers from a confirmed set are eligible for retrieval. Generated versions and the business-use prompt are excluded.
- Mail records may carry a `replyDraft`. Follow-ups use existing mail actions. Practice comparisons are derived from interview notes and saved mock turns. No audio is stored.
- `planReview` records accepted action titles by week. Completion uses `weeklyActions`. The daily usage store may contain per-platform milliseconds, exported in `platform_usage` alongside daily totals. Only attributable foreground activity inside OfferFlow contributes. Missing historical times remain unknown.

### Planning and personal review

Version 1 also accepts three optional additions. Existing records load without a backfill.

- `planning` contains watched full employer names, an editable goal and completed preparation step keys. Keys distinguish event source, job, scheduled time, obligations and milestone. A changed deadline therefore gets a fresh plan. Temporary mode, region and keyword preferences have a local expiry. A resume hold lasts until explicitly released.
- `applicationReviews` stores the latest local review per job with its phase, review time, note, exact file list, resume name, emphasis and comparison fields. Attachments increase backup size. The workspace checks the latest state again before saving a decision. A review is separate from submission evidence and confirmed submission snapshots. Deleting the job removes its current review. Existing submission archives follow their usual retention rules.
- Mail actions can have an explicit `timeType` of `meeting` or `deadline`. Without this field the calendar derives a display meaning from the evidence. An inferred meaning never rewrites the source action. Legacy durations remain available if the user changes a completion limit back to an appointment.

### Optional planning and revision metadata

Existing workspace backups remain at version 1. No migration is required.

- The optional planning maps `policies` and `batches` hold scoped strategy choices and manually assigned job cohorts. Policy keys encode the scope and normalized full employer name along with the relevant job ID, cohort or role. An explicit cohort takes precedence over the original direct recruiting cohort. Neither assignment edits platform records.
- A mail action's optional `duration` stores a confirmed test or interview limit in minutes, separately from the existing appointment length `minutes`. Suggestions and workload estimates are derived locally.
- Resume fields `basisId` and `previousId` describe the selected base for a generated draft and the local comparison baseline for an upload. Missing references do not prevent opening or restoring a record. A generated application answer may store `inputKey` for reuse when the prompt, language, job and evidence are unchanged.
