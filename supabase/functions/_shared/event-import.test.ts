// Run with: deno test supabase/functions/_shared/event-import.test.ts
import assert from 'node:assert/strict';
import { approvalFor, classifyEventType, detectState, eventIdentityKey, eventUrlsFromSitemap, eventsFromHtml, eventsFromIcs, extendTruncatedDescription, extractJsonLdNodes, findEventLinks, findPaginationLinks, isoToLocalParts, jsonLdListUrls, looksLikeEventPath, nextOccurrenceOnOrAfter, normalizeUrl, orderSitemapsByLikelihood, parseSitemap, priceFromOffers, robotsAllows, scoreRelevance, sitemapsFromRobots, splitListingEvents } from './event-import.ts';

const OPTS = { today: '2026-10-05', maxDate: '2027-10-05' };

const humanitixPage = `<!doctype html><html><head>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Event",
 "name":"Full Moon Crystal Bowl Sound Bath &amp; Cacao",
 "startDate":"2026-10-12T19:00:00+11:00","endDate":"2026-10-12T20:30:00+11:00",
 "eventAttendanceMode":"https://schema.org/OfflineEventAttendanceMode",
 "location":{"@type":"Place","name":"The Yoga Space","address":{"@type":"PostalAddress","streetAddress":"123 Smith St","addressLocality":"Fitzroy","addressRegion":"VIC","postalCode":"3065","addressCountry":"AU"}},
 "image":["https://images.humanitix.com/abc.jpg"],
 "description":"<p>Drift into deep rest.</p><p>Bring a blanket.</p>",
 "offers":[{"@type":"Offer","price":"45.00","priceCurrency":"AUD","url":"https://events.humanitix.com/full-moon-sound-bath/tickets"},{"@type":"Offer","price":"35","priceCurrency":"AUD"}],
 "organizer":{"@type":"Organization","name":"Maya Lin"}}</script>
</head><body></body></html>`;

Deno.test('maps a ticketing page JSON-LD event', () => {
  const { events } = eventsFromHtml(humanitixPage, 'https://events.humanitix.com/full-moon-sound-bath', OPTS);
  assert.equal(events.length, 1);
  const e = events[0];
  assert.equal(e.event_name, 'Full Moon Crystal Bowl Sound Bath & Cacao');
  assert.equal(e.event_date, '2026-10-12');
  assert.equal(e.end_date, null);
  assert.equal(e.event_time, '7:00pm – 8:30pm');
  assert.equal(e.place_name, 'The Yoga Space');
  assert.equal(e.full_address, '123 Smith St, Fitzroy, VIC 3065, AU');
  assert.equal(e.geographical_state, 'VIC');
  assert.equal(e.price, '$35–$45');
  assert.equal(e.ticket_link, 'https://events.humanitix.com/full-moon-sound-bath/tickets');
  assert.equal(e.organizer_contact, 'Maya Lin (via Humanitix)');
  assert.equal(e.event_type, 'Sound Bath');
  assert.equal(e.image_url, 'https://images.humanitix.com/abc.jpg');
  assert.equal(e.description, 'Drift into deep rest.\nBring a blanket.');
  assert.equal(e.external_id, 'events.humanitix.com/full-moon-sound-bath/tickets');
});

const LISTING_URL = 'https://www.eventbrite.com.au/d/australia--melbourne/wellness/';
const GROOV3_URL = 'https://www.eventbrite.com.au/e/groov3-open-level-tickets-2001154396670';

// What a city listing embeds: the date, but no time.
const listingSummary = `<html><head><script type="application/ld+json">
{"@context":"https://schema.org","@type":"EducationEvent","name":"GROOV3 Open level",
 "startDate":"2026-10-07","url":"${GROOV3_URL}",
 "location":{"@type":"Place","name":"Studio Take Care"}}
</script></head><body></body></html>`;

// What the detail page it points at carries: same event, plus the time.
const eventbriteDetail = `<html><head><script type="application/ld+json">
{"@context":"https://schema.org","@type":"EducationEvent",
 "name":"GROOV3 Open level: Wednesdays in Brunswick",
 "startDate":"2026-10-07T18:30:00+11:00","endDate":"2026-10-07T19:30:00+11:00",
 "url":"${GROOV3_URL}",
 "location":{"@type":"Place","name":"Studio Take Care","address":{"@type":"PostalAddress","streetAddress":"1 Pitt St","addressLocality":"Brunswick","addressRegion":"VIC","postalCode":"3056","addressCountry":"AU"}}}
</script></head><body></body></html>`;

Deno.test('reads the time from an Eventbrite detail page whose type is EducationEvent', () => {
  // Eventbrite does not use a bare "Event" node, so anything matching the type
  // exactly -- the old backfill did -- silently skipped every one of them.
  const { events } = eventsFromHtml(eventbriteDetail, GROOV3_URL, OPTS);
  assert.equal(events.length, 1);
  assert.equal(events[0].event_date, '2026-10-07');
  assert.equal(events[0].event_time, '6:30pm – 7:30pm');
});

