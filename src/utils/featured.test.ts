import { describe, expect, it } from 'vitest';
import { isPartnerFeatured } from './featured';

describe('isPartnerFeatured', () => {
  it('matches HeartBeats and Cosmic Mass listings', () => {
    expect(isPartnerFeatured({ event_name: "HeartBeats 'A Sound Life Edition'", description: null, organizer_contact: null })).toBe(true);
    expect(isPartnerFeatured({ event_name: 'Cosmic Mass II: A Collective Vocal Experience', description: null, organizer_contact: null })).toBe(true);
    expect(isPartnerFeatured({ event_name: 'Summer Gathering', description: 'A collaboration between HeartBeats and Lala Witika', organizer_contact: null })).toBe(true);
    expect(isPartnerFeatured({ event_name: 'Summer Gathering', description: null, organizer_contact: 'heartbeatslive111@gmail.com' })).toBe(true);
  });

  it('ignores unrelated events and generic heartbeat wording', () => {
    expect(isPartnerFeatured({ event_name: 'Sunrise Yoga', description: '_gentle flow_', organizer_contact: 'Studio' })).toBe(false);
    expect(isPartnerFeatured({ event_name: 'Heartbeat Drumming Circle', description: null, organizer_contact: null })).toBe(false);
  });
});
