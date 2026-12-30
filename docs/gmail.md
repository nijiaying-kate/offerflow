# Optional Gmail access for an Outlook user

If your job-search address is hosted by Gmail, you can keep using Outlook and read the same mailbox through Google's API when the local Outlook reader is unavailable. Choose one reader for each mailbox. Different readers may give the same message different IDs or formatting.

You can also export a message as `.eml` and open it in OfferFlow, or paste the text. These options work without granting mailbox access. The file reader handles individual messages up to 15 MiB and skips attachments. Outlook `.msg` files use a different format.

## One-time setup

1. In a personal [Google Cloud project](https://console.cloud.google.com/), [enable the Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com). Use a dedicated project so you can manage this grant separately.
2. [Configure the Google consent screen](https://developers.google.com/workspace/guides/configure-oauth-consent). For a personal Gmail address choose External, keep the app in testing, add your job-search address under Test users, and add only `https://www.googleapis.com/auth/gmail.readonly` under Data Access. Google classifies [this permission](https://developers.google.com/workspace/gmail/api/auth/scopes) as restricted. It permits reading the whole mailbox. The search limits below are enforced by OfferFlow.
3. Under [Google Auth Platform → Clients](https://console.cloud.google.com/auth/clients), [create a Desktop app OAuth client](https://developers.google.com/workspace/guides/create-credentials#desktop-app). Download its JSON. Keep it outside the repository at `~/.config/offerflow/gmail-client.json`, accessible only to your local user. Keep this file private. OfferFlow never asks for your Google password.
4. Set `OFFERFLOW_MAILBOX=applicant@example.org` in the ignored local `.env.local` file, replacing the example with the primary Gmail address. Restart the Vite development server. Use your existing browser profile and workspace origin, either `http://127.0.0.1:5173` or `http://127.0.0.1:5174`. Changing ports opens a separate browser workspace. The connector is unavailable in static builds and preview mode.
5. Connect Gmail from the mail page. Review Google's consent screen in your browser. Return to OfferFlow after authorization. The [desktop authorization flow](https://developers.google.com/identity/protocols/oauth2/native-app) uses a temporary loopback callback that expires in five minutes. OfferFlow [checks the Gmail address](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users/getProfile) before fetching any mail. If the address differs from your configured account, switch accounts and connect again.

## What gets read

Each sync [searches](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list) the last 30 days with recruiting keywords in Chinese, Japanese and English. It checks up to two pages of 30 matches. Sent messages, drafts, spam and trash are excluded. Each result includes a Gmail message ID, received time, sender, subject and up to 30,000 characters of text. The reader prefers plain text, converts HTML to inert text and falls back to a snippet when needed. It skips attachments and never follows email links. It cannot send, label, delete or mark messages as read.

Review deadlines in the original message, especially when the date is inside an attachment or an image, the source uses another time zone, or the app indicates a partial search. Keyword matching can miss messages.

## Disconnect and privacy

The development server holds Google tokens in memory. Your browser uses an HTTP-only session cookie. Disconnecting stops pending reads and discards the local authorization. Reconnect after restarting Vite or when the grant expires. To remove the Google grant, use [Google Account connections](https://myaccount.google.com/connections).

Previously imported records remain in local browser storage and can be included in workspace backups. Delete unwanted records separately and protect backups containing private mail. Keep the server bound to loopback and use a trusted local browser profile.