Deno.test('a listing summary with no time defers to the page that has one', () => {
  const { events } = eventsFromHtml(listingSummary, LISTING_URL, OPTS);
  assert.equal(events.length, 1);
  assert.equal(events[0].event_time, null);

  const { keep, deferred } = splitListingEvents(events, LISTING_URL);
  assert.deepEqual(keep, []);
  assert.deepEqual(deferred, [GROOV3_URL]);
});

Deno.test('a listing summary that already has a time is kept, not deferred', () => {
  const { events } = eventsFromHtml(eventbriteDetail, LISTING_URL, OPTS);
  const { keep, deferred } = splitListingEvents(events, LISTING_URL);
  assert.equal(keep.length, 1);
  assert.deepEqual(deferred, []);
});

Deno.test('a time-less event that links only to its own page is kept', () => {
  const selfPage = `<html><head><script type="application/ld+json">
  {"@context":"https://schema.org","@type":"Event","name":"Mystery Gathering",
   "startDate":"2026-10-07","location":{"@type":"Place","name":"The Hall"}}
  </script></head><body></body></html>`;
  const url = 'https://example.com.au/events/mystery-gathering';
  const { events } = eventsFromHtml(selfPage, url, OPTS);
  assert.equal(events.length, 1);
  assert.equal(events[0].event_time, null);
  const { keep, deferred } = splitListingEvents(events, url);
  assert.equal(keep.length, 1);
  assert.deepEqual(deferred, []);
});

const organiserPage = `<html><head><script type="application/ld+json">
[{"@context":"https://schema.org","@type":"ItemList","itemListElement":[
  {"@type":"ListItem","position":1,"item":{"@type":"Event","name":"Ecstatic Dance Journey","startDate":"2026-10-11T10:00:00+11:00","endDate":"2026-10-11T12:30:00+11:00","url":"https://www.eventbrite.com.au/e/ecstatic-dance-journey-tickets-111","location":{"@type":"Place","name":"Abbotsford Convent","address":"1 St Heliers St, Abbotsford VIC 3067"},"offers":{"@type":"AggregateOffer","lowPrice":"25","highPrice":"30"}}},
  {"@type":"ListItem","position":2,"item":{"@type":"Event","name":"Old Gathering","startDate":"2026-09-01T10:00:00+10:00","location":{"@type":"Place","name":"Hall"}}},
  {"@type":"ListItem","position":3,"item":{"@type":"MusicEvent","name":"London Kirtan","startDate":"2026-11-01T19:00:00Z","location":{"@type":"Place","name":"Hall","address":{"@type":"PostalAddress","addressLocality":"London","addressCountry":"GB"}}}},
  {"@type":"ListItem","position":4,"url":"https://www.eventbrite.com.au/e/breathwork-tickets-222"}
]}]</script></head><body>
<a href="https://www.eventbrite.com.au/e/breathwork-tickets-222?aff=ebdsoporgprofile">Breathwork</a>
<a href="https://www.eventbrite.com.au/e/ecstatic-dance-journey-tickets-111">Dance</a>
<a href="https://www.eventbrite.com.au/o/some-organiser-123">Organiser</a>
<a href="/help">Help</a>
</body></html>`;

Deno.test('reads events listed on an organiser page and skips past or overseas ones', () => {
  const url = 'https://www.eventbrite.com.au/o/some-organiser-123';
  const { events, skipped } = eventsFromHtml(organiserPage, url, OPTS);
  assert.deepEqual(events.map((e) => e.event_name), ['Ecstatic Dance Journey']);
  assert.equal(events[0].price, '$25–$30');
  assert.equal(events[0].geographical_state, 'VIC');
  assert.equal(events[0].event_type, 'Music');
  assert.equal(skipped.past, 1);
  assert.equal(skipped['not-australian'], 1);

  const links = findEventLinks(organiserPage, url);
  assert.deepEqual(links, [
    'https://www.eventbrite.com.au/e/breathwork-tickets-222',
    'https://www.eventbrite.com.au/e/ecstatic-dance-journey-tickets-111',
  ]);
  assert.deepEqual(jsonLdListUrls(extractJsonLdNodes(organiserPage), url), ['https://www.eventbrite.com.au/e/breathwork-tickets-222']);
});

const venuePage = `<html><body>
<a href="https://venue.example.com.au/event/kirtan-circle/">Kirtan</a>
<a href="/event/foraging-walk/?utm_source=x">Foraging</a>
<a href="/events/category/music/">Music category</a>
<a href="/events/">All events</a>
<a href="https://megatix.com.au/events/sunset-sound-journey">Sound journey</a>
<a href="https://other.example.com/event/elsewhere/">Elsewhere</a>
</body></html>`;

Deno.test('finds event links on a venue listing page', () => {
  assert.deepEqual(findEventLinks(venuePage, 'https://venue.example.com.au/events/'), [
    'https://venue.example.com.au/event/kirtan-circle/',
    'https://venue.example.com.au/event/foraging-walk/',
    'https://megatix.com.au/events/sunset-sound-journey',
  ]);
});

