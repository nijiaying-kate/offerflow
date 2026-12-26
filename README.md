# OfferFlow

A local-first job application tracker with live A4 resume previews, English and Japanese templates, and a shared view of applications across recruiting channels.

**[v2.2.0](https://github.com/nijiaying-kate/offerflow/tree/v2.2.0)** · [Release notes](CHANGELOG.md) · [2.1](https://github.com/nijiaying-kate/offerflow/tree/v2.1.0) · [2.0](https://github.com/nijiaying-kate/offerflow/tree/v2.0.0) · [1.0](https://github.com/nijiaying-kate/offerflow/tree/v1.0.0)

## Optional Life in Bloom integration

OfferFlow runs independently. Use the Tasks tab (求职待办) for standalone tasks and explicit next actions on active jobs. The connection is off by default.

1. Keep [Life in Bloom](https://github.com/nijiaying-kate/life-in-bloom) v1.5.0 or newer in a sibling folder named `life-in-bloom`. Use trusted local copies only. The two local pages share a browser origin and storage access.
2. From the OfferFlow folder, run `npm ci`, then `npm run dev`. Keep the server running and open [Tasks](http://127.0.0.1:5173/#plan). If the sibling app is missing, standalone tasks still work.
3. Choose **连接好好生活** to share tasks, then **打开本地好好生活** to open the local planner in the same browser profile. GitHub Pages, its installed PWA and file URLs use separate storage and do not automatically sync with this local pair.

OfferFlow sends task identifiers, titles (including company and role for job actions), deadlines, schedules, completion and local navigation metadata. The planner returns scheduling and completion changes. Completing a task never advances an application stage. No resumes, notes, calendars or activity logs are part of the exchange. Disconnect in Tasks or local planner settings to clear the exchange and keep each workspace. Deletions do not cascade. Reconnect using the same local port and browser profile. Keep independent backups.

## Why this release

A job found on LinkedIn may lead to an application on a company website. Tracking those steps in separate lists makes it easy to count the same application twice. OfferFlow 2.2 keeps the original listing, the application route and the resume together on one record.

| Task | Where to start |
| --- | --- |
| Collect listings | Paste links into **LinkedIn** or use the optional Chrome extension to read the current results page. |
| Track applications | Open **Application Overview** to compare channels and update company applications. |
| Reuse a project description | Edit it inline in **Personal materials** and copy the paragraph. |
| Write a resume | In **Resume workspaces**, choose English Resume, 履歴書 or 職務経歴書. Replace every example, including sample dates and contact details. |
| Tailor a document | Create a role-specific copy, link the opening and save a snapshot when you apply. |
| Submit through a form | Copy one section or the full text. For attachments, download a DOCX or use **PDF → Save as PDF** in the print dialog. |
| Review the week | In **Activity & Review**, pick a day to see the roles, their current status and recorded usage. |

## How activity is counted

Each job is counted once, on the first recorded application or confirmation in the local time zone. A corrected application date takes precedence. Older confirmations without a reliable date stay in a separate list until you supply one.

Usage accumulates while the window is visible and focused. The timer pauses after two minutes of inactivity. Daily totals stay in the browser and are included in full backups. The timer cannot reconstruct earlier sessions.

## Run Locally

Requirements: Node.js 22.12+ or 24+, npm, and a modern browser.

```sh
npm ci
npm run dev
```

Open [OfferFlow](http://127.0.0.1:5173). Keep the terminal running while using the app. Stop the server with Ctrl+C.

The server binds only to `127.0.0.1` and uses a fixed port. If port 5173 is occupied, stop the conflicting service or explicitly select a different port. Browser storage belongs to the exact origin, so changing the hostname, port, or browser creates a separate workspace. Export a backup before moving between origins.

## From a search to a weekly review

1. Collect opportunities in **R-Agent** or **LinkedIn**. For LinkedIn, choose a region and paste one job URL per line. For CSV or tab-separated data, use the column order below. Only the first column is required.
2. Check duplicates before applying. LinkedIn listing IDs identify repeat links across searches. Similar company and role names trigger a warning for review.
3. Use **Personal materials** and **Resume workspaces** to tailor a copy of a template. Opening a job link leaves its status unchanged. Mark it applied after submission.
4. Check **Application Overview** for channel totals, direct applications and deadlines. Open **全部岗位** for the full tracker. A LinkedIn listing that leads to an employer portal counts once in the overall total. Manually entered channel totals cannot be deduplicated across channels.
5. Pick a week in **Activity & Review**. Switch between daily details and the weekly review to compare applications, responses and interviews, then record priorities for the next week.

```csv
url,company,role,location,method,external,deadline
https://www.linkedin.com/jobs/view/123456789/,Example Studio,Analyst,Tokyo,Easy Apply,,
```

Use YYYY-MM-DD for deadlines. The LinkedIn page also accepts External Apply and a company application URL. **Settings & data** provides JSON backup and restore, CSV export and optional demo data.

## Technology

- React and Vite for the local web interface
- IndexedDB through Dexie for browser-local persistence
- Zod for data and backup validation
- Papa Parse for CSV and TSV
- Lucide for icons
- Vitest and Playwright for verification

No runtime CDN, remote font, analytics, login, cloud storage, crawling, or AI service is required. The local server must be running; this version is not an installed offline PWA.

## Backup and Storage

Data is stored in this browser's IndexedDB, not in this repository. It is not encrypted by OfferFlow. Clearing site data, deleting the browser profile, or using private browsing can remove it. Request persistent storage in Settings where supported, and keep regular backups.

Backup JSON and exported CSV or resume files may contain private information. Store them outside Git. Restoring a backup replaces the workspace only after validation and confirmation. Deleting a job or material preserves resume drafts and removes the corresponding links.

## Verification

```sh
npm test
npm run test:e2e
npm run build
```

Browser tests use an isolated Chrome profile and a separate local server on port 5178. Google Chrome must be installed. Test data is fictional; test output is excluded from Git. Unit tests cover parsing, screening, duplicate detection, dates, history, linked-record cleanup, and backup validation. Browser tests cover editing, imports, reload persistence, resume preparation, reviews, backup restoration, and desktop/mobile layouts.

## Practical limits

- The editor formats plain text using section headings and spacing. Keep the template title and use four spaces before a date range. Word pagination can vary with fonts. Check the print preview before sharing.
- Weekly metrics reflect events recorded in OfferFlow, not externally verified application dates. Counts can be corrected manually.
- Website layouts can change. Check captured descriptions and fill missing fields in the job editor.
- Backup and restore are manual. There is no cross-device synchronization.

## Documentation

- [Product Requirements](docs/product-requirements.md)
- [Information Architecture](docs/information-architecture.md)
- [Data Model](docs/data-model.md)
- [Development Roadmap](docs/development-roadmap.md)
- [MVP Implementation Notes](docs/mvp-implementation.md)

## Privacy

OfferFlow stores sensitive job search information, including real applications, resumes, essays, interview notes, and personal reflections. Real user data must remain local and must not be committed to GitHub.

Only code, documentation, project structure, and fictional or anonymized demo data should be stored in this repository.

### Chrome extension (local development)
Run `npm run dev -- --port 5174` and load the unpacked `extension/` directory in Chrome developer mode. Open http://127.0.0.1:5174/ in the same profile. This port has separate browser storage. Reload the extension and page after updates.

For LinkedIn, open a signed-in job search in the same Chrome profile, select the matching region in OfferFlow and click **抓取当前搜索页**. The extension reads the most recently viewed search page and opens a background tab to retrieve descriptions. Keep the workspace open until the scan finishes. Repeat for subsequent pages. This workflow never submits a LinkedIn application.

The optional extension (v1.5.1) runs only on request and uses illustrative search terms. Review them in `extension/search.js` before use. Searches can change site history. Saving a favorite signals interest to the external service. Confirming an application can send the resume associated with the signed-in account. Check the external site before retrying an interrupted action.

The public ranking uses keyword overlap and listing completeness. It cannot determine eligibility or predict hiring outcomes. To set your own criteria during development, copy `config/candidate_profile.example.json` to the ignored `config/candidate_profile.json` and edit the local copy. Keep individual searches, private rules, shortlist files and exports out of version control.
