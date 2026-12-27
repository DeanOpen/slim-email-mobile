import { beforeEach, describe, expect, it } from "vitest";
import type { CalendarEvent, ThreadSummary } from "@core/ipc/types";
import { useUi } from "@core/stores/ui";
import { useMobile } from "../state/mobile";
import { openPlace, snapshot } from "./widgets";

const thread = { id: 7, subject: "Re: Plan", snippet: "secret text", participants: [{ name: "Maya", email: "maya@example.com" }], lastMessageAt: 5, unreadCount: 1 } as ThreadSummary;
const event = (id: number, startsAt: number, more: Partial<CalendarEvent> = {}) => ({ id, summary: `E${id}`, location: null, startsAt, endsAt: null, allDay: false, status: null, rsvpStatus: null, ...more }) as CalendarEvent;
const base = { unread: 3, content: true, threads: [thread], events: [event(1, 20), event(2, 10), event(3, 5, { status: "CANCELLED" })], own: new Set<string>(), words: {}, untitled: "none" };

describe("what widgets show", () => {
  it("has names and subjects, never the text of an email", () => {
    const shown = snapshot(base);
    expect(shown.mails).toEqual([{ id: 7, from: "Maya", subject: expect.stringContaining("Plan"), at: 5, unread: true }]);
    expect(JSON.stringify(shown)).not.toContain("secret text");
  });
  it("lists events in order, without cancelled ones", () => expect(snapshot(base).events.map((e) => e.id)).toEqual([2, 1]));
  it("keeps only the count when content is off", () => expect(snapshot({ ...base, content: false })).toMatchObject({ unread: 3, mails: [], events: [] }));
});

describe("a tap on a widget", () => {
  beforeEach(() => useMobile.setState({ tab: "settings" }));
  it("opens the calendar on that day", () => {
    openPlace("slimemail://calendar/1700000000000");
    expect(useMobile.getState().tab).toBe("calendar");
    expect(useUi.getState().calendarFocusDay).toBeLessThanOrEqual(1700000000000);
  });
  it("opens the notification settings from the connection's notification", () => {
    useMobile.setState({ tab: "mail" });
    openPlace("slimemail://notifications");
    expect(useMobile.getState().tab).toBe("settings");
  });
  it("understands a thread with its server behind it", () => {
    openPlace("slimemail://thread/7?server=home");
    expect(useMobile.getState().tab).toBe("mail");
  });
  it("ignores other addresses", () => {
    for (const x of ["https://example.com/thread/1", "slimemail://thread/x", "slimemail://delete/7", ""]) openPlace(x);
    expect(useMobile.getState().tab).toBe("settings");
  });
});