Deno.test('converts UTC timestamps into Australian local time', () => {
  // 08:00Z on 12 Oct is 7pm in Sydney (AEDT, UTC+11).
  assert.deepEqual(isoToLocalParts('2026-10-12T08:00:00Z'), { date: '2026-10-12', time: '19:00' });
  // ...and 6pm in Brisbane, which has no daylight saving.
  assert.deepEqual(isoToLocalParts('2026-10-12T08:00:00Z', 'Australia/Brisbane'), { date: '2026-10-12', time: '18:00' });
  assert.deepEqual(isoToLocalParts('2026-10-12'), { date: '2026-10-12', time: null });
  assert.equal(isoToLocalParts('not a date'), null);
});

const ics = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'X-WR-TIMEZONE:Australia/Melbourne',
  'BEGIN:VEVENT',
  'UID:abc-123@google.com',
  'DTSTART;TZID=Australia/Melbourne:20261014T183000',
  'DTEND;TZID=Australia/Melbourne:20261014T200000',
  'RRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=20261231T000000Z',
  'SUMMARY:Breathwork Circle\\, Northcote',
  'LOCATION:Northcote Town Hall\\, 189 High St\\, Northcote VIC 3070',
  'DESCRIPTION:A gentle guided breathwork session.\\nBook: https://events.humanitix.com/breath',
  ' work-circle',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:allday-1',
  'DTSTART;VALUE=DATE:20261024',
  'DTEND;VALUE=DATE:20261026',
  'SUMMARY:Weekend Retreat',
  'LOCATION:Daylesford',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:utc-1',
  'DTSTART:20261020T083000Z',
  'SUMMARY:Sound Healing',
  'URL:https://example.com/sound',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:past-1',
  'DTSTART:20260101T090000Z',
  'SUMMARY:Old thing',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:cancel-1',
  'DTSTART:20261101T090000Z',
  'STATUS:CANCELLED',
  'SUMMARY:Cancelled thing',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:abc-123@google.com',
  'RECURRENCE-ID;TZID=Australia/Melbourne:20261028T183000',
  'DTSTART;TZID=Australia/Melbourne:20261028T190000',
  'SUMMARY:Breathwork Circle (moved)',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

Deno.test('parses a calendar feed', () => {
  const { events, skipped } = eventsFromIcs(ics, 'https://calendar.example.com/feed.ics', OPTS);
  assert.deepEqual(events.map((e) => e.event_name), ['Breathwork Circle, Northcote', 'Weekend Retreat', 'Sound Healing']);

  const [circle, retreat, sound] = events;
  assert.equal(circle.event_date, '2026-10-14');
  assert.equal(circle.event_time, '6:30pm – 8:00pm');
  assert.equal(circle.recurring_pattern, 'FORTNIGHTLY');
  assert.equal(circle.recurring_end_date, '2026-12-31');
  assert.equal(circle.place_name, 'Northcote Town Hall');
  assert.equal(circle.geographical_state, 'VIC');
  assert.equal(circle.ticket_link, 'https://events.humanitix.com/breathwork-circle');
  assert.equal(circle.event_type, 'Meditation');
  assert.equal(circle.external_id, 'abc-123@google.com');

  assert.equal(retreat.event_date, '2026-10-24');
  assert.equal(retreat.end_date, '2026-10-25');
  assert.equal(retreat.event_time, null);
  assert.equal(retreat.event_type, 'Community Gathering');

  // 08:30Z is 7:30pm in Melbourne (the calendar's zone).
  assert.equal(sound.event_time, '7:30pm');
  assert.equal(sound.ticket_link, 'https://example.com/sound');

  assert.equal(skipped.past, 1);
  assert.equal(skipped.invalid, 1);
});

Deno.test('detects states from names, abbreviations and postcodes', () => {
  assert.equal(detectState('Victoria'), 'VIC');
  assert.equal(detectState('12 Jonson St, Byron Bay 2481'), 'NSW');
  assert.equal(detectState('Canberra 2601'), 'ACT');
  assert.equal(detectState('Darwin 0800'), 'NT');
  assert.equal(detectState('South Australia'), 'SA');
  assert.equal(detectState('Somewhere'), null);
});

Deno.test('formats prices', () => {
  assert.equal(priceFromOffers([{ price: '0' }]), 'Free');
  assert.equal(priceFromOffers({ price: 20.5 }), '$20.50');
  assert.equal(priceFromOffers(undefined), null);
});

Deno.test('classifies event types', () => {
  assert.equal(classifyEventType('Gong bath under the stars'), 'Sound Bath');
  assert.equal(classifyEventType('Poetry open mic night'), 'Open Mic');
  assert.equal(classifyEventType('Intro to pottery class'), 'Workshop');
  assert.equal(classifyEventType('Something else entirely'), 'Other');
});

Deno.test('normalises URLs for duplicate detection', () => {
  assert.equal(normalizeUrl('https://WWW.Eventbrite.com.au/e/x-tickets-1/?aff=1#top'), 'eventbrite.com.au/e/x-tickets-1');
  assert.equal(normalizeUrl('mailto:hi@example.com'), null);
});

