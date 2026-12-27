import { dateLocale, uses12HourClock } from "@core/lib/dateLocale";

/** The clock of the date and time setting, the same one the shared snooze times are written with. */
export const clock12 = uses12HourClock;

export function dayAndTime(at: number | Date): string {
  return new Date(at).toLocaleString(dateLocale(), {
    weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: clock12(),
  });
}
