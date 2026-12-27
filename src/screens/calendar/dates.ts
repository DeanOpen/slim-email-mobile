import type { CalendarEvent } from "@core/ipc/types";
import { dateLocale, hourCycle } from "@core/lib/dateLocale";
import { startOfDayMs } from "@core/lib/calendarGrid";
import { eventEnd } from "@core/components/calendar/eventUtils";
import i18n from "@core/i18n";

const format = (ms: number, options: Intl.DateTimeFormatOptions) =>
  new Date(ms).toLocaleDateString(dateLocale(), options);

/** As everywhere in the app: 24-hour, unless the settings ask for 12. */
export const clockStyle = () => (hourCycle() === "h12" ? "12h" : "24h");
export const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString(dateLocale(), clockStyle() === "12h"
    ? { hour: "numeric", minute: "2-digit" }
    : { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const clockRange = (ev: CalendarEvent) => `${clock(ev.startsAt)} – ${clock(eventEnd(ev))}`;
export const weekday = (ms: number) => format(ms, { weekday: "short" });
export const monthYear = (ms: number, short = false) => format(ms, { month: short ? "short" : "long", year: "numeric" });
export const shortDate = (ms: number) => format(ms, { weekday: "short", month: "short", day: "numeric" });
export const fullDate = (ms: number) => format(ms, { weekday: "long", month: "long", day: "numeric" });

/** "Today", "Tomorrow", else the weekday and date. */
export function dayName(day: number, today: number): string {
  if (day === today) return i18n.t("calendar:today");
  if (day === startOfDayMs(today, 1)) return i18n.t("calendar:tomorrow");
  return format(day, { weekday: "long" });
}

/** When an event happens, in one or two short lines. */
export function whenLines(ev: CalendarEvent): [string, string] {
  const last = eventEnd(ev) - 1;
  const oneDay = startOfDayMs(ev.startsAt) === startOfDayMs(last);
  if (ev.allDay) {
    return oneDay
      ? [fullDate(ev.startsAt), i18n.t("calendar:allDay")]
      : [`${shortDate(ev.startsAt)} – ${shortDate(last)}`, i18n.t("calendar:allDay")];
  }
  return oneDay
    ? [fullDate(ev.startsAt), clockRange(ev)]
    : [`${shortDate(ev.startsAt)}, ${clock(ev.startsAt)}`, `${shortDate(last)}, ${clock(eventEnd(ev))}`];
}

/** The same date `delta` months on, or that month's last day. */
export function addMonths(day: number, delta: number): number {
  const d = new Date(day);
  const last = new Date(d.getFullYear(), d.getMonth() + delta + 1, 0).getDate();
  return new Date(d.getFullYear(), d.getMonth() + delta, Math.min(d.getDate(), last)).getTime();
}