Deno.test('identity key catches the same event with two booking URLs', () => {
  const a = eventIdentityKey('Loba Soma ~ Women’s Circle', '2026-11-29', '527 Sydney Rd');
  const b = eventIdentityKey('  loba soma ~ women’s circle  ', '2026-11-29', '527 SYDNEY RD');
  assert.equal(a, b);
  assert.equal(eventIdentityKey('Different name', '2026-11-29', '527 Sydney Rd') === a, false);
  assert.equal(eventIdentityKey('Loba Soma', '2026-11-30', '527 Sydney Rd') === eventIdentityKey('Loba Soma', '2026-11-29', '527 Sydney Rd'), false);
  assert.equal(eventIdentityKey(null, '2026-11-29', null), null);
});

Deno.test('respects robots.txt', () => {
  const robots = 'User-agent: *\nDisallow: /private\nAllow: /private/events\n\nUser-agent: BadBot\nDisallow: /';
  assert.equal(robotsAllows(robots, '/events/x'), true);
  assert.equal(robotsAllows(robots, '/private/x'), false);
  assert.equal(robotsAllows(robots, '/private/events/x'), true);
  assert.equal(robotsAllows('User-agent: *\nDisallow: /', '/anything'), false);
  assert.equal(robotsAllows('', '/anything'), true);
});

Deno.test('moves long-running recurring series to their next occurrence', () => {
  assert.equal(nextOccurrenceOnOrAfter('2026-09-07', 'WEEKLY', '2026-10-05'), '2026-10-05');
  assert.equal(nextOccurrenceOnOrAfter('2026-09-08', 'WEEKLY', '2026-10-05'), '2026-10-06');
  assert.equal(nextOccurrenceOnOrAfter('2026-09-01', 'FORTNIGHTLY', '2026-10-05'), '2026-10-13');
  assert.equal(nextOccurrenceOnOrAfter('2026-01-31', 'MONTHLY', '2026-10-05'), '2026-10-31');
  assert.equal(nextOccurrenceOnOrAfter('2026-01-31', 'MONTHLY', '2026-11-05'), '2026-11-30');
  assert.equal(nextOccurrenceOnOrAfter('2026-12-01', 'DAILY', '2026-10-05'), '2026-12-01');

  const feed = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT', 'UID:w1', 'DTSTART;TZID=Australia/Melbourne:20260908T183000',
    'DTEND;TZID=Australia/Melbourne:20260908T200000', 'RRULE:FREQ=WEEKLY', 'SUMMARY:Weekly Breathwork', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:w2', 'DTSTART:20260101T090000Z', 'RRULE:FREQ=WEEKLY;UNTIL=20260301T000000Z', 'SUMMARY:Finished series', 'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const { events, skipped } = eventsFromIcs(feed, 'https://cal.example.com/x.ics', OPTS);
  assert.equal(events.length, 1);
  assert.equal(events[0].event_date, '2026-10-06');
  assert.equal(events[0].event_time, '6:30pm – 8:00pm');
  assert.equal(events[0].recurring_pattern, 'WEEKLY');
  assert.equal(skipped.past, 1);
});

// ---------------------------------------------------------------------------
// Site-agnostic discovery: sitemaps, pagination, unfamiliar URL shapes
// ---------------------------------------------------------------------------

Deno.test('recognises event paths on sites it has never seen', () => {
  for (const path of [
    '/events/morning-yoga',            // plain WordPress-ish
    '/classes/sound-bath',
    '/programs/retreat-2027',
    '/calendar/meditation-circle',
    '/event/1234',
    '/workshops/tibetan-buddhism-intro',
    '/whatson/guided-sit',             // hyphen-free variant
  ]) {
    assert.equal(looksLikeEventPath(path), true, `expected ${path} to match`);
  }
  // A bare section is a listing page, not an event.
  assert.equal(looksLikeEventPath('/whats-on'), false);
});

Deno.test('ignores faceted browse pages that hide a location slug first', () => {
  // Humanitix and similar sites nest filters under a location slug, so the
  // facet word is never the immediate parent. Matching the whole path prefix
  // would treat /events/<location>/foodanddrink as an event.
  assert.equal(looksLikeEventPath('/au/events/au--melbourne--3000/foodanddrink'), false);
  assert.equal(looksLikeEventPath('/au/events/au--melbourne--3000/trending--music'), false);
  assert.equal(looksLikeEventPath('/au/events/au--melbourne--3000/foryou'), false);
  // The location page itself is still a valid candidate.
  assert.equal(looksLikeEventPath('/au/events/au--vic--melbourne'), true);
});

Deno.test('ignores faceted, utility and non-event paths', () => {
  for (const path of [
    '/events/category/yoga',           // facet, not a single event
    '/events/tag/music',
    '/events/page/2',
    '/events/venue/123',
    '/events/search',
    '/about',
    '/shop',
    '/',
  ]) {
    assert.equal(looksLikeEventPath(path), false, `expected ${path} not to match`);
  }
});

Deno.test('finds event links on an unfamiliar venue site, skipping chrome', () => {
  const html = `<a href="/">Home</a>
    <a href="/events/guided-meditation-march">Guided Meditation</a>
    <a href="/events/sound-bath-intro">Sound Bath</a>
    <a href="/classes/yoga-flow">Yoga Flow</a>
    <a href="/news/new-studio">News</a>
    <a href="/donate">Donate</a>
    <a href="https://www.instagram.com/abbotsford">Instagram</a>
    <a href="/events?utm_source=facebook&x=1">Tracked link</a>`;
  const found = findEventLinks(html, 'https://abbotsfordconvent.org.au/whats-on');
  assert.deepEqual(found.map((u) => new URL(u).pathname), [
    '/events/guided-meditation-march',
    '/events/sound-bath-intro',
    '/classes/yoga-flow',
  ]);
  // The tracked duplicate collapses onto the same normalised URL, and a bare
  // "/events" section link is a listing rather than an event.
  assert.ok(!found.some((u) => u.includes('utm_source')));
  assert.ok(!found.some((u) => new URL(u).pathname === '/events'));
});

