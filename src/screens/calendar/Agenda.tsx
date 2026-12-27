import { Fragment, useMemo, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronUp, MapPin, Repeat, Video } from "lucide-react";
import type { CalendarEvent } from "@core/ipc/types";
import { startOfDayMs } from "@core/lib/calendarGrid";
import { Badge } from "@kit/badge/badge";
import { Button } from "@kit/button/button";
import { Skeleton } from "@kit/skeleton/skeleton";
import { eventEnd, groupByDay, isCancelled, rsvpKind } from "@core/components/calendar/eventUtils";
import { tint, useEventHex } from "@core/components/calendar/calendarColor";
import { clock, dayName, shortDate } from "./dates";
import c from "./calendar.module.css";
import s from "./screen.module.css";

interface Props {
  events: CalendarEvent[];
  days: number[];
  today: number;
  now: number;
  loading: boolean;
  onOpen: (ev: CalendarEvent) => void;
  onEarlier: () => void;
  onLater: () => void;
}

/** Days with something on them, one after the other. */
export function Agenda({ events, days, today, now, loading, onOpen, onEarlier, onLater }: Props) {
  const { t } = useTranslation("mobile");
  const byDay = useMemo(() => groupByDay(events, days), [events, days]);
  const busy = days.filter((d) => d === today || byDay.get(d)!.length > 0);
  return (
    <div className={c.agenda}>
      <Button type="button" variant="ghost" size="sm" className={c.more} onClick={onEarlier}><ChevronUp size={16} strokeWidth={1.75} aria-hidden="true" />{t("calendarScreen.earlier")}</Button>
      {busy.map((day) => {
        const list = byDay.get(day)!;
        // Between what is over and what is still to come.
        const next = day === today ? list.findIndex((ev) => !ev.allDay && ev.startsAt > now) : -1;
        return (
          <section key={day} data-day={day} aria-label={shortDate(day)}>
            <h2 className={c.agendaHead} data-today={day === today || undefined}>
              <span className={c.date} aria-hidden="true">{new Date(day).getDate()}</span>
              <span>{dayName(day, today)}</span>
              <span className={s.muted}>{shortDate(day)}</span>
            </h2>
            {loading && <Skeleton lines={4} label={t("nav.calendar")} />}
            {list.length === 0 && !loading && <p className={c.nothing}>{t("calendar:board.nothingPlanned")}</p>}
            {list.map((ev, i) => (
              <Fragment key={`${ev.id}-${ev.startsAt}`}>
                {i === next && <div className={c.nowLine} aria-hidden="true">{clock(now)}</div>}
                <Item ev={ev} day={day} now={now} onOpen={onOpen} />
              </Fragment>
            ))}
          </section>
        );
      })}
      {!loading && events.length === 0 && <p className={c.nothing}>{t("calendarScreen.nothingAhead", { count: days.length })}</p>}
      <Button type="button" variant="ghost" size="sm" className={c.more} onClick={onLater}><ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" />{t("calendarScreen.later")}</Button>
    </div>
  );
}

export function Item({ ev, day, now, onOpen }: { ev: CalendarEvent; day: number; now: number; onOpen: (ev: CalendarEvent) => void }) {
  const { t } = useTranslation("mobile");
  const hex = useEventHex()(ev);
  const cancelled = isCancelled(ev);
  const answer = ev.organizer && !cancelled ? rsvpKind(ev) : null;
  const off = cancelled || answer === "declined";
  const wholeDay = ev.allDay || (ev.startsAt <= day && eventEnd(ev) >= startOfDayMs(day, 1));
  const running = !ev.allDay && !off && ev.startsAt <= now && eventEnd(ev) > now;
  const Place = ev.joinUrl ? Video : MapPin;
  return (
    <button
      type="button"
      onClick={() => onOpen(ev)}
      className={c.item}
      data-off={off || undefined}
      data-dim={off || eventEnd(ev) <= now || undefined}
      style={{ "--cal": tint(hex) } as CSSProperties}
    >
      <span className={c.itemTime}>
        {wholeDay ? t("calendar:allDay") : (
          <>
            <span>{clock(Math.max(ev.startsAt, day))}</span>
            <span className={s.muted}>{clock(eventEnd(ev))}</span>
          </>
        )}
      </span>
      <span className={c.edge} aria-hidden="true" />
      <span className={c.itemText}>
        <span className={c.itemTitle}>{ev.summary || t("calendar:noTitle")}</span>
        <span className={c.itemMeta}>
          {ev.location && <span className={c.itemPlace}><Place size={14} strokeWidth={1.75} aria-hidden="true" /><span>{ev.location}</span></span>}
          {ev.rrule && <Repeat size={14} strokeWidth={1.75} aria-label={t("calendar:recurring")} />}
          {running && <Badge size="sm" tone="info">{t("calendar:now")}</Badge>}
          {cancelled && <Badge size="sm">{t("calendar:cancelled")}</Badge>}
          {answer === "needs" && <Badge size="sm" tone="warning" dot>{t("calendar:board.status_pending")}</Badge>}
          {answer === "tentative" && <Badge size="sm">{t("calendar:board.status_maybe")}</Badge>}
          {answer === "declined" && <Badge size="sm">{t("calendar:board.status_no")}</Badge>}
        </span>
      </span>
    </button>
  );
}
