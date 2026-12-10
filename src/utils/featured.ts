import { getBaseEventId } from './event-utils';

/**
 * Events that are always featured on the home page: partner events
 * HeartBeats (a SoulFlow collaborator) and Cosmic Mass, plus Piano by
 * Heart (Daniele's own event). Matched on the name, description or
 * organiser contact so manually submitted and imported listings are
 * both covered.
 */
const FEATURED_TERMS = [/heart\s?-?\s?beats/i, /heartbeatslive/i, /cosmic\s+mass/i, /piano\s+by\s+heart/i];

export const isFeaturedEvent = (event: {
  event_name: string;
  description?: string | null;
  organizer_contact?: string | null;
}): boolean =>
  FEATURED_TERMS.some((re) =>
    [event.event_name, event.description, event.organizer_contact].some((t) => t && re.test(t)),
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
