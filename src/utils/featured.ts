import { getBaseEventId } from './event-utils';

/**
 * Events that are always featured on the home page: partner events
 * HeartBeats (a SoulFlow collaborator) and Cosmic Mass, Piano by Heart
 * (Daniele's own event), and Talks on Tuesdays (curated live-lecture series).
 * Matched on the name, description or organiser contact so manually submitted
 * and imported listings are both covered.
 */
const TALKS_ON_TUESDAYS_PATTERN = /talks\s*on\s*tuesdays?/i;
const FEATURED_TERMS = [
  /heart\s?-?\s?beats/i,
  /heartbeatslive/i,
  /cosmic\s+mass/i,
  /piano\s+by\s+heart/i,
  TALKS_ON_TUESDAYS_PATTERN,
];

/**
 * Talks on Tuesdays runs several talks a week across six cities. Featuring
 * every listing would put ~40 cards in the home carousel and bury the other
 * partners, so only the next five upcoming talks are featured.
 */
const TALKS_ON_TUESDAYS_FEATURED_LIMIT = 5;

/**
 * One-off featured listings (e.g. bought via Buy Me a Coffee), by base
 * event ID. Unlike the partner terms above these feature a single
 * listing only, so other events by the same organiser don't get in.
 * They drop out of the carousel automatically once the event passes,
 * because the caller only passes upcoming events.
 * - Cara Dinley (Embodied Abundance): Sound Bath 'Be Like Water', 2026-12-13
 */
const FEATURED_EVENT_IDS = new Set(['6bdb31b0-7ddb-444c-ac9a-48be7a388567']);

export const isFeaturedEvent = (event: {
  id?: string;
  event_name: string;
  description?: string | null;
  organizer_contact?: string | null;
}): boolean =>
  FEATURED_EVENT_IDS.has(getBaseEventId(event.id ?? '')) ||
  FEATURED_TERMS.some((re) =>
    [event.event_name, event.description, event.organizer_contact].some((t) => t && re.test(t)),
  );

export const isTalksOnTuesdaysEvent = (event: {
  event_name: string;
  description?: string | null;
  organizer_contact?: string | null;
}): boolean =>
  [event.event_name, event.description, event.organizer_contact].some(
    (t) => t && TALKS_ON_TUESDAYS_PATTERN.test(t),
  );

/** Name reduced to lowercase alphanumerics, so punctuation/emoji variants match. */
const normalisedName = (name: string): string =>
  name.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Collapse featured events to one card per listing. Two rules, first wins:
 * one card per recurring series (base UUID, so later instances don't repeat
 * the series), and one card per normalised name + date (so the same event
 * imported from two sources — e.g. Cosmic Mass via Humanitix and AllEvents —
 * doesn't appear twice in the carousel).
 */
export const dedupeFeaturedEvents = <T extends { id: string; event_name: string; event_date: string }>(
  events: T[],
): T[] => {
  const seenSeries = new Set<string>();
  const seenListings = new Set<string>();
  return events.filter((event) => {
    const base = getBaseEventId(event.id);
    const name = normalisedName(event.event_name);
    const listing = name ? `${name}|${event.event_date}` : null;
    if (seenSeries.has(base) || (listing && seenListings.has(listing))) return false;
    seenSeries.add(base);
    if (listing) seenListings.add(listing);
    return true;
  });
};

/**
 * Builds the home-page featured carousel from the full upcoming event list.
 * Expects events in chronological order, so the Talks on Tuesdays cap keeps
 * the next five upcoming talks rather than an arbitrary five.
 */
export const selectFeaturedEvents = <
  T extends {
    id: string;
    event_name: string;
    event_date: string;
    description?: string | null;
    organizer_contact?: string | null;
  },
>(events: T[]): T[] => {
  const featured = dedupeFeaturedEvents(events.filter((event) => isFeaturedEvent(event)));
  let talksCount = 0;
  return featured.filter((event) => {
    if (!isTalksOnTuesdaysEvent(event)) return true;
    talksCount += 1;
    return talksCount <= TALKS_ON_TUESDAYS_FEATURED_LIMIT;
  });
};
