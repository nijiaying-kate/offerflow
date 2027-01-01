# OfferBloom version history

## 3.0.0 — Planning and specialist workflows

January 1, 2027 · [Design history](docs/design-history.md) · [Architecture](docs/architecture.md)

OfferFlow becomes **OfferBloom · 花见 · 花見**. The major version marks a change in daily use. The workspace can plan preparation from real deadlines, retrieve selected evidence and coordinate a sequence of specialist tasks for personal review.

### Since 2.2.0

- Bring Today, Platforms, Jobs, Resume Studio and Personal Library into one five-section workspace with pink, green and purple themes.
- Connect Mynavi, Guopin and direct employer workflows with the existing R-Agent and LinkedIn records. Keep mailbox views separate and show confirmed actions together.
- Add a local controller and six specialist roles using a shared, optional Codex bridge. Show task inputs, reusable results, request counts and reasons to pause.
- Retrieve career evidence locally. Support independent Chinese, Japanese and English writing, project stories, form limits, resume comparisons, practice interviews and follow-up review.
- Work backwards from deadlines. Distinguish daily priorities, longer preparation milestones, assessment duration, appointments and actual completion.
- Scope holds to specific applications or employers. Check application packages, invalidate outdated reviews and preserve submitted materials.
- Improve conflict handling, workspace history and recovery. Keep Life in Bloom separate with a read-only local career view.

### Upgrading from OfferFlow

Export a full backup and use the same browser profile and local origin. The database name and backup marker remain compatible. Update the Git remote to `https://github.com/nijiaying-kate/OfferBloom.git`. Run `npm ci` and reload the optional unpacked Chrome extension (1.7.1) and workspace. The extension has its own version sequence. See [local setup](README.md#run-locally).

### Release verification

A fresh checkout of the release files without private configuration passed 372 Vitest tests, 94 Playwright tests in Chrome and the production build on Node.js 24. The suite uses fixtures for external behavior. Real submissions, live model quality and third-party availability are outside these checks.

## Between 2.2.0 and 3.0.0

The following two changes are listed most recent first. Only the read-only career view remains in 3.0.


### Read-only career view

- Replace the standalone checklist and two-way planner connection with a filtered local view of Life in Bloom career tasks.

### Optional local planner connection

- Add independent tasks and opt-in local scheduling with Life in Bloom. Existing workspaces default to an empty task list. Disconnecting keeps both copies.

## 2.2.0 — Application channels and weekly reviews

The same opportunity can appear on a recruiting platform, a company portal and a calendar. This release connects those views through a single job record.

- Compare channels by region in Application Overview. Track employer deadlines and edit progress inline.
- Build a LinkedIn queue from links, tables or CSV. The optional Chrome extension 1.5.1 reads search cards and job descriptions on request. Repeated listing IDs preserve application history.
- Review daily activity and weekly outcomes together. Corrected dates and recorded recruiter requests feed the same weekly totals.
- Retire the standalone Overview and Import jobs pages. Existing jobs remain accessible through the full tracker. Legacy import history stays in backups.

### Upgrading from 2.1

Export a backup, then use the same browser profile and local origin. Reload the unpacked extension and the app to enable LinkedIn access. Browser tests use fictional listings. Live capture depends on the signed-in site layout.

## 2.1.0 — Live resume editing and daily activity

In 1.0 the focus was remembering the next step for each application. Version 2.0 added a way to screen incoming listings. Version 2.1 focuses on the work between those steps, when an applicant turns a promising lead into a tailored document and records what they sent.

- Write on the left and see the A4 layout update on the right. Start with an English resume or a Japanese 履歴書 or 職務経歴書.
- Copy a section into an application form, download an editable Word document or print the current draft to PDF.
- Keep base resumes separate from job-specific copies. Save a read-only submission snapshot before making later edits.
- Edit personal materials inline with autosave.
- Review daily applications, correct missing dates and see foreground usage by day and week.
- Use optional R-Agent extension 1.4.8 with sample searches and opt-in filters. The public build uses neutral scoring and no applicant-specific rules.

### Upgrading

Export a full backup before updating. Reopen the app on the same browser origin to retain local data. Previously recorded applications remain available. Older backups have no usage history. Reload the optional unpacked extension if you use it.

## 2.0.0

The central question now starts before an application exists. Which opportunities deserve a closer look today?

- Run a new-listing search or a full refresh from the optional R-Agent Chrome extension (v1.4.6).
- Review overlapping results together. Inspect match reasons, experience gaps, and salary eligibility before deciding what to pursue.
- Keep a local shortlist, mark interest on the external site, or prepare selected applications for explicit confirmation. Only the last step can submit applications.
- Continue using the 1.0 tracker and career materials with or without the extension.

The ranking is a rule-based estimate. It cannot predict a hiring outcome. For example, a strong technical match with an uncertain language requirement still warrants a review of the original description.

The integration first appeared in [4ea308d](https://github.com/nijiaying-kate/OfferBloom/commit/4ea308d). The application and browser extension have independent version numbers.

## 1.0.0

The original local workspace brought manual tracking, spreadsheet imports, inline Overview editing, reusable career materials, resume drafts, weekly reviews, and backup and restore together.

The retrospective 1.0 milestone points to [da32d86](https://github.com/nijiaying-kate/OfferBloom/commit/da32d86), the last revision before R-Agent. That snapshot retains its original internal package number of 0.1.0.
