/**
 * Partner events that are always featured on the home page: HeartBeats
 * (a SoulFlow collaborator) and Cosmic Mass. Matched on the name,
 * description or organiser contact so manually submitted and imported
 * listings are both covered.
 */
const PARTNER_TERMS = [/heart\s?-?\s?beats/i, /heartbeatslive/i, /cosmic\s+mass/i];

export const isPartnerFeatured = (event: {
  event_name: string;
  description?: string | null;
  organizer_contact?: string | null;
}): boolean =>
  PARTNER_TERMS.some((re) =>
    [event.event_name, event.description, event.organizer_contact].some((t) => t && re.test(t)),
  );
