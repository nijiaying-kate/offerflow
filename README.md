# OfferBloom · 花见 · 花見

**A local-first workbench for managing a job search across languages, platforms and deadlines.** Save a role, plan the work it needs, draft from your own evidence and keep a record of what you sent.

[**v3.0.0**](https://github.com/nijiaying-kate/OfferBloom/tree/v3.0.0) · [Run locally](#run-locally) · [Design history](docs/design-history.md) · [Architecture](docs/architecture.md) · [User guide](docs/workbench.md) · [Changelog](CHANGELOG.md)

![OfferBloom Today in the pink theme, with three suggested tasks, a calendar and separate deadlines for a fictional application and assessment](docs/images/today.png)

*Today in a fictional workspace. The interface is primarily in Chinese. The three writing languages are Chinese, Japanese and English.*

## Why I built it

I could find the same job in a spreadsheet, on a recruiting site and in a confirmation email. Each answered a different question. The spreadsheet had the link, the portal knew the status, and the email contained a deadline for an assessment. None could tell me which resume I had sent or what I needed to start today.

I started **OfferFlow** to keep those answers together. Once the records were reliable, a different problem surfaced. A role could be important, have a perfectly accurate deadline and still be missing from today's list. A date tells me when the portal closes. It says very little about when to start researching the company, writing an entry sheet or setting aside time for a test.

**OfferBloom 3.0** makes preparation the unit of daily work. A local controller can coordinate six specialists, draw on selected career evidence and stop for review. The original tracker, editor, calendar and backups still work without a model account.

## Follow one application

Consider the fictional **Example Labs** role in the screenshot. Its entry sheet and assessment are due in six days.

1. **Capture the opportunity.** Save the listing and its application destination. Keep the original channel even when the employer runs the final form. Check possible duplicates before combining records.
2. **Work backwards.** Link the message to the role. Put the first draft on today's list and check the official test duration. Keep the two deadlines independently actionable even when they coincide.
3. **Choose evidence.** Search past work for a relevant example. An English resume might lead with ownership and results. A Japanese entry sheet might explain the obstacle, the decision and the outcome. Each can use different evidence.
4. **Prepare and review.** Start a workflow if useful. Check its cited passages, the target employer, file versions and form limits. Editing the package can invalidate an earlier approval.
5. **Record the outcome.** After submitting, keep a snapshot of the actual resume. Prepare for an interview against that version, even if the master resume has since changed.

## Five places to work

| Section | The question it answers | What lives here |
| --- | --- | --- |
| Today · 今日求职 | What needs my attention first? | Daily priorities, suggested preparation, upcoming deadlines, mail, interviews and weekly reviews |
| Platforms · 招聘平台 | Where did I find this role? | R-Agent, Mynavi, LinkedIn, Guopin and direct employer workflows, with different import and review capabilities |
| Jobs · 岗位管理 | What happened with this application? | Status, posting, employer context, related roles, receipts, package checks and next steps |
| Resume Studio · 简历工作室 | Which version should I use? | Live A4 preview, role-specific copies, revisions, comparisons, DOCX export and print to PDF |
| Personal Library · 个人资料库 | What can I substantiate and reuse? | Career facts, project stories, reusable answers, preferences and lessons from practice |

Pink, green and purple themes share the same layout. The short daily list is a preview. Open the full agenda to check other commitments. Settings and data tools remain accessible separately.

## What the agents do

The controller reads local state and chooses the next useful step. **Discovery** extracts posting requirements. **Matching** checks evidence and later proposes positioning. **Company research** can look up public information. **Resume tailoring** drafts a new version. **Application management** prepares text and checks. **Interview coaching** asks questions and follows up on answers.

These are six task definitions sharing one Codex connection. They run sequentially when requested. A full plan has seven stages because matching has two distinct jobs. A recorded submission can take the user straight to practice. Previewing the daily plan uses local rules and makes no model call.

The retrieval step ranks passages from local records using multilingual terms and character pairs. It needs no vector service. The system checks references against the selected text, but a matching quote cannot prove that a claim is true. **Review the original evidence and the live form yourself.** The [architecture guide](docs/architecture.md) traces one run, including what leaves the browser and when a result becomes stale.

## How the project evolved

| Milestone | What changed in daily use |
| --- | --- |
| [1.0](https://github.com/nijiaying-kate/OfferBloom/tree/v1.0.0) | Imported leads became editable records with status, deadlines and next actions. |
| [2.0](https://github.com/nijiaying-kate/OfferBloom/tree/v2.0.0) | Screening moved upstream into an explainable shortlist with explicit external actions. |
| [2.1](https://github.com/nijiaying-kate/OfferBloom/tree/v2.1.0) | A live A4 editor separated reusable resumes from the versions sent to employers. |
| [2.2](https://github.com/nijiaying-kate/OfferBloom/tree/v2.2.0) | One application could be discovered and submitted through different channels without double counting. |
| [3.0](CHANGELOG.md) | The five-section workspace connects planning, evidence retrieval, specialist tasks and personal review. |

[Read the design history](docs/design-history.md) for the original problem, the two-way sync that lasted a day, the decision to stop adding pages and the deadline that exposed a flaw in the daily plan.

## Run locally

Use **Node.js 24**, npm and a modern browser. Start from a GitHub source ZIP or clone the repository.

```sh
git clone https://github.com/nijiaying-kate/OfferBloom.git
cd OfferBloom
npm ci
npm run dev
```

Open [127.0.0.1:5174](http://127.0.0.1:5174/#plan). Keep the terminal running. Stop with Ctrl+C. No mail connection, extension or AI credentials are needed for the core workspace.

**Try it safely.** In a fresh browser profile, add a fictional job with a deadline next week. Return to Today, open the suggested task, create a resume copy and reload. The record should persist. Try a JSON backup before entering personal information.

**Upgrading from OfferFlow?** Export a full backup first. Reopen the same browser profile, hostname and port. The database and backup identifiers intentionally retain the old name. For port 5173 use `npm run dev:legacy` and [the legacy address](http://127.0.0.1:5173/). A different origin can look empty. Check the address before restoring, since a restore replaces workspace data. Existing clones can update their remote with `git remote set-url origin https://github.com/nijiaying-kate/OfferBloom.git`.

## Privacy and optional connections

- **Storage.** Dexie stores workspace records in browser IndexedDB. OfferBloom does not encrypt this database or provide cloud sync. Clearing site data or losing a browser profile can erase records. Keep regular backups and exported documents outside Git.
- **AI.** The development server can invoke an authenticated Codex CLI. Starting a task can send selected text to the model service and consume usage. Public company research can search the web. Review the input before starting. Automatic redaction is incomplete.
- **Recruiting sites.** The optional Chrome extension uses signed-in pages. External actions can change account state. A separately confirmed R-Agent application can send the resume on that account. The specialist workflow itself cannot apply or send email.
- **Mail and planning.** Manual imports are available. Connected readers and browser reminders require setup. Life in Bloom remains an independent planner with an optional read-only career view.

See [setup and usage](docs/workbench.md), [Gmail](docs/gmail.md) and [optional website analytics](docs/website-analytics.md). Use fictional data for demos, tests and issue reports. Never publish a personal workspace.

## Engineering and verification

React and Vite serve the interface. Dexie and Zod handle local records and validation. A Manifest V3 extension and optional development-server bridges connect external tools. [Architecture and source map](docs/architecture.md) explains the boundaries and links to the relevant tests.

```sh
npm test
npm run build
npm run test:e2e
```

The browser suite needs Google Chrome and a free port 5178. It uses isolated browser contexts and fictional records. These checks exercise local behavior and simulated integrations. Live site layouts, provider access and the accuracy of generated writing still need human verification. A static build omits development-only bridges.
