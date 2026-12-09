import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useEventFilters, filterEvents } from "./use-event-filters";
import type { Event } from "@/types/event";

const makeEvent = (overrides: Partial<Event> & Pick<Event, "id" | "event_name" | "event_date">): Event => ({
  ...overrides,
});

const events: Event[] = [
  makeEvent({ id: "past", event_name: "Past Event", event_date: "2026-01-01", place_name: "Byron Bay", geographical_state: "NSW" }),
  makeEvent({ id: "today", event_name: "Sound Bath", event_date: "2026-01-15", place_name: "Byron Bay", geographical_state: "NSW", event_type: "Music", price: "Free" }),
  makeEvent({ id: "tomorrow", event_name: "Yoga Retreat", event_date: "2026-01-16", place_name: "Melbourne", geographical_state: "VIC", event_type: "Workshop", price: "50" }),
  makeEvent({ id: "weekend", event_name: "Ecstatic Dance", event_date: "2026-01-17", place_name: "Sydney", geographical_state: "NSW", event_type: "Dance", price: "Donation" }),
  makeEvent({ id: "later", event_name: "Kirtan", event_date: "2026-01-28", place_name: "Byron Bay", geographical_state: "NSW" }),
  makeEvent({ id: "next-month", event_name: "Breathwork", event_date: "2026-02-20", place_name: "Perth", geographical_state: "WA" }),
];

const ids = (list: Event[]) => list.map((e) => e.id);

describe("useEventFilters", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-15T09:00:00"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // Most tests exercise filters beyond the date, so they opt out of the
  // Today default explicitly; the default itself has its own test below.
  const setup = () => {
    const hook = renderHook(() => useEventFilters(events));
    act(() => hook.result.current.setFilters({ ...hook.result.current.filters, date: "All Upcoming" }));
    return hook;
  };

  it("defaults to today", () => {
    const { result } = renderHook(() => useEventFilters(events));

    expect(result.current.filters.date).toBe("2026-01-15");
    expect(ids(result.current.filteredEvents)).toEqual(["today"]);
  });

  it("excludes past events by default", () => {
    const { result } = setup();

    expect(ids(result.current.filteredEvents)).toEqual(["today", "tomorrow", "weekend", "later", "next-month"]);
    expect(result.current.totalCount).toBe(events.length);
  });

  it("applies the user's default state and follows changes to it", () => {
    const { result, rerender } = renderHook(
      ({ state }: { state: string | null }) => useEventFilters(events, state),
      { initialProps: { state: "VIC" as string | null } },
    );

    // Today + VIC has no events; clearing the date shows tomorrow's VIC event.
    expect(ids(result.current.filteredEvents)).toEqual([]);
    act(() => result.current.setFilters({ ...result.current.filters, date: "All Upcoming" }));
    expect(ids(result.current.filteredEvents)).toEqual(["tomorrow"]);

    rerender({ state: null });
    expect(ids(result.current.filteredEvents)).toEqual(["today", "tomorrow", "weekend", "later", "next-month"]);
  });

  it("matches the search term across name, place and state", () => {
    const { result } = setup();

    act(() => result.current.setSearchTerm("byron"));
    expect(ids(result.current.filteredEvents)).toEqual(["today", "later"]);

    act(() => result.current.setSearchTerm("nsw"));
    expect(ids(result.current.filteredEvents)).toEqual(["today", "weekend", "later"]);
  });

  it("ranks the best textual match first and searches street addresses", () => {
    const local: Event[] = [
      makeEvent({ id: "description", event_name: "Community Gathering", event_date: "2026-01-20", description: "A sound bath in the park" }),
      makeEvent({ id: "address", event_name: "Sunday Session", event_date: "2026-01-18", full_address: "12 Sound Lane, Fitzroy VIC 3065" }),
      makeEvent({ id: "venue", event_name: "Evening Event", event_date: "2026-01-17", place_name: "Sound House" }),
      makeEvent({ id: "title", event_name: "Sound Bath", event_date: "2026-01-19" }),
    ];
    const { result } = renderHook(() => useEventFilters(local));
    act(() => result.current.setFilters({ ...result.current.filters, date: "All Upcoming" }));

    act(() => result.current.setSearchTerm("sound"));
    expect(ids(result.current.filteredEvents)).toEqual(["title", "venue", "address", "description"]);

    act(() => result.current.setSearchTerm("  sound  "));
    expect(ids(result.current.filteredEvents)).toEqual(["title", "venue", "address", "description"]);
  });

  it("filters by category", () => {
    const { result } = setup();

    act(() => result.current.setFilters({ ...result.current.filters, category: ["Music"] }));
    expect(ids(result.current.filteredEvents)).toEqual(["today"]);
  });

  it("filters by venue", () => {
    const { result } = setup();

    act(() => result.current.setFilters({ ...result.current.filters, venue: ["Byron Bay"] }));
    expect(ids(result.current.filteredEvents)).toEqual(["today", "later"]);
  });

  it("filters by state", () => {
    const { result } = setup();

    act(() => result.current.setFilters({ ...result.current.filters, state: ["VIC"] }));
    expect(ids(result.current.filteredEvents)).toEqual(["tomorrow"]);
  });

  it("filters free, paid and donation prices", () => {
    const { result } = setup();

    act(() => result.current.setFilters({ ...result.current.filters, price: ["Free"] }));
    expect(ids(result.current.filteredEvents)).toEqual(["today"]);

    act(() => result.current.setFilters({ ...result.current.filters, price: ["Paid"] }));
    expect(ids(result.current.filteredEvents)).toEqual(["tomorrow"]);

    act(() => result.current.setFilters({ ...result.current.filters, price: ["Donation"] }));
    expect(ids(result.current.filteredEvents)).toEqual(["weekend"]);
  });

  it("supports the Today, This Weekend and This Month date filters", () => {
    const { result } = setup();

    act(() => result.current.setFilters({ ...result.current.filters, date: "Today" }));
    expect(ids(result.current.filteredEvents)).toEqual(["today"]);

    act(() => result.current.setFilters({ ...result.current.filters, date: "This Weekend" }));
    expect(ids(result.current.filteredEvents)).toEqual(["tomorrow", "weekend"]);

    act(() => result.current.setFilters({ ...result.current.filters, date: "This Month" }));
    expect(ids(result.current.filteredEvents)).toEqual(["past", "today", "tomorrow", "weekend", "later"]);
  });

  it("ignores the date filter for the calendar view (date: 'All Upcoming')", () => {
    const { result } = setup();

    // Apply a specific date filter...
    act(() => result.current.setFilters({ ...result.current.filters, date: "Today" }));
    expect(ids(result.current.filteredEvents)).toEqual(["today"]);

    // ...but the calendar-equivalent filter forces date to 'All Upcoming', so
    // the calendar toggle isn't constrained by the date wheel above it.
    const calendarEvents = filterEvents(
      events,
      { ...result.current.filters, date: "All Upcoming" },
      "",
    );
    expect(ids(calendarEvents)).toEqual(["today", "tomorrow", "weekend", "later", "next-month"]);
  });
});
