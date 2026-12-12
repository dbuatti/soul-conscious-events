import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  expandRecurringEvents,
  formatPrice,
  formatPriceShort,
  generateRecurringInstances,
  getAvailableVenues,
  getBaseEventId,
  getGoogleCalendarUrl,
  groupEventsByTimeBucket,
  isValidEventId,
  parseEventTimeMinutes,
  sortEventsChronologically,
} from "./event-utils";
import type { Event } from "@/types/event";

const BASE_ID = "550e8400-e29b-41d4-a716-446655440000";
const OTHER_ID = "650e8400-e29b-41d4-a716-446655440001";

const makeEvent = (overrides: Partial<Event> = {}): Event => ({
  id: BASE_ID,
  event_name: "Test Event",
  event_date: "2026-01-15",
  ...overrides,
});

describe("getBaseEventId", () => {
  it("returns a plain UUID unchanged", () => {
    expect(getBaseEventId(BASE_ID)).toBe(BASE_ID);
  });

  it("strips the date suffix from a recurring instance id", () => {
    expect(getBaseEventId(`${BASE_ID}-20260112`)).toBe(BASE_ID);
  });

  it("returns an empty string for empty input", () => {
    expect(getBaseEventId("")).toBe("");
  });
});

describe("isValidEventId", () => {
  it("accepts a base UUID", () => {
    expect(isValidEventId(BASE_ID)).toBe(true);
  });

  it("accepts a recurring instance id", () => {
    expect(isValidEventId(`${BASE_ID}-20260112`)).toBe(true);
  });

  it("rejects an id that is too short", () => {
    expect(isValidEventId("abc")).toBe(false);
  });
});

describe("parseEventTimeMinutes", () => {
  it("reads the start of ranges and am/pm variants", () => {
    expect(parseEventTimeMinutes("7:00pm – 8:30pm")).toBe(19 * 60);
    expect(parseEventTimeMinutes("10:30 AM")).toBe(10 * 60 + 30);
    expect(parseEventTimeMinutes("12:00am")).toBe(0);
    expect(parseEventTimeMinutes("12:30pm")).toBe(12 * 60 + 30);
    expect(parseEventTimeMinutes("18:00")).toBe(18 * 60);
  });

  it("returns null when no time can be read", () => {
    expect(parseEventTimeMinutes(undefined)).toBeNull();
    expect(parseEventTimeMinutes("Time TBC")).toBeNull();
  });
});

describe("sortEventsChronologically", () => {
  it("orders by date, then start time within the day, untimed last", () => {
    const evening = makeEvent({ id: OTHER_ID, event_name: "Evening", event_time: "7:00pm" });
    const morning = makeEvent({ event_name: "Morning", event_time: "9:00am" });
    const untimed = makeEvent({ id: "750e8400-e29b-41d4-a716-446655440002", event_name: "Untimed" });
    const nextDay = makeEvent({ id: "850e8400-e29b-41d4-a716-446655440003", event_name: "Next day", event_date: "2026-01-16", event_time: "6:00am" });
    expect(sortEventsChronologically([evening, nextDay, untimed, morning]).map((e) => e.event_name))
      .toEqual(["Morning", "Evening", "Untimed", "Next day"]);
  });
});

describe("formatPrice", () => {
  it("falls back to N/A when missing", () => {
    expect(formatPrice()).toBe("N/A");
    expect(formatPrice(null)).toBe("N/A");
    expect(formatPrice("")).toBe("N/A");
  });

  it("preserves free and donation labels", () => {
    expect(formatPrice("Free")).toBe("Free");
    expect(formatPrice("donation")).toBe("donation");
  });

  it("prefixes bare numeric prices with a dollar sign", () => {
    expect(formatPrice("25")).toBe("$25");
  });

  it("leaves prices that already carry a currency symbol", () => {
    expect(formatPrice("$30")).toBe("$30");
  });
});

describe("generateRecurringInstances", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T09:00:00"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns nothing for a non-recurring event", () => {
    expect(generateRecurringInstances(makeEvent())).toEqual([]);
  });

  it("returns nothing for an unparseable date", () => {
    expect(generateRecurringInstances(makeEvent({ event_date: "not-a-date", recurring_pattern: "WEEKLY" }))).toEqual([]);
  });

  it("expands a weekly series up to the instance cap", () => {
    const instances = generateRecurringInstances(
      makeEvent({ event_date: "2026-01-05", recurring_pattern: "WEEKLY" }),
    );

    expect(instances).toHaveLength(10);
    expect(instances[0]).toMatchObject({
      id: `${BASE_ID}-20260112`,
      event_date: "2026-01-12",
      is_recurring_instance: true,
    });
  });

  it("skips occurrences that fall before today", () => {
    const instances = generateRecurringInstances(
      makeEvent({ event_date: "2025-01-01", recurring_pattern: "WEEKLY" }),
    );

    expect(instances.length).toBeGreaterThan(0);
    expect(instances.every((i) => i.event_date >= "2026-01-01")).toBe(true);
    expect(instances[0].event_date).toBe("2026-01-07");
  });

  it("stops at the recurring end date", () => {
    const instances = generateRecurringInstances(
      makeEvent({
        event_date: "2026-01-05",
        recurring_pattern: "WEEKLY",
        recurring_end_date: "2026-01-20",
      }),
    );

    expect(instances.map((i) => i.event_date)).toEqual(["2026-01-12", "2026-01-19"]);
  });

  it("carries the duration across to each instance's end date", () => {
    const instances = generateRecurringInstances(
      makeEvent({ event_date: "2026-01-05", end_date: "2026-01-07", recurring_pattern: "WEEKLY" }),
    );

    expect(instances[0].end_date).toBe("2026-01-14");
  });

  it("does not drift on monthly series anchored to a month-end", () => {
    const instances = generateRecurringInstances(
      makeEvent({ event_date: "2026-01-31", recurring_pattern: "MONTHLY" }),
    );

    expect(instances.map((i) => i.event_date)).toEqual(["2026-02-28", "2026-03-31"]);
  });
});

