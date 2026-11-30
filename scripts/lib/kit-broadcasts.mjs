// Kit broadcast lookups shared by the daily-email sender.
//
// GitHub Actions can deliver scheduled events several hours late, and more than
// one cron slot can land on the same Melbourne day. The Kit broadcast list is
// the source of truth for "did today's email already go out?", so the sender
// never doubles up regardless of when (or how often) the job actually runs.

const KIT_API = 'https://api.kit.com/v4';

export function melbourneDate(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Melbourne' }).format(date);
}

export function melbourneHour(date = new Date()) {
  return Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Australia/Melbourne', hour: '2-digit', hourCycle: 'h23',
  }).format(date));
}

// Find a broadcast with this subject created on the given Melbourne date.
// Kit returns broadcasts newest-first, so we can stop as soon as we pass it.
export async function findBroadcastSentOn(apiKey, subject, date = new Date()) {
  const targetDay = melbourneDate(date);
  let after = null;
  for (let page = 0; page < 5; page++) {
    const query = new URLSearchParams({ per_page: '50' });
    if (after) query.set('after', after);
    const res = await fetch(`${KIT_API}/broadcasts?${query}`, {
      headers: { 'X-Kit-Api-Key': apiKey },
    });
    if (!res.ok) throw new Error(`Kit broadcasts list failed: ${res.status} ${await res.text()}`);
    const json = await res.json();
    const broadcasts = json.broadcasts || [];
    let oldestDay = null;
    for (const b of broadcasts) {
      const created = new Date(b.created_at || b.send_at);
      if (Number.isNaN(created.getTime())) continue;
      const day = melbourneDate(created);
      if (!oldestDay || day < oldestDay) oldestDay = day;
      if (b.subject === subject && day === targetDay && !['failed', 'cancelled'].includes(b.status)) return b;
    }
    if (oldestDay && oldestDay < targetDay) return null;
    after = json.pagination?.end_cursor;
    if (!json.pagination?.has_next_page || !after) return null;
  }
  return null;
}
