# Job search workbench

Keep the existing browser profile and port. The default page at `#plan` combines application cutoffs, workflow follow-ups and open mail actions. The mail view is at `#mail`, interview notes are at `#interview`, weekly reviews are at `#daily` and self-reflection is at `#materials/style`.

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
