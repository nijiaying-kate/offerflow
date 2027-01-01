# Job search workbench

Keep the existing browser profile and port. The default page at `#plan` combines application cutoffs, workflow follow-ups and open mail actions. The mail view is at `#mail`, interview notes are at `#interview`, weekly reviews are at `#daily` and self-reflection is at `#materials/style`.

The dashboard previews up to three priorities and three queue entries. Expand the queue to see all stages, batch tools and filters. Direct links such as `#plan/queue/JP` open it automatically. The bottom tools section includes career tasks and profile checks. Each platform opens the same job detail view with a link back to its source. Pausing a job retains deadline reminders. Local favorites are separate from R-Agent interest actions.

The resume editor keeps version comparison, snapshots, original downloads, references and preparation checks under More tools. Existing material links still work within the profile, application content and self-assessment groups.

## First setup and optional connections

Start with the [local setup](../README.md#run-locally). Keep the development server on loopback. The workspace works without private configuration. Never place a real application, personal profile, credential or mail export in a public example.

### Using the Chrome extension

Load the unpacked `extension/` directory through Chrome's developer mode. Open [the workspace](http://127.0.0.1:5174/) in the same profile. Use the exact address and reload both the extension and page after an update. Extension 1.7.1 targets R-Agent, LinkedIn and Guopin. The other platform workflows have their own import and review paths.

For LinkedIn, sign in and open a job search. In Platforms, choose the matching region and request capture of the current search page. The extension reads a search page and can open a background tab to retrieve descriptions. Keep the workspace open until it finishes. Repeat for later pages. LinkedIn capture does not submit applications.

For manual entry, paste one LinkedIn job URL per line or use CSV or tab-separated rows in this order. Only the URL is required. The example is illustrative.

```csv
url,company,role,location,method,external,deadline
https://www.linkedin.com/jobs/view/123456789/,Example Studio,Analyst,Tokyo,Easy Apply,,
```

Use YYYY-MM-DD for deadlines. For External Apply, include the employer's application address. Check repeated listing IDs and possible duplicates. Manually entered channel totals cannot establish whether two records represent the same application.

Review example search terms in [the search module](../extension/search.js). Searches can affect site history. Favorites can signal interest. A separately confirmed R-Agent application can send the resume associated with the signed-in account. Verify the external site before retrying. Public scoring uses illustrative rules. To personalize development settings, copy [the example profile](../config/candidate_profile.example.json) to the ignored `config/candidate_profile.json` and edit the local copy.

### Optional Codex tasks

Run the development server with a compatible signed-in Codex CLI available. The bridge tries the bundled macOS CLI first and falls back to `codex` on the server's PATH. Restart the server after changing its environment. Review the selected input, goal and request budget before starting a task. The CLI can use the network and consume account usage. A static build has no journey bridge. See [agent boundaries](architecture.md#trust-boundaries-and-recovery).

### Read-only career tasks

Manage tasks in Life in Bloom. Set `BLOOM_CAREER_FILE` to the absolute path of its trusted desktop JSON backup in an ignored `.env.local`. Keep the backup outside the repository. Restart `npm run dev` and open [Today](http://127.0.0.1:5174/#plan). The career view reads open job-search actions on focus and every 30 seconds while visible. It cannot write back, migrate tasks or change application stages. Static builds omit this reader.

### Resumes and activity

Replace all template details before sharing a document. For plain-text A4 templates, keep the title and use four spaces before a date range. Check the print preview and exported Word layout, which can vary by font. Copy a section to a form, download DOCX or print to PDF. Save a snapshot of the version actually submitted.

Daily application counts use the first recorded application or confirmation in local time, with corrected dates taking precedence. Review older undated confirmations separately. Usage accumulates while the window is visible and focused and pauses after two minutes of inactivity. Daily totals travel in full backups. The timer cannot reconstruct earlier sessions.


## Separate mailboxes

Open `#mail/outlook` for Outlook and its Gmail connection, or `#mail/guopin` for NetEase and Guopin. The default `#mail` selects Outlook. Each account has its own message list, counts, search, filters, import settings and browser reminder switch. Switching views leaves background imports running for both accounts. The agenda combines both sources and labels each event by account.

Pasted messages and EML files default to the selected account. Choose a destination before importing from the agenda. Older manual imports stay in Outlook. Legacy Guopin summaries remain in Guopin. Duplicate detection stays within each account. The existing backup includes both accounts. Previously enabled browser reminders apply to both accounts until adjusted individually.

## Using mail

- Paste one message with its original receipt date or choose one .eml export. Review the extracted actions and source text before saving. A message can have both a reply deadline and an interview. Edit the date, time or action independently. Add a missing event manually, especially if a time appears only inside an attachment.
- Outlook for Mac is an optional read-only source for local development on 127.0.0.1 ports 5173 and 5174. Set `OFFERFLOW_MAILBOX` to the primary account address in the ignored .env.local file and restart the dev server. Keep Outlook open. The first sync may need macOS automation permission. The script requests the configured account's Inbox, checks the owner and gets up to the 100 latest messages from the previous 30 days. It never falls back to the default mailbox. Some versions of Outlook show the account in the UI but don't expose it via scripting. For a Gmail-hosted inbox there is also an [optional Google read-only connection](gmail.md).
- A local Codex summary can be used without a Google client. Set `OFFERFLOW_MAIL_DIGEST` to an absolute JSON path outside the repository. In the mail view import the reviewed summary. The summary represents only the messages checked. When asking Codex to update it, specify the mailbox and date range, preserve previously imported IDs, omit credentials and tracking links, and record the original date and time zone in the excerpt. An unknown receipt time is an empty string. The server checks the configured mailbox before returning any summaries. Enable automatic summary import to check for file changes each minute while the app is visible. This only reads the local file. A separate Outlook check by Codex is needed to update it.
- To opt into Guopin summaries from NetEase MailMaster, set `OFFERFLOW_MAIL_GUOPIN` to the dedicated 163.com account and `OFFERFLOW_MAIL_GUOPIN_DIGEST` to a separate absolute path outside the repository in the ignored .env.local. Restart the development server. This imports reviewed local summaries automatically, independently of Outlook. Pause or resume import in the mail view. Pausing import does not change the separate Codex schedule.
- Use the JSON format below for each account separately. For Guopin only, prefix each subject with `【国聘】` after confirming a recruiting notice from Guopin or matching a direct employer or assessment invitation to a Guopin application. Include the employer and role when known. Keep the original time and zone together, including 北京时间 for explicit Beijing times. Avoid duplicate local conversions in the text. Use stable unique IDs of up to 128 letters, digits, underscores or hyphens. Keep at most 200 messages per file and 4,000 characters per excerpt. Only advance updated after a successful check. An empty checked file is distinct from an unreadable file.
- Choose a single reader where possible. Re-sync preserves actions and edits by message ID. Different exports or providers may produce different text or IDs. Completing an action removes it from the agenda. Deleting the local copy leaves the original untouched and the message can be picked up again by a future sync.
- Once a mailbox read succeeds, automatic checks are opt-in and run roughly every 15 minutes while the app is visible. Browser notifications require separate permission and the app to be running. For reminders with the tab closed, import an exported .ics file into a calendar. Update the calendar separately when a time changes.

Example local summary with fictional data

```json
{
  "email": "applicant@example.org",
  "updated": "2027-01-02T00:00:00.000Z",
  "messages": [{
    "id": "studio-interview-round1",
    "from": "Example Studio",
    "subject": "Interview invitation",
    "receivedAt": "2027-01-01T08:30:00.000Z",
    "body": "Please confirm by January 3, 2027. Interview on January 5, 2027 at 11 am JST."
  }]
}
```

## Interpretation and storage

Chinese, Japanese and English patterns identify likely actions. Recommendations and automated receipts are handled separately. Interpretations can be wrong. Ambiguous or undated requests stay in review. Explicit supported time zones are converted to device time on import. Other times use the device clock. Guopin times with an hour but no stated zone require review. Dates without hours remain date-only. Always check original invitations, especially after changes or travel. A new message cannot automatically cancel a previous one.

Mail and interview notes are optional validated workspace arrays in IndexedDB. Both are included in the full, unencrypted backup. Deleting a linked job retains notes and mail and clears the association. No mail action updates an application stage, a job deadline, an answer in the profile, or an external service. The review page groups interview feedback by the most recent local edit week and does not add interview counts. The work-style exercise uses private, unverified library keys. Per-application answer adjustments are temporary. Pasted field labels match only confirmed facts, and copying a draft never submits an application.

## Reviewing applications

A weekly submission count includes each dated application record in that week once. The second figure counts distinct openings among those records, following transitive links explicitly marked as the same opening. A role submitted in two different weeks counts in both weekly views. The outcome report instead assigns the opening to its first known week. Neither calculation alters platform records or quotas.

The daily review view groups submitted jobs by source, role category or recorded resume version. Select all applications, the selected week or the 28 days ending on that week's Sunday. Unknown submission dates only enter the all-time view. Archived applications remain in historical counts. Open a group to inspect the underlying jobs.

Each rate divides jobs with the recorded outcome by submitted jobs in that group. Replies include linked interview notices, assessment requests, reply requests, explicit results and progress beyond waiting. Receipts alone do not qualify. Interviews and offers use recorded job statuses and events. Multiple rounds count once. The generated weekly summary reflects outcomes known now for that submission week and leaves written reviews untouched.

## Reviewing reminders

The bell and dashboard share the same local deadlines, open mail actions, follow-ups and schedule conflicts. The dot marks items due today, overdue or awaiting review. Future items appear in the panel without lighting the dot. Desktop notifications group eligible items, respect each mailbox switch and suppress repeats across tabs in browsers with Web Locks. Older overdue items stay in the app.

The workbench highlights jobs still waiting 14 days after a known submission date. Snooze an individual reminder for seven days. Check linked and unlinked messages before following up. No messages are sent.

Review possible interview changes in the inbox or workbench. Link the notice and original invitation to the same job in the same mailbox. Confirm the original appointment and enter the new local time for a move. The workbench flags confirmed interview and assessment start times less than an hour apart as potential conflicts. External calendar entries need separate updates.

## Finding and protecting records

Use the top bar or Command/Ctrl + K to search local jobs, resume text, messages, materials, facts and interview notes. Use the resume studio to compare text against saved versions, other resumes or submission snapshots. Originals are preserved.

Settings offers automatic daily versions on workspace opening or first write, manual snapshots, download and restore. A rollback copy is saved before restoration and before deleting a job, resume, material or weekly review. Only the latest seven versions are kept in the same browser profile and origin. Clearing site data or the workspace removes the history. Keep an exported backup in a separate safe location. Exports include personal data and are unencrypted.

### Personalization, preparation and outcomes

The existing work queue determines eligibility and stage before ranking. The optional ordering within eligible stages considers deadline bands, fit, preparation work and recent outcomes by platform, role category and employer type. Historical weights require five comparable submissions per group and are capped. The daily list shows up to five open actions at once. Checking an item reveals the next pending item, including additional deadlines and overdue events. The progress control shows the entire focus list. Neither view changes a stored priority, submits a form or advances a workflow. Preflight hints compare known application fields with local material and filenames. They cannot attest to contents uploaded to another site.

Effectiveness analysis counts explicit same-opening links as one opportunity by default. Inferred duplicates remain independent. Mixed groups use a separate label. The 7, 14 and 30 day views exclude immature or undated submissions and count dated results from the application day through day N minus one. Linked records share the earliest known submission day. The all-time view includes undated evidence. Individual source records remain available for inspection. The ranking uses the 30 day window regardless of the selected report filters.

Interview preparation groups recurring questions, feedback and improvement notes by round. Practice uses the posting, the confirmed submission snapshot when available, and past notes. The optional AI action previews its input and requires explicit confirmation. The checklist follows the selected interview time. Offer comparisons use monthly salary plus one twelfth of annual bonus less monthly deductions, rent and other expenses. Currency conversion uses the entered CNY amount per 100 JPY. Unspecified cost fields initially show zero.

### Appearance and daily focus

Choose a pink, green or purple theme from the avatar or Settings. The browser stores the theme, optional greeting name and illustration preference separately from workspace records. The initial theme is pink and the initial greeting uses KK. Clear the name to omit it. Resume documents retain their template colors.

The inbox badge counts messages with open actions. Checkmarks under 今日重点 only track progress for the local day in the current tab. Open the progress count to review or uncheck an item. Editing a mail action, appointment or job still requires opening the record.

### Saving across tabs and restoring a workspace

The job editor merges changes to separate fields in the latest saved record. A conflicting field or a deleted record stops the save. Copy the draft before reopening the current record. A saved application status and its event history stay together.

A material edit is temporarily stored on this device while its database write is pending. Leaving the page attempts an immediate save. If a write fails or a field is incomplete, reopen Materials to review the pending draft and save a separate copy. Pending drafts are local to the browser and are excluded from exports.

Manual downloads, exported history and folder files share a 320 MiB JSON limit. Each file must pass the restore parser before writing. The last generation timestamp records validation and initiation of a download. Only a folder backup is automatically read back from disk. Use the file verification control to check a manual download. Large files need enough working memory and free browser storage for the restored data and the rollback version.

Backups can include LinkedIn search plans, R-Agent filters and ranking preferences, and the selected base resume ID. A legacy backup without these settings leaves the current platform preferences in place. Mail authorization, automated imports, device appearance and extension caches do not transfer. Workspace replacement invalidates outstanding writes in other tabs.

Clearing a workspace removes its current records, history, local drafts, platform preferences, nickname and application caches in the current browser origin. It pauses mail imports and reminders. The theme, illustration preference, downloaded files, external folder files, extension storage, provider accounts and local configuration files are separate. A connected local file may still supply information after a reset.

### Career memory and task planning

Open Career memory under the existing personal library. Search locally by text or by posting. The local view includes materials, verified career facts, resume text, interviews, weekly reviews, recorded applications and active lessons. Results use weighted shared terms, Chinese and Japanese character pairs and a small multilingual vocabulary. They are ranked by passage and deduplicated by document and excerpt. Retrieval can miss paraphrases. Review the selected context before starting an AI task.

A user can save preferences, pause ranking or reset and save. Direction, location, market, employer, working style and avoidance signals affect personalized order within action and urgency bands. Salary stays a local reminder. The planner respects platform gates, receipts, deadlines and potential repeat submissions. Open the queue preview on the dashboard to inspect the proposed work without making an AI call.

The journey controller selects an initial plan and reevaluates after each step. Automatic mode normally prepares an application and defers interview practice. It can stop at fit assessment, including when fit suggests verification or passing. A recorded submission or an open, confirmed interview invitation can lead directly to practice. Explicit goals include assessment, resume drafting without web research, application preparation, practice and the seven-stage workflow. Completed steps are saved separately. Stop leaves completed steps in place. Matching inputs can reuse results. Public company research is reusable for seven days for the exact company and role when source links exist. Regeneration creates a new resume draft. Review existing results when switching goals.

The local planner does not submit forms or send messages. The existing Codex integration still processes the task inputs when the user starts a workflow. Company research receives only the company and role. Other generation tasks may include posting text, configured professional background, relevant material passages, the selected base resume and optionally verified career facts. Personal preference fields and raw cross-job feedback stay out of the application profile. Approved lessons may be used as practice guidance. Submitted jobs use the recorded resume snapshot for practice when available. Automated contact redaction is partial. Avoid adding sensitive identifiers to material text or shared lessons.

### Specialist agents

The controller assigns work to six specialists in the existing journey view. Expand the collaboration summary to inspect the current plan, earlier results, pending checks and interview conflicts. Each task has one owner, a field allowlist and an output contract. Agents run sequentially against the existing Codex bridge. They do not run background processes or require new accounts.

| Specialist | Work and handoff |
| --- | --- |
| Job discovery | Select up to three eligible leads from the ranked cross-platform queue. Collapse only confirmed same-job groups in this preview. Extract a posting and pass its brief to matching. |
| Company research | Search using only the company and role. Return a report and HTTPS links. Public research can run alone or before interview practice. |
| Matching | Compare the brief and job description with permitted evidence. Return strengths, risks, a recommendation and, when requested, positioning based on research. |
| Resume tailoring | Use the retrieved sources and matching evidence to draft a new version. Return short quotations and source identifiers. |
| Application management | Draft motivation and a checklist from the posting, available research and current resume. Review local receipts, files, restrictions, related submissions and linked invitations separately. |
| Interview coaching | Prepare questions using the corresponding resume, recent research when available and approved lessons. Provide feedback and follow-up questions when the user submits a practice answer. |

The daily preview uses local records and previously saved results. It never launches a model call. Open a posting to choose a goal. The research-only goal requires no candidate profile. The research and interview goal can reuse recent company findings. For submitted roles the coach uses the confirmed snapshot when readable and omits the resume otherwise. Meeting conflicts are derived locally from linked invitations and open calendar actions. Review uncertain times and changes in Mail.

Missing or invalid resume references hold the draft for review before preparing an application. Correct the source materials and run the plan again. If a manual edit removes a quoted passage, select resume tailoring to create a new version. Previous drafts remain available. A valid quote and identifier do not guarantee factual accuracy. Review the original sources, files and destination yourself. Neither application submission nor sending email is a specialist action.

### Daily planning and comparison

Today shows a local briefing with upcoming deadlines, interview slots, replies, new openings and time conflicts. A deadline without a time counts through the end of its day. The plan opens a record or message for review. Existing reminder settings still govern notifications. No scheduled background model calls are added.

Enter a short request to filter or compare jobs, choose a resume language, prepare an interview, research a company or open a review. Local rules handle common requests. The optional Codex interpretation button sends only the typed request, consumes one dispatch and returns an allowed suggestion. Select a job and confirm execution separately. The existing paste-to-start shortcut on the journey list still starts a workflow immediately.

Comparison uses the platform-aware queue, local posting requirements, preference signals and retrieved evidence. Confirmed duplicates share one entry. Inspect the individual source records before relying on a match. Select up to six eligible jobs and preview their inputs before requesting model assessments. Each successful result is saved separately to the matching job and enables its journey if needed. Identical matches may be reused. Stopping or reaching a limit keeps completed assessments. The batch never sends applications.

### Task center and review

Balanced is the default. Economy limits automatic application preparation to initial evaluation. Explicit goals remain available. Deep adds a second review by the matching specialist after resume generation. This review checks evidence, role requirements, unsupported metrics and the intended language. A revision can create one additional draft per run followed by rechecking. Unresolved issues pause the workflow. Existing references and local checks apply across modes. A single-step retry runs at most one new model request from the next uncached stage. The cost preview is an estimate because upstream outputs can change the route.

The local counter records attempted requests including errors and cancellations, elapsed time, agent totals and reuse. Set a daily request cap from 1 to 999, or use 0 for no cap. It measures requests from this OfferBloom browser origin only. It cannot report provider balances, token prices or calls made separately in a Codex conversation. Only company research enables web search.

### Writing and memory feedback

All generated career materials and copied skill briefs share one assertive, achievement-led writing policy. Chinese, Japanese and English versions independently select and order evidence. The same underlying facts must be supportable. Use the job's application writer for cover letters, motivation, Japanese self-promotion, entry sheet questions and other platform answers. Verify numbers, company names and required lengths before using the text. Local manual drafts put recorded results first. Existing templates, uploaded documents and historical submissions remain intact.

Career memory proposes preferences after repeated actions. Favorites and abandoned jobs are grouped by role, repeated wording by distinct job and interview improvement notes by record. Three independent examples are required. A positive direction suggestion from results needs five mature applications and three interviews. The feedback view groups the first 30 days of results for mature applications by role, source and submitted version. Counts describe observations and cannot establish causation. Nothing is accepted automatically. Approved writing preferences can be used to draft new materials. Interview suggestions are local until separately authorized.

### Career tools

- Open Career memory under Materials for a local preview of six career directions. The title, category, employer context and posting guide automatic selection. A manual preview is temporary. The writing agent sees only the displayed evidence, public job context and selected angle when you request a draft. A positioning angle supplies writing guidance only.
- Resume Studio shows six local checks. Expand a score for the rule, denominator and missing terms. These heuristics cannot estimate hiring odds. Lock individual lines to exclude them from targeted rewriting. A lock applies to matching text at its original position. Choosing a revised paragraph creates a separate text draft. Original attachments, submission records and source documents stay intact. The language filter uses the stored target or a text-based estimate.
- In Platforms, paste one application question per line. Review required fields, language, maximum length and newline rules against the site. The default counts Unicode code points. UTF-8 bytes, UTF-16 units and whitespace-delimited words are available. Reuse a confirmed answer only after checking its original company and language. Form edits are saved locally as drafts. Wait for the local save indicator before closing the browser. Job-specific application drafts can be edited locally and saved as independent versions. The helper never submits a form.
- Job details group matching full company names for review. Verify the employer identity and individual application limits. Only a recent, sourced company summary for an exact name can appear across positions. Each job keeps its own research report, attachments and history.
- Under Interview preparation, choose a job and open the mock session. Pick a language and interviewer, optionally enabling pressure questions. The first request uses the previewed material and follow-ups include session answers. Submitted jobs use the confirmed resume snapshot when available. Without it the draft is excluded. Each question or follow-up and the final review use one metered call each. A session covers one to four answers. Save the report explicitly. Local speech playback depends on available device voices.
- The dashboard weekly review uses confirmed same-job links. It counts recent applications separately from mature cohorts submitted 30 to 119 days ago. Compare dated activity during the first 30 days only when two groups have at least five observations each. Missing responses are unknown. Suggested actions and checkmarks never edit a job or preference.

### Daily workflow and application packages

- Choose normal, light, sprint, research or rest mode, or set a time budget of 30 minutes, 1 hour or half a day. The time estimates help order work. Urgent tasks can exceed the budget. Light mode highlights one item. Resume unfinished packages directly from today's list. Check the full agenda for additional deadlines. Confirmed application dates, assessments and interviews get a preparation plan. For imminent limits a short budget can reserve up to 15 minutes to get started. The card still displays the estimated remaining workload. Separate actions in the same message at the same time share a preparation step. The original calendar entries remain independent. Messages marked 可选 are excluded from this boost.
- Open an application package from job details. Adapt the checklist to the posting, then review the resume, application documents, form answers and attachments. The checklist is a starting point for R-Agent, Mynavi, Japanese sites, LinkedIn, Guopin and Chinese sites. The platform's posted requirements take precedence. In Platforms you can also copy a standalone draft to an empty package. Recheck the company before reuse. Saving a draft does not approve an answer for reuse.
- Inspect the file list before exporting a ZIP. An original attachment, edited text and a saved PDF can be separate entries. Downloading does not mark the job as submitted. After recording an application, confirm the actual material list to keep a dated local copy. Previously frozen resumes take precedence over working copies.
- Under Materials, select a project and describe personal decisions, comparisons, evidence and possible business uses. Generate an independent Chinese, Japanese or English version for a selected career direction. Available formats include resume text, 200/400/600-character entry sheets, STAR, timed answers and technical follow-ups. Review and save useful versions explicitly.
- In the mail editor, check the contact and reply scenario. Suggested times consider recorded appointments in local time. Verify your other calendars and time zone. Only request a draft with the context you intend to share. Save the reply and any follow-up with the mail record. Copy and send manually.
- Interview practice groups topics by mentions in saved feedback and reports. These counts are prompts for review. Retry a previous question, compare saved answers and download the compact preparation sheet. Recording requires microphone permission and supports local replay. Closing the panel stops recording. Dictation requires supported on-device recognition and an installed language pack. Audio is temporary. Only text goes to the interview agent.
- Expand the weekly review for four weeks of dated events, the last 28 days of platform activity, and mature results by confirmed version and writing emphasis. Event counts can include replies to earlier applications. Time splits are suggestions. Keep a plan explicitly to track actions this week and revisit the previous week.

### Planning ahead

- On the dashboard, expand the countdown under today's priorities. The planner works backward from confirmed dates. The standard milestones are 14, 7, 5, 3, 1 and 0 days before the event. High priority roles, watched employers and multi-step notices get a 21-day starting point. The most recent due step takes precedence when time is short. Earlier dates remain visible for reference. Checking today's milestone moves the recommendation forward. These suggested dates never change an employer's deadline.
- A tick in today's list lasts for the day in that tab. A tick inside a countdown persists across sessions. Unfinished work is recomputed from open actions and the current day. An actual appointment or deadline remains visible even after preparation is complete.
- Normal mode previews three items. Light mode selects one, sprint up to five, research up to two urgent or near-term tasks. Rest mode keeps only risks. Expand the list and calendar to inspect other commitments. No background service or AI call is needed.
- Type a priority in the controller, check its interpretation, then adopt it. Recognized inputs include a region, employer keyword, time period, work mode and a hold pending resume revisions. Edit these in Materials or the countdown. Temporary priorities expire on the displayed local date. Release the hold manually when ready. Existing platform shortcuts remain available.
- Open the company dossier from a job to watch its employer. The dashboard links to watched jobs. Matching uses normalized complete company names. A keyword preference only influences ranking. Link mail to the correct role before using employer-specific records.

### Messages and personal review

- For tests and interviews, check the time meaning in the mail editor. A completion limit has no reserved duration. Explicit corrections override automatic text matching. Compare changed deadlines from messages for the same job and mailbox, verify newly requested files and check receipt links. Alerts never change the application status. Update previously exported calendars separately.
- Under Platforms, open the application review center. The same review is available within an unsubmitted job's package. Choose the job and review the saved files, text, skill matches, employer names, possible duplicate applications and quota rules. Compare the resume with another version in the package or Resume Studio. Text checks cannot validate an uploaded file's layout or a private portal.
- Complete the package checks and save a review request locally. Confirm personal approval, or return it for edits. Changes to the saved package, role or evaluated risks require checking again. The review does not send data, accept terms or apply. Verify the final live form and submit manually. Record the actual outcome and receipt in the existing platform workflow, then archive the actual package.

### Daily workflow refinements

- The seven-day metric opens the grouped fourteen-day view. The first band covers the next 48 hours. Subsequent bands end on local calendar days seven and fourteen. The dashboard uses the same open agenda for the briefing and the metric. A date without a time is ordered at local day end for planning. Check the original notice before relying on that estimate. Appointments, overdue and uncertain events stay on the calendar.
- In the countdown, confirm only individual mail actions you actually completed. This updates that local mail action and can be undone in the mail editor. The ordinary checklist concerns preparation only. The next suggestion considers open tests, interview practice, package checks, application drafts and receipts.
- For timed tests with a completion limit, enter the official duration when available. The planner estimates preparation separately, shows unknown duration as extra work and accounts for known appointments when suggesting an uninterrupted block. The previous day is a suggested target. The employer's date stays unchanged.
- In the company dossier, select a strategy for the record, employer and cohort, employer and role, or employer, in descending priority. Assign a shared cohort name only when it is confirmed. A pause blocks review. A global resume hold still wins. Check near-term deadlines before releasing either hold.
- Open a suggested preparation task, check the selected job, language, scope and sources, then start the workflow. The full workflow can involve all six specialists. It uses the existing metered Codex connection. Only the research step uses public web search. For application questions, verify the first unanswered question or supply one yourself. A draft is saved independently and must be reviewed. An unlinked message needs a job association first. The workbench cannot complete exams or submit applications.
- On resume upload, review the proposed same-language comparison or choose another baseline. A unique matching file stem can be suggested automatically. The impact panel compares extracted lines and checks linked drafts, project references, form text and interview notes. Literal matching can miss paraphrases or content inside attachments. Original submission records remain unchanged.