Deno.test('does not re-queue the listing page it is already on', () => {
  const pageUrl = 'https://mysite.com.au/au/events/au--melbourne--3000';
  const html = `<a href="/au/events/au--melbourne--3000">All Melbourne</a>
    <a href="/au/events/morning-yoga-12345">Morning Yoga</a>`;
  assert.deepEqual(findEventLinks(html, pageUrl), ['https://mysite.com.au/au/events/morning-yoga-12345']);
});

Deno.test('still follows known ticketing links pointing off-site', () => {
  const html = `<a href="https://events.humanitix.com/dreaming-big">Humanitix</a>
    <a href="https://www.eventbrite.com.au/e/some-event-tickets">Eventbrite</a>
    <a href="https://random-blog.example/post/1">Unrelated</a>`;
  const found = findEventLinks(html, 'https://mysite.com.au/events');
  assert.equal(found.length, 2);
});

Deno.test('picks up pagination links to walk past page one', () => {
  const html = `<a href="/whats-on?page=2">2</a>
    <a href="/whats-on">Home</a>
    <a href="/about">About</a>
    <a href="/whats-on?page=3" rel="next">Next</a>
    <a href="https://elsewhere.example/x">Elsewhere</a>`;
  const pages = findPaginationLinks(html, 'https://mysite.com.au/whats-on');
  assert.deepEqual(pages.map((u) => new URL(u).search), ['?page=2', '?page=3']);
  assert.ok(!pages.some((u) => u.includes('elsewhere')));
});

Deno.test('reads sitemap declarations out of robots.txt', () => {
  const robots = `User-agent: *\nAllow: /\nSitemap: https://mysite.com.au/sitemap.xml\n# comment\nSitemap: https://mysite.com.au/sitemaps/events.xml\n`;
  assert.deepEqual(sitemapsFromRobots(robots), [
    'https://mysite.com.au/sitemap.xml',
    'https://mysite.com.au/sitemaps/events.xml',
  ]);
});

Deno.test('parses a urlset sitemap and keeps its event pages', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://mysite.com.au/</loc></url>
  <url><loc>https://mysite.com.au/events/meditation-retreat?x=1</loc></url>
  <url><loc>https://mysite.com.au/events/yoga-teacher-training</loc></url>
  <url><loc>https://mysite.com.au/events/past/2024</loc></url>
  <url><loc>https://mysite.com.au/events/online</loc></url>
  <url><loc>https://other-site.com/events/somewhere-else</loc></url>
</urlset>`;
  const { urls, isIndex } = parseSitemap(xml);
  assert.equal(isIndex, false);
  assert.equal(urls.length, 6);
  const events = eventUrlsFromSitemap(urls, 'https://mysite.com.au/whats-on');
  // Archive and browse pages are dropped even though they sit under /events/.
  assert.deepEqual(events.map((u) => new URL(u).pathname), [
    '/events/meditation-retreat',
    '/events/yoga-teacher-training',
  ]);
});

Deno.test('spends a capped sitemap budget on the most event-like pages first', () => {
  const xml = `<urlset>
  <url><loc>https://mysite.com.au/events/yoga</loc></url>
  <url><loc>https://mysite.com.au/events/morning-yoga</loc></url>
  <url><loc>https://mysite.com.au/events/12345</loc></url>
</urlset>`;
  const { urls } = parseSitemap(xml);
  assert.deepEqual(
    eventUrlsFromSitemap(urls, 'https://mysite.com.au').map((u) => new URL(u).pathname),
    ['/events/12345', '/events/morning-yoga', '/events/yoga'],
  );
});

Deno.test('parses a sitemap index into its child sitemaps', () => {
  const xml = `<sitemapindex>
  <sitemap><loc>https://mysite.com.au/sitemaps/posts.xml</loc></sitemap>
  <sitemap><loc>https://mysite.com.au/sitemaps/events-1.xml</loc></sitemap>
</sitemapindex>`;
  const { urls, isIndex } = parseSitemap(xml);
  assert.equal(isIndex, true);
  assert.deepEqual(urls, [
    'https://mysite.com.au/sitemaps/posts.xml',
    'https://mysite.com.au/sitemaps/events-1.xml',
  ]);
});

Deno.test('reaches event sitemaps even when the index lists other maps first', () => {
  const urls = [
    'https://mysite.com.au/page-sitemap.xml',
    'https://mysite.com.au/tenant-sitemap.xml',
    'https://mysite.com.au/product-sitemap.xml',
    'https://mysite.com.au/event-sitemap.xml',
    'https://mysite.com.au/news-sitemap.xml',
  ];
  // With a budget of four sitemaps, "event" has to come first to be reachable.
  assert.deepEqual(orderSitemapsByLikelihood(urls).slice(0, 3), [
    'https://mysite.com.au/event-sitemap.xml',
    'https://mysite.com.au/page-sitemap.xml',
    'https://mysite.com.au/tenant-sitemap.xml',
  ]);
});

Deno.test('unescapes entities inside sitemap URLs', () => {
  const xml = `<urlset><url><loc>https://mysite.com.au/events/dawn&amp;dusk-retreat</loc></url></urlset>`;
  const { urls } = parseSitemap(xml);
  assert.deepEqual(urls, ['https://mysite.com.au/events/dawn&dusk-retreat']);
});

