import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CalendarEvent } from "@core/ipc/types";
import { addDays, startOfDayMs } from "@core/lib/calendarGrid";
import { useCalendarEvents, useSettings } from "@core/queries/hooks";
import { useUi } from "@core/stores/ui";
import { NATIVE, notify, type Reminder } from "../native/notifications";

/** So far ahead, for a phone on which the app isn't opened for a while. */
const DAYS = 30, MOST = 200;
const MINUTE = 60_000;

/** Which meetings to speak of, and when: the desktop's rules. Nothing for whole days, or what was cancelled or declined. */
export function reminders(events: CalendarEvent[], lead: number, untitled: string, now: number): Reminder[] {
  if (lead <= 0) return [];
  return events
    .filter((e) => !e.allDay && e.startsAt > now && e.status !== "CANCELLED" && e.rsvpStatus !== "DECLINED")
    .sort((a, b) => a.startsAt - b.startsAt)
    .slice(0, MOST)
    // With its start, because every time of a repeating meeting has the same id, and a moved one counts as new.
    .map((e) => ({ key: `${e.id}@${e.startsAt}`, title: e.summary || untitled, place: e.location || null, start: e.startsAt, end: e.endsAt ?? e.startsAt + 30 * MINUTE, at: e.startsAt - lead * MINUTE }));
}

/**
 * Once, in the app: hands the coming meetings to the phone whenever they
 * change. From there it keeps time by itself, also when the app is closed.
 */
export function useReminders() {
  const { t } = useTranslation("mobile");
  const { data: settings } = useSettings();
  const lead = settings?.meetingNotifyLeadMinutes;
  const [today, setToday] = useState(() => startOfDayMs(Date.now()));
  const { data: events } = useCalendarEvents(today, addDays(today, DAYS), NATIVE);
  const leaving = useUi((s) => s.pendingCalendarDeletes);

  useEffect(() => {
    const look = () => document.visibilityState === "visible" && setToday(startOfDayMs(Date.now()));
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, []);

  const next = useMemo(
    () => (NATIVE && events && lead != null ? JSON.stringify(reminders(events.filter((e) => !leaving.includes(e.id)), lead, t("notify.untitled"), Date.now())) : null),
    [events, leaving, lead, t],
  );
  useEffect(() => {
    if (next == null) return;
    // A sync changes many at once.
    const timer = setTimeout(() => void notify.setReminders(JSON.parse(next) as Reminder[]).catch((err) => console.warn("The reminders were not set", err)), 600);
    return () => clearTimeout(timer);
  }, [next]);
}
