import { describe, expect, it } from "vitest";
import { addMonths } from "./dates";
import { eventDraft, guestsOf, newEvent, textOf } from "./draft";

const at = new Date(2026, 5, 3, 10).getTime();

describe("event drafts", () => {
  it("starts at the time that was tapped, half an hour long", () => {
    expect(newEvent(at).when).toMatchObject({ date: "2026-06-03", time: "10:00", endTime: "10:30", allDay: false });
    expect(newEvent(at).edit).toBeNull();
  });

  it("opens an existing event with everything it has", () => {
    const draft = eventDraft({
      eventId: 7, editSeries: true,
      prefill: { summary: "Review", startsAt: at, endsAt: at + 3_600_000, attendees: [{ name: "Mai", email: "mai@example.com" }], calendarId: 3, accountId: 1 },
    }, 0);
    expect(draft).toMatchObject({ title: "Review", people: ["mai@example.com"], target: "cal:3", accountId: 1, edit: { id: 7, series: true } });
    expect(draft.when.endTime).toBe("11:00");
  });

  it("keeps names, drops doubles and what isn't an address", () => {
    const known = [{ name: "Mai", email: "mai@example.com" }];
    expect(guestsOf({ known, people: ["MAI@example.com", "mai@example.com", "someone", "new@example.com"] }))
      .toEqual([{ name: "Mai", email: "mai@example.com" }, { name: null, email: "new@example.com" }]);
  });

  it("sends text back untouched unless it was edited", () => {
    expect(textOf(" Room 2 ", " Room 2 ")).toBe(" Room 2 ");
    expect(textOf(" Room 3 ", " Room 2 ")).toBe("Room 3");
    expect(textOf("  ")).toBeNull();
  });
});

describe("stepping by month", () => {
  it("lands on the same date, or the last one there is", () => {
    const from = (m: number, d: number) => new Date(2026, m, d).getTime();
    expect(addMonths(from(0, 31), 1)).toBe(from(1, 28));
    expect(addMonths(from(11, 15), 1)).toBe(new Date(2027, 0, 15).getTime());
    expect(addMonths(from(2, 31), -1)).toBe(from(1, 28));
  });
});