// Relevance scoring. The on-topic names are real events kept from a Melbourne
// ticketing-platform import that produced 97 off-topic rows out of 114; the
// off-topic ones are what that same import also produced.
Deno.test('keeps the real soul-conscious events from a noisy source', () => {
  const kept = [
    'Cosmic Mass: A Collective Vocal Experience',
    'MYTHIC MOVEMENT',
    'Sunday Soul Dance Creswick',
    'Movement and Meditation Session',
    'Curative Eurythmy Weekly Classes at MTS',
    'Calmer Community Monthly Yoga Flow',
    'The Joy Spiral: A Transformational Circle for Big-Hearted Women Who Care',
    'MECCAVERSITY: Power Pilates with KICSTUDIO',
    'Meditation Hour 2026',
    'Wellbeing Toolkit for Exam Success',
  ];
  for (const name of kept) {
    assert.equal(scoreRelevance(name), 'on-topic', `expected on-topic: ${name}`);
  }
});

Deno.test('flags the noise a city-wide listing is mostly made of', () => {
  const junk = [
    'Battle of the Bands - Heats',
    'Open Mic Comedy @ Newcastle Comedy Club',
    'Wildlife Photographer of the Year',
    'Exhibition tickets | Archibald Prize 2026',
    'M/FW 26: CULT STATUS RUNWAY - 6.30pm',
    '21st International Celiac Disease Symposium 2026- Patient Session',
    'Diabetes Expo 2026',
    'RIGGED: A Murder Mystery',
  ];
  for (const name of junk) {
    assert.equal(scoreRelevance(name), 'off-topic', `expected off-topic: ${name}`);
  }
});

Deno.test('reports unsure rather than guessing', () => {
  // No signal either way: the honest verdict, and the one that stays visible.
  assert.equal(scoreRelevance('Winter Solstice Potluck'), 'unsure');
  assert.equal(scoreRelevance(''), 'unsure');
  assert.equal(scoreRelevance(null, undefined), 'unsure');
});

Deno.test('unsure covers titles that simply give nothing away', () => {
  // Three events a human kept from that import. Nothing in the title says
  // whether they belong here, so guessing either way would be a lie.
  assert.equal(scoreRelevance('RELICS: A New World Rises - October'), 'unsure');
  assert.equal(scoreRelevance('VIVE BIEN - MELBOURNE'), 'unsure');
  assert.equal(scoreRelevance('The BIG Event: Health through a DIFFERENT lens'), 'unsure');
});

Deno.test('intention language rescues a community-framed listing', () => {
  // A real Humanitix listing whose only format words are "party" and "DJ", but
  // whose description is framed entirely around meaning and community. The
  // intention terms are checked first, so this stays visible in the inbox.
  const blurb = [
    'building our community based on the meaningful, the magical and everything inbetween',
    'we are having a freeeee party to celebrate!',
    'a welcome drink (nonalcoholic), snacks, a panel talk and a DJ playing',
  ].join(' ');
  assert.equal(scoreRelevance('Wildly Human Podcast Launch Party', blurb), 'on-topic');
});

Deno.test('an on-topic signal wins when an event looks like both', () => {
  // A sound bath inside a festival is still a sound bath.
  assert.equal(scoreRelevance('Sunrise Sound Bath at Earth Frequency Festival'), 'on-topic');
});

Deno.test('mindful on its own is not enough to publish', () => {
  // "Mindful" has become decorative language on craft and fitness classes.
  // Demote those to the review queue without rejecting them.
  assert.equal(scoreRelevance('Mindful Pottery Class for Beginners'), 'unsure');
  assert.equal(scoreRelevance('Mindful Calligraphy Workshop for Beginners'), 'unsure');
});

Deno.test('mindful alongside a real practice still publishes', () => {
  assert.equal(scoreRelevance('Mindful Movement and Sound Bath'), 'on-topic');
});

Deno.test('relevance reads the description, not just the title', () => {
  assert.equal(scoreRelevance('Community evening', 'A guided breathwork session with gongs.'), 'on-topic');
  assert.equal(scoreRelevance('Main Stage', 'Three live bands performing. A DJ set closes the night.'), 'off-topic');
});