describe("getGoogleCalendarUrl", () => {
  it("builds an all-day range with an exclusive end date", () => {
    const url = getGoogleCalendarUrl(
      makeEvent({ event_name: "Kirtan Night", event_date: "2026-01-15", ticket_link: "https://example.com" }),
    );

    expect(url).toContain("https://www.google.com/calendar/render?");
    expect(url).toContain("text=Kirtan+Night");
    expect(url).toContain("dates=20260115%2F20260116");
  });
});

describe("expandRecurringEvents", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T09:00:00"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("drops rows whose id is not a full UUID", () => {
    expect(expandRecurringEvents([makeEvent({ id: "short" })])).toEqual([]);
  });

  it("keeps base events, expands recurring ones, and sorts by date", () => {
    const single = makeEvent({ id: OTHER_ID, event_date: "2026-02-01", event_name: "Single" });
    const weekly = makeEvent({ id: BASE_ID, event_date: "2026-01-05", recurring_pattern: "WEEKLY" });

    const events = expandRecurringEvents([single, weekly]);

    expect(events).toHaveLength(12);
    const dates = events.map((e) => e.event_date);
    expect([...dates].sort()).toEqual(dates);
    expect(events[0].event_date).toBe("2026-01-05");
  });
});

describe("getAvailableVenues", () => {
  it("returns unique, sorted venue names and ignores short ids", () => {
    const venues = getAvailableVenues([
      makeEvent({ id: BASE_ID, place_name: "Sydney" }),
      makeEvent({ id: OTHER_ID, place_name: "Byron Bay" }),
      makeEvent({ id: "short", place_name: "Ignored" }),
      makeEvent({ id: "650e8400-e29b-41d4-a716-446655440002", place_name: "Sydney" }),
    ]);

    expect(venues).toEqual(["Byron Bay", "Sydney"]);
  });

  it("skips events with no place name", () => {
    expect(getAvailableVenues([makeEvent({ id: BASE_ID })])).toEqual([]);
  });
});

describe("groupEventsByTimeBucket", () => {
  const today = new Date("2026-01-15T09:00:00");
  const make = (id: string, date: string) => makeEvent({ id, event_date: date, event_name: id });

  it("splits a sorted list into time-grouped sections", () => {
    const groups = groupEventsByTimeBucket(
      [
        make("today", "2026-01-15"),
        make("tomorrow", "2026-01-16"),
        make("weekend", "2026-01-17"),
        make("next-week", "2026-01-19"),
        make("later", "2026-01-28"),
        make("next-month", "2026-02-20"),
        make("next-year", "2027-02-20"),
      ],
      today,
    );

    expect(groups.map((g) => g.label)).toEqual([
      "Today",
      "Tomorrow",
      "This weekend",
      "Next week",
      "Later in January",
      "February",
      "February",
    ]);
    expect(groups[0].events.map((e) => e.event_name)).toEqual(["today"]);
    expect(groups[6].key).toBe("2027-02");
    expect(groups[6].sublabel).toBe("2027");
  });

  it("merges consecutive events that share a bucket", () => {
    const groups = groupEventsByTimeBucket(
      [make("a", "2026-01-28"), make("b", "2026-01-29")],
      today,
    );

    expect(groups).toHaveLength(1);
    expect(groups[0].label).toBe("Later in January");
    expect(groups[0].events).toHaveLength(2);
  });
});

describe("formatPriceShort", () => {
  it("rounds imported fee-inclusive prices to whole dollars", () => {
    expect(formatPriceShort("$47.89")).toBe("$48");
    expect(formatPriceShort("$54.26–$255.43")).toBe("$54–$255");
    expect(formatPriceShort("27.78 - 59.54")).toBe("$28–$60");
  });
  it("keeps free, whole and non-numeric prices readable", () => {
    expect(formatPriceShort("Free")).toBe("Free");
    expect(formatPriceShort("$0.00")).toBe("Free");
    expect(formatPriceShort("$40")).toBe("$40");
    expect(formatPriceShort("$20 / $15 concession")).toBe("$20 / $15 concession");
    expect(formatPriceShort("$49.60–$49.90")).toBe("$50");
  });
});
