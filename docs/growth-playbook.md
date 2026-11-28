# SoulFlow growth playbook

SoulFlow already has supply: an event importer, recurring-event support, public event pages, a map, weekly Instagram slides and a link-in-bio page. The growth job is to build **one local daily habit**, not to add more national inventory.

## The loop

**Chosen beachhead: Melbourne.** Until that local habit is working, treat the other city guides as secondary.

1. Let the daily email show everything on today in Melbourne (up to 10 events, with a website link if there are more). No manual curation needed.
2. Publish a carousel and Stories with direct event links.
3. Ask every featured host to share the event page or a post.
4. Capture email addresses for the next daily guide.
5. Repeat every morning at 9am (fully automated by GitHub Actions).
6. Review booking clicks, shares, repeat visitors and new host submissions.

## What is implemented in the app

- **City guides:** `/melbourne`, `/sydney`, `/brisbane`, `/perth`, `/adelaide`, `/hobart`, `/canberra`, `/darwin`.
- **Daily-picks signup:** homepage, every city guide, `/subscribe` and `/link`. Subscribers are stored in `newsletter_subscribers` through an RLS-protected insert.
- **Daily email:** GitHub Actions workflow `daily-kit-email.yml` sends "everything on today" at 9am Melbourne, entirely server-side (independent of any local machine). It queries approved VIC events for today, shows up to 10, and adds a "see more on the website" nudge when there are more. `scripts/send-daily-kit.mjs` also syncs new signups into Kit.
- **Admin subscriber list:** `/admin/panel?tab=newsletter` with city filters and CSV export.
- **Event share kit:** event pages and event dialogs can share, copy a tracked link, copy an attendee caption or copy an organiser promo caption.
- **UTM attribution:** shared links carry `utm_source`, `utm_medium`, `utm_campaign` and `utm_content`; page visits retain the source in analytics.
- **Conversion analytics:** event shares/link copies and newsletter signups appear in the Analytics tab and CSV export.
- **SEO:** city guides have local metadata and are included in `public/sitemap.xml`.

## Database setup

Apply `supabase/migrations/20261127013236_weekly_picks_subscribers.sql` before deploying the signup UI. It creates the subscriber table, a validated anonymous insert policy, an admin-only read policy and the supporting index. (The filename keeps its original name; the feature is now the daily guide.)

The signup uses a direct PostgREST insert with `return=minimal`. RLS validates and normalises the email, city and source; browser clients cannot read or modify subscriber rows. The daily GitHub Actions run syncs new signups into Kit and sends the guide automatically. The admin list at `/admin/panel?tab=newsletter` still supports CSV export if you need to import into another email platform.

## First 30 days

### Week 1 — set up Melbourne

- Melbourne is the beachhead; use the `/melbourne` guide as the primary destination.
- Contact 15 Melbourne venues or organisers personally.
- Confirm today's events render with descriptions and booking links (the email is automatic).
- Publish the first carousel and Stories.

### Week 2 — activate hosts

- Ask each featured host to share the event page.
- Use the event page's **Share kit → Copy organiser promo** action.
- Follow up with the seven existing outside submitters for referrals.
- Add the city guide link to your own social profiles.

### Week 3 — start the email habit

- Put the city guide link in Stories and the Instagram bio.
- The daily 9am email is already automated; verify the first scheduled run in `docs/send-status.json` and Kit.
- Keep the email useful: everything on today, up to 10 events with direct booking links and a link to the full list on the website.

### Week 4 — review and double down

- Check `/admin/panel?tab=analytics` for booking clicks, shares and signups.
- Check `/admin/panel?tab=newsletter` for subscriber growth by city.
- Personally thank new subscribers and ask what they want to see more of.
- Invest more attention in the two or three hosts sending the most people.

## Outreach templates

### Venue / organiser

> Hey [name] — we've listed [event] on SoulFlow, our free guide to conscious events in [city]. Here's the page: [tracked link]. We send a daily email with everything on today in [city]. If you share the post or page with your audience, we'll include your next event in the next guide too.

### Daily social caption

> Everything soulful in [city] today ✨
>
> 1. [Event] — [time]
> 2. [Event] — [time]
> ...
>
> Full details and booking links are in our bio. Which one are you coming to?

### Host follow-up

> Thanks again for sharing [event]. We had [number] people open the listing and [number] click through to booking. Would you like us to include your next gathering in tomorrow's guide?

## Metrics that matter

Track weekly:

- Active email subscribers
- Event-detail views
- Booking/contact clicks
- Event shares and copied links
- Repeat visitors
- New host submissions
- Referrals from each partner

Pageviews are useful context, but the goal is **booking clicks and returning locals**.

## Avoid for now

- App-store launches
- National paid ads
- Paid featured listings before real traffic exists
- More importer sources before local demand is proven
- Heavy brand spend until the SoulFlow name/domain overlap is resolved
