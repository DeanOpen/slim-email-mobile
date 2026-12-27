import type { Address, CalendarEditSnapshot } from "@core/ipc/types";
import { eventTimeFields } from "@core/lib/eventFormTime";
import type { useUi } from "@core/stores/ui";

type Request = NonNullable<ReturnType<typeof useUi.getState>["eventCreate"]>;

/** What has been typed so far; kept when the form closes so it can come back. */
export interface EventDraft {
  title: string;
  when: ReturnType<typeof eventTimeFields>;
  people: string[];
  place: string;
  link: string;
  notes: string;
  /** "cal:<id>" for a calendar, "acct:<id>" for an account without one. */
  target: string | null;
  /** Whose calendar to start with, until one is picked. */
  accountId: number | null;
  /** The people it came with: their names go back with their addresses. */
  known: Address[];
  /** Set while changing an event that exists: which one, and what it said. */
  edit: { id: number; series: boolean; expected?: CalendarEditSnapshot; was: NonNullable<Request["prefill"]> } | null;
}

/** The form for what another screen, or an existing event, asks for. */
export function eventDraft({ eventId, editSeries, expected, prefill = {} }: Request, startsAt: number): EventDraft {
  return {
    title: prefill.summary ?? "",
    when: eventTimeFields(prefill.startsAt ?? startsAt, prefill.endsAt, prefill.allDay),
    people: (prefill.attendees ?? []).map((a) => a.email),
    place: prefill.location ?? "",
    link: prefill.joinUrl ?? "",
    notes: prefill.description ?? "",
    target: prefill.calendarId != null ? `cal:${prefill.calendarId}` : null,
    accountId: prefill.accountId ?? null,
    known: prefill.attendees ?? [],
    edit: eventId == null ? null : { id: eventId, series: !!editSeries, expected, was: prefill },
  };
}

export const newEvent = (startsAt: number) => eventDraft({}, startsAt);

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+$/.test(s);

/** The people to invite, each once, by the name they are known by. */
export function guestsOf(draft: Pick<EventDraft, "people" | "known">): Address[] {
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  return draft.people
    .filter((p, i, all) => isEmail(p) && all.findIndex((x) => same(x, p)) === i)
    .map((email) => draft.known.find((k) => same(k.email, email)) ?? { name: null, email });
}

/** Text as it goes to the calendar. Left alone, it goes back exactly as it was. */
export const textOf = (value: string, was?: string) => (was != null && value === was ? was : value.trim() || null);
