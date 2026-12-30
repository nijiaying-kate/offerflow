# Portfolio traffic on macOS

Use the Website section (/#website) on the local Vite dev or preview server. A static build alone cannot query analytics. No data from applications, resumes or the local database is shared with Cloudflare.

## Connect once

1. Enable Cloudflare Web Analytics for your own website. Keep the same site tag when you redeploy.
2. From the project root on a Mac with the Swift compiler installed, run `sh install-website-helper.sh`. The helper is installed under your account in `~/Library/Application Support/OfferFlow`.
3. Create `website.json` in that directory. Supply the 32-character Cloudflare account ID, the 32-character Web Analytics site tag and the exact hostname without a scheme or path. Optionally set `trackingSince` to the first date of collection in Japan in YYYY-MM-DD format. Use this structure with your own values.

   ```json
   {"account":"<account ID>","tag":"<site tag>","site":"portfolio.example"}
   ```

4. Create a [custom Cloudflare API token](https://developers.cloudflare.com/analytics/graphql-api/getting-started/authentication/api-token-auth/) with Account → Account Analytics → Read on the single account that owns the site. The permission applies to the account. The local server always filters by site tag and hostname.
5. Open OfferFlow on localhost or 127.0.0.1. In the Website section, choose the connect button and paste the token into the native secure field. The server checks a seven-day report before storing the token in the login keychain. Clear your clipboard. Do not place credentials in the repo, site JSON, Vite variables, browser storage or the shell.

## Reading the report

Cloudflare Web Analytics page loads supply views and visits. One person may create several visits. Hourly totals are grouped by calendar date in Japan, including today. Rankings are limited to 100 entries per dimension. Referrers are ranked by visits and all other breakdowns use views. A blank referrer can mean direct traffic or a missing referrer. Dates before `trackingSince` are marked as unmeasured. Longer reports combine disjoint windows of at most seven calendar days to limit the effect of adaptive sampling. The server uses the top 100 entries per window per ranking, so a low-volume entry can be omitted.

The visible page refreshes every five minutes and when it regains visibility. The server reuses a successful response for 15 seconds. If a refresh fails temporarily it can show the last successful result from memory for the same time range and calendar date with a warning. Restarting the server clears the cache.

Revoke access under [Cloudflare API Tokens](https://dash.cloudflare.com/profile/api-tokens). Remove the matching “OfferFlow Web Analytics” item from Keychain Access and restart the local server to clear its cache. To rotate, reconnect with the replacement token after revocation.