Deno.test('trusted partner organisers always publish', () => {
  // HeartBeats events must go live even when live-music/DJ wording would
  // otherwise score off-topic, wherever the name appears.
  assert.equal(approvalFor(scoreRelevance('HeartBeats Live: DJ and live bands night')), 'approved');
  assert.equal(scoreRelevance('Cosmic Mass II', 'A collaboration between HeartBeats and Lala Witika.'), 'on-topic');
  assert.equal(scoreRelevance('Summer Gathering', null, 'heartbeatslive111@gmail.com'), 'on-topic');
  assert.equal(scoreRelevance('Heart Beats Drumming Circle'), 'on-topic');
  // A generic singular "heartbeat" is not the partner organiser.
  assert.notEqual(scoreRelevance('Heartbeat Drumming'), 'on-topic');
});

Deno.test('Talks on Tuesdays lectures publish despite the word lecture', () => {
  assert.equal(scoreRelevance('The Rise and Fall of Human-made Meat', 'A live lecture in a bar.', 'Talks on Tuesdays'), 'on-topic');
  assert.equal(approvalFor(scoreRelevance('When Science Isn’t Enough', null, 'Talks on Tuesdays')), 'approved');
});

Deno.test('imported events carry a relevance verdict', () => {
  const html = `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: 'Evening Sound Bath',
    startDate: '2026-10-20T19:00:00+10:00',
    location: { '@type': 'Place', address: { addressLocality: 'Fitzroy', addressRegion: 'VIC', addressCountry: 'AU' } },
  })}</script>`;
  const { events } = eventsFromHtml(html, 'https://example.org/events', OPTS);
  assert.equal(events.length, 1);
  assert.equal(events[0].import_relevance, 'on-topic');
});

Deno.test('recovers a description that JSON-LD truncated', () => {
  // Humanitix cuts schema.org descriptions at ~120 characters, which on Earth
  // Frequency sliced the text off just before "healing" and "intention" -- the
  // exact words relevance scoring reads.
  const stub =
    'Earth Frequency Festival is a music, arts, lifestyle and environmental festival. based in South-East Queensland, Australia.';
  const full =
    stub +
    ' with a strong focus on arts, education, healing and community spirit, focused on creativity, community, connection, intention and inspiration.';
  const page = `<html><body><div><h2>Description</h2><p>${full}</p></div></body></html>`;

  // The non-breaking space is what Humanitix actually writes in JSON-LD.
  const got = extendTruncatedDescription(page, stub.replace('lifestyle and', 'lifestyle\u00a0and'));
  assert.equal(got, full);
});

Deno.test('leaves a complete description alone', () => {
  const desc = "A field arrives where it shouldn't. A fluorescent office building becomes a sunburnt landscape.";
  const page = `<html><body><p>Some other paragraph entirely.</p></body></html>`;
  assert.equal(extendTruncatedDescription(page, desc), desc);
  // Idempotent: re-running over its own output must not grow it.
  assert.equal(extendTruncatedDescription(`<p>${desc}</p>`, desc), desc);
  assert.equal(extendTruncatedDescription('', desc), desc);
});

// Regression: <p[^>]*> also matches SVG <path>, and Humanitix pages carry a
// 16KB inline icon sprite. The truncated-description helper stayed green while
// eventsFromHtml was swallowing the whole page as the description.
Deno.test('a page of SVG icons does not become the description', () => {
  const title = 'Evoke Sounds // Lounge Room Sessions';
  const page = `<html><body>
    <svg><path d="M11.782 4.032a.575.575 0 1 0-.813-.814L7.5 6.687 4.032 10.156"/>
    <path d="M67.6084 91.1448C62.4393 96.1556 56.7955 95.3644 51 90.56"/></svg>
    <p>Unrelated copy.</p>
  </body></html>`;
  assert.equal(extendTruncatedDescription(page, title), title);
});

// JSON-LD whose only "description" is a copy of its own title has nothing to
// add. Storing it would print the title twice on the public page.
Deno.test('a description that is just the title is dropped', () => {
  const title = 'Evoke Sounds // Lounge Room Sessions (ft. AMIT BENITA)';
  const page = `<html><head><script type="application/ld+json">
    {"@type":"Event","name":"${title}","description":"${title}",
     "startDate":"2026-11-07T19:30:00+1100",
     "location":{"@type":"Place","name":"Evoke Sounds HQ",
       "address":{"@type":"PostalAddress","streetAddress":"10 Cantala Ave, Caulfield North VIC 3161"}},
     "offers":[{"@type":"Offer","price":55,"url":"https://events.humanitix.com/x/tickets"}]}
  </script></head><body>
    <svg><path d="M11.782 4.032a.575.575 0 1 0-.813-.814L7.5 6.687"/></svg>
    <p>Evoke Sounds' mission is to champion musicians at every stage.</p>
  </body></html>`;
  const { events } = eventsFromHtml(page, 'https://events.humanitix.com/evoke-sounds-lounge', OPTS);
  assert.equal(events.length, 1);
  assert.equal(events[0].description, null);
  // The rest of the record is still good, and AggregateOffer-first is tolerated.
  assert.equal(events[0].event_date, '2026-11-07');
  assert.equal(events[0].price, '$55');
  assert.match(events[0].ticket_link ?? '', /\/tickets$/);
});

// --- Auto-triage: on-topic publishes, unsure reviews, off-topic rejects ---
Deno.test('relevance maps onto an approval status', () => {
  assert.equal(approvalFor('on-topic'), 'approved');
  assert.equal(approvalFor('off-topic'), 'rejected');
  assert.equal(approvalFor('unsure'), 'pending');
  assert.equal(approvalFor(null), 'pending');
  assert.equal(approvalFor(undefined), 'pending');
});

