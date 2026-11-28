# SoulFlow cheapest-free growth setup

## Decision

Use **Kit's free tier** for the daily Melbourne guide and a **free WhatsApp Channel** for discovery. Do not use paid WhatsApp APIs, unofficial gateways, or schedulers at this stage.

- Kit free: up to 10,000 subscribers, unlimited broadcasts.
- Supabase signups: already running; no extra infrastructure cost.
- WhatsApp Channel: free, manual posting only (no official API).

Keep the two audiences separate:

- **SoulFlow subscribers** come only from the site forms (`/`, `/melbourne`, `/link`).
- Do **not** import them into the personal Daniel Buatti Kit account. Create or use a dedicated SoulFlow Kit account/audience with the `soulconsciousevents@gmail.com` Gmail.

## Kit setup

**Status (27 Nov 2026):** dedicated SoulFlow Kit account created with `soulconsciousevents@gmail.com`, email confirmed, Creator trial cancelled and account downgraded to the **Free plan** (no card entered, no charge). Default sending time set to 9am Australia/Melbourne. Test subscriber `daniele.buatti@gmail.com` added and a real welcome broadcast was sent successfully; Gmail initially filed it in Spam, so it was marked **Report not spam** and is now in the Inbox. A reusable **“Melbourne Daily Picks”** email template has been saved in Kit (the old "Melbourne Weekly Picks" template is no longer used).

- **No em dashes** in any email subject or body. Use commas, full stops or plain hyphens instead.
- **No Kit branding or odd address** in the footer. The mailing address is set to `SoulFlow, Melbourne, VIC 3000, Australia`; the custom templates avoid the free Kit footer.
- Branded Kit-importable template: `docs/kit-email-template.html` (header wordmark, footer, `{{ content }}` and `{{ unsubscribe_url }}`). The live daily broadcast is built and sent by `scripts/send-daily-kit.mjs`: it takes **every approved VIC event happening today (Melbourne time)**, shows up to 10, and adds a "see more on the website" nudge when there are more. `send-status.json` records the last run. `scripts/build-daily-email.mjs` is an older review-only draft builder (five upcoming picks) and is no longer used for the live send.
- **From name:** `SoulFlow` with reply-to `soulconsciousevents@gmail.com`.

1. Sign in to Kit with `soulconsciousevents@gmail.com`.
2. Use the free plan. This is a dedicated SoulFlow audience, separate from the personal business.
3. Keep double opt-in in mind when importing: only import people who opted into SoulFlow.
4. Reusable template: **Melbourne Daily Picks**. The old "Melbourne Weekly Picks" template can be left in Kit but is not used.
5. The daily email is sent by **GitHub Actions** (`.github/workflows/daily-kit-email.yml`), entirely on GitHub's servers: independent of whether this Mac is on or asleep. It runs at 08:15 Melbourne (two UTC cron slots + a local-time guard to avoid a double send) and calls `node scripts/send-daily-kit.mjs`, which queues a Kit broadcast for 9am Melbourne. `KIT_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are encrypted repository secrets. A manual **Run workflow** sends immediately (`SEND_NOW=1`). The old OpenChamber task and Mac LaunchAgent were removed on 29 Nov after the agent task hung and missed a send.
6. Export subscribers from SoulFlow: `/admin/panel?tab=newsletter` → **Export CSV** → filter city = Melbourne.
7. Import only people who explicitly opted into SoulFlow daily picks. Never import purchased or scraped lists.

**Signup path verified 28 Nov 2026:** an anonymous insert through PostgREST with `Prefer: return=minimal` returns 201 and persists the row (the form uses exactly that call). `Prefer: return=representation` would return 401 by design, since anon has no SELECT grant. Website signups flow into Kit on the next daily send via `syncSubscribers()`; the first real signup was synced and received the 9am email on 29 Nov.

**Verified 29 Nov 2026:** the GitHub Actions path was tested with no `.env` on disk, using only repository secrets as environment variables. `scripts/lib/env.mjs` now lets real environment variables override `.env`, so the same script runs locally and in CI. `KIT_API_KEY` is stored as an encrypted GitHub repository secret (never in the repo).

## WhatsApp Channel setup

1. In the SoulFlow-dedicated Chrome profile, create a **SoulFlow Melbourne** WhatsApp Channel.
2. Use the soulconsciousevents number/identity if available; do not mix it with your personal business number.
3. Post once a week manually: "Everything soulful in Melbourne today. Link: [soulflow link]".
4. Because you do not want this attached to your personal number, park this until a dedicated phone number is available. No paid gateway or personal-number automation.

## First test group

Ask 5 to 10 people (including yourself) to:

1. Open `https://soulflowau.vercel.app/melbourne`.
2. Sign up for daily picks with a Melbourne email.
3. Click one event and press the booking CTA.
4. Use the event page **Share kit → Copy organiser promo** and send it back to you.

Then check `/admin/panel?tab=analytics` for booking clicks, shares/link copies and newsletter signups, and `/admin/panel?tab=newsletter` for the test subscribers.

## Review loop

After one week:

- Did anyone click through to booking?
- Did any host share their event?
- How many of the test group opened the guide and signed up?
- Only then consider expanding to another city or paid delivery.
