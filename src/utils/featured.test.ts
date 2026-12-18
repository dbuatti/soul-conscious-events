import { describe, expect, it } from 'vitest';
import { dedupeFeaturedEvents, isFeaturedEvent, selectFeaturedEvents } from './featured';

describe('isFeaturedEvent', () => {
  it('matches HeartBeats, Cosmic Mass and Piano by Heart listings', () => {
    expect(isFeaturedEvent({ event_name: "HeartBeats 'A Sound Life Edition'", description: null, organizer_contact: null })).toBe(true);
    expect(isFeaturedEvent({ event_name: 'Cosmic Mass II: A Collective Vocal Experience', description: null, organizer_contact: null })).toBe(true);
    expect(isFeaturedEvent({ event_name: 'Piano by Heart', description: null, organizer_contact: null })).toBe(true);
    expect(isFeaturedEvent({ event_name: 'Summer Gathering', description: 'A collaboration between HeartBeats and Lala Witika', organizer_contact: null })).toBe(true);
    expect(isFeaturedEvent({ event_name: 'Summer Gathering', description: null, organizer_contact: 'heartbeatslive111@gmail.com' })).toBe(true);
  });

  it('matches Talks on Tuesdays listings', () => {
    expect(isFeaturedEvent({ event_name: 'The Rise and Fall of Human-made Meat', description: 'Talks on Tuesdays: Real lectures in your favourite venues.', organizer_contact: null })).toBe(true);
    expect(isFeaturedEvent({ event_name: 'Decoding the Social Brain', description: null, organizer_contact: 'Talks on Tuesdays' })).toBe(true);
  });

  it('features the one-off Buy Me a Coffee listing by event ID only', () => {
    const cara13Dec = { id: '6bdb31b0-7ddb-444c-ac9a-48be7a388567', event_name: "Sound Bath: 'Be Like Water'", description: null, organizer_contact: '@embodied_abundance_with_cara ' };
    expect(isFeaturedEvent(cara13Dec)).toBe(true);
    // Recurring-instance synthetic IDs resolve to the same base listing.
    expect(isFeaturedEvent({ ...cara13Dec, id: '6bdb31b0-7ddb-444c-ac9a-48be7a388567-20261213' })).toBe(true);
    // Her other listing (same name/organiser, different ID) is not featured.
    expect(isFeaturedEvent({ ...cara13Dec, id: '0d1100f5-78d6-4983-a747-950b98e4d506' })).toBe(false);
    expect(isFeaturedEvent({ event_name: "Sound Bath: 'Be Like Water'", description: null, organizer_contact: '@embodied_abundance_with_cara ' })).toBe(false);
  });

  it('ignores unrelated events and generic heartbeat or piano wording', () => {
    expect(isFeaturedEvent({ event_name: 'Sunrise Yoga', description: '_gentle flow_', organizer_contact: 'Studio' })).toBe(false);
    expect(isFeaturedEvent({ event_name: 'Heartbeat Drumming Circle', description: null, organizer_contact: null })).toBe(false);
    expect(isFeaturedEvent({ event_name: 'Piano Relaxation Concert', description: 'A sound and somatic experience', organizer_contact: 'Studio' })).toBe(false);
  });
});

describe('dedupeFeaturedEvents', () => {
  const cosmicHumanitix = { id: '158f7e8c-dd49-48d8-bb42-9ace83d9cc73', event_name: 'Cosmic Mass II: A Collective Vocal Experience 💫', event_date: '2026-12-11' };
  const cosmicAllEvents = { id: '43c38b28-cdf6-4a5d-a395-2f36cbf891ea', event_name: 'Cosmic Mass II - A Collective Vocal Experience', event_date: '2026-12-11' };

  it('collapses the same event imported from two sources on the same date', () => {
    expect(dedupeFeaturedEvents([cosmicHumanitix, cosmicAllEvents])).toEqual([cosmicHumanitix]);
  });

  it('keeps same-named events on different dates', () => {
    const later = { ...cosmicAllEvents, event_date: '2027-01-11' };
    expect(dedupeFeaturedEvents([cosmicHumanitix, later])).toEqual([cosmicHumanitix, later]);
  });

  it('keeps one card per recurring series', () => {
    const base = { id: 'a274d15c-bd0e-4290-9108-017915c9e37b', event_name: 'Piano by Heart', event_date: '2026-11-14' };
    const instance = { ...base, id: 'a274d15c-bd0e-4290-9108-017915c9e37b-20261214', event_date: '2026-12-14' };
    expect(dedupeFeaturedEvents([base, instance])).toEqual([base]);
  });

  it('keeps distinct featured events', () => {
    const piano = { id: 'b274d15c-bd0e-4290-9108-017915c9e37b', event_name: 'Piano by Heart', event_date: '2026-12-19' };
    expect(dedupeFeaturedEvents([cosmicHumanitix, piano])).toEqual([cosmicHumanitix, piano]);
  });
});

describe('selectFeaturedEvents', () => {
  const talks = Array.from({ length: 8 }, (_, i) => ({
    id: `talk-${i + 1}`,
    event_name: `Talk ${i + 1}`,
    event_date: `2027-01-${String(i + 1).padStart(2, '0')}`,
    description: 'Talks on Tuesdays: Real lectures in your favourite venues.',
    organizer_contact: null,
  }));
  const heartbeats = {
    id: 'hb-1',
    event_name: 'HeartBeats Live',
    event_date: '2026-12-20',
    description: null,
    organizer_contact: null,
  };

  it('caps Talks on Tuesdays to the next five upcoming while keeping other featured events', () => {
    const selected = selectFeaturedEvents([heartbeats, ...talks]);
    expect(selected.filter((e) => e.id === 'hb-1')).toHaveLength(1);
    expect(selected.filter((e) => e.id.startsWith('talk-')).map((e) => e.id)).toEqual([
      'talk-1', 'talk-2', 'talk-3', 'talk-4', 'talk-5',
    ]);
  });

  it('does not feature unrelated events', () => {
    expect(selectFeaturedEvents([
      { id: 'x', event_name: 'Sunrise Yoga', event_date: '2027-01-01', description: null, organizer_contact: null },
    ])).toEqual([]);
  });
});
