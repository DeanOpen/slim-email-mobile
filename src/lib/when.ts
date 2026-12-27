import i18n from "@core/i18n";
import { startOfDayMs } from "@core/lib/calendarGrid";
import { dateLocale, hourCycle } from "@core/lib/dateLocale";

/** The clock the mail list uses: 24-hour unless the setting asks for 12. */
export const clock12 = () => hourCycle() === "h12";

const clock = (): Intl.DateTimeFormatOptions =>
  clock12() ? { hour: "numeric", minute: "2-digit", hourCycle: "h12" } : { hour: "2-digit", minute: "2-digit", hourCycle: "h23" };
const DAY: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" };

export function dayAndTime(at: number | Date): string {
  return new Date(at).toLocaleString(dateLocale(), { ...DAY, ...clock() });
}

/** "Tomorrow, 08:00". The shared labels follow the region's clock, the list does not. */
export function soonLabel(at: number, now = Date.now()): string {
  const time = new Date(at).toLocaleTimeString(dateLocale(), clock());
  const day = startOfDayMs(at);
  if (day === startOfDayMs(now)) return i18n.t("common:snoozeFmt.today", { time });
  if (day === startOfDayMs(now, 1)) return i18n.t("common:snoozeFmt.tomorrow", { time });
  return i18n.t("common:snoozeFmt.dateAt", { date: new Date(at).toLocaleDateString(dateLocale(), DAY), time });
}