// --- TryBooking: all three real URL shapes must be followable ---
Deno.test('TryBooking event links are recognised', () => {
  const page = `<html><body>
    <a href="https://www.trybooking.com/events/landing/1516040">a</a>
    <a href="https://www.trybooking.com/au/event/1631234">b</a>
    <a href="https://www.trybooking.com/uk/events/landing/100755">c</a>
    <a href="https://book.trybooking.com/event/88771">d</a>
    <a href="https://www.trybooking.com/eventlist/noosayogafestival">not an event</a>
    <a href="https://www.trybooking.com/about">about</a>
  </body></html>`;
  const found = findEventLinks(page, 'https://www.trybooking.com/au/event/999');
  assert.ok(found.some((u) => u.includes('/events/landing/1516040')), 'landing shape');
  assert.ok(found.some((u) => u.includes('/au/event/1631234')), 'country/event shape');
  assert.ok(found.some((u) => u.includes('/uk/events/landing/100755')), 'country landing shape');
  assert.ok(found.some((u) => u.includes('book.trybooking.com/event/88771')), 'book subdomain');
  assert.ok(!found.some((u) => u.includes('eventlist')), 'organiser listing is not an event');
  assert.ok(!found.some((u) => u.includes('/about')), 'bare word paths stay out');
});

// --- Discovery: one broad listing fans out without hand-picked links ---
Deno.test('an Eventbrite category listing yields event links', () => {
  const page = `<html><body>
    <a href="https://www.eventbrite.com.au/e/sound-bath-tickets-1?aff=ebdssbdestsearch">s1</a>
    <a href="https://www.eventbrite.com.au/e/morning-yoga-tickets-2?aff=ebdssbdestsearch">s2</a>
    <link rel="next" href="?page=2">
  </body></html>`;
  const found = findEventLinks(page, 'https://www.eventbrite.com.au/d/australia--melbourne/wellness/');
  assert.equal(found.length, 2);
  assert.ok(!found.some((u) => u.includes('aff=')), 'tracking params stripped so dedupe holds');
  assert.match(found[0], /\/e\//);
});

// --- Humanitix organiser pages: host links must not be mistaken for events ---
Deno.test('a Humanitix host page exposes its events, not itself', () => {
  const page = `<html><body>
    <a href="https://events.humanitix.com/host/evoke-sounds">the host</a>
    <a href="https://events.humanitix.com/evoke-sounds-lounge-room-sessions-vol-17?hxchl=hex-pfl">vol 17</a>
    <a href="https://events.humanitix.com/music-flows-x-evoke-sounds-songwriting-retreat?hxchl=hex-pfl">retreat</a>
  </body></html>`;
  const found = findEventLinks(page, 'https://events.humanitix.com/host/evoke-sounds');
  assert.equal(found.length, 2, 'the two real events, not the host page');
  assert.ok(found.every((u) => !u.includes('hxchl')), 'Humanitix channel param stripped');
  assert.ok(found.every((u) => u.includes('events.humanitix.com/')), 'ticketing links win outright');
});

// Eventbrite composes streetAddress itself; appending locality and region again
// printed the address twice on the card and fed it doubled to the geocoder.
Deno.test('a pre-composed street address is not repeated', () => {
  const page = `<html><head><script type="application/ld+json">
  {"@type":"Event","name":"Rethinking High Performance","startDate":"2026-10-22T12:00:00+11:00",
   "location":{"@type":"Place","name":"Hub Church Street","address":{"@type":"PostalAddress",
   "streetAddress":"459 Church Street, #Level 4, Richmond, VIC 3121","addressLocality":"Richmond",
   "addressRegion":"VIC","postalCode":"3121","addressCountry":"AU"}},
   "offers":[{"@type":"AggregateOffer","lowPrice":"0","highPrice":"0","url":"https://www.eventbrite.com.au/e/x"}]}
  </script></head><body></body></html>`;
  const { events } = eventsFromHtml(page, 'https://www.eventbrite.com.au/e/x', OPTS);
  assert.equal(events[0].full_address, '459 Church Street, #Level 4, Richmond, VIC 3121, AU');
});

// ...and a locality must still survive when it is genuinely separate.
Deno.test('separate address parts are still joined', () => {
  const page = `<html><head><script type="application/ld+json">
  {"@type":"Event","name":"Sound Bath","startDate":"2026-11-12T12:00:00+11:00",
   "location":{"@type":"Place","name":"The Yoga Space","address":{"@type":"PostalAddress",
   "streetAddress":"123 Smith St","addressLocality":"Fitzroy","addressRegion":"VIC",
   "postalCode":"3065","addressCountry":"AU"}},
   "offers":[{"@type":"Offer","price":45,"url":"https://events.humanitix.com/x/tickets"}]}
  </script></head><body></body></html>`;
  const { events } = eventsFromHtml(page, 'https://events.humanitix.com/x', OPTS);
  assert.equal(events[0].full_address, '123 Smith St, Fitzroy, VIC 3065, AU');
});
