import { describe, expect, it } from "vitest";
import type { CalendarEvent } from "@core/ipc/types";
import { reminders } from "../src/state/reminders";

const now = Date.UTC(2026, 11, 27, 8), HOUR = 3_600_000;
const event = (more: Partial<CalendarEvent>) => ({ id: 1, summary: "Plan", location: null, startsAt: now + HOUR, endsAt: now + 2 * HOUR, allDay: false, status: null, rsvpStatus: null, ...more }) as CalendarEvent;

describe("meeting reminders", () => {
  it("come as many minutes before as Settings says", () => {
    expect(reminders([event({ location: "Room 2" })], 10, "Meeting", now)).toEqual([
      { key: `1@${now + HOUR}`, title: "Plan", place: "Room 2", start: now + HOUR, end: now + 2 * HOUR, at: now + HOUR - 600_000 },
    ]);
    expect(reminders([event({})], 0, "Meeting", now)).toEqual([]);
  });
  it("leave out whole days, the past, and what was cancelled or declined", () => {
    const none = [event({ allDay: true }), event({ startsAt: now - 1 }), event({ status: "CANCELLED" }), event({ rsvpStatus: "DECLINED" })];
    expect(reminders(none, 10, "Meeting", now)).toEqual([]);
  });
  it("know each time of a repeating meeting apart, and a moved one from before", () => {
    const all = reminders([event({ startsAt: now + 25 * HOUR }), event({})], 10, "Meeting", now);
    expect(all.map((r) => r.start)).toEqual([now + HOUR, now + 25 * HOUR]);
    expect(new Set(all.map((r) => r.key)).size).toBe(2);
  });
  it("have a name and an end of their own when the meeting has none", () => {
    const [one] = reminders([event({ summary: null, endsAt: null })], 10, "Meeting", now);
    expect(one).toMatchObject({ title: "Meeting", end: now + HOUR + 30 * 60_000 });
  });
});
