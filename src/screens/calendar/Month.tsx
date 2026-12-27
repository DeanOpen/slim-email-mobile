import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import type { CalendarEvent } from "@core/ipc/types";
import { groupByDay, isCancelled } from "@core/components/calendar/eventUtils";
import { tint, useEventHex } from "@core/components/calendar/calendarColor";
import { attachHoldDrag } from "../../input/holdDrag";
import { Item } from "./Agenda";
import { clock, fullDate, weekday } from "./dates";
import c from "./calendar.module.css";
import s from "./screen.module.css";

interface Props {
  days: number[];
  day: number;
  today: number;
  now: number;
  events: CalendarEvent[];
  /** Cells wide enough to read a title in; narrower ones show a dot each. */
  wide: boolean;
  /** The chosen day's events below, when no agenda sits beside the month. */
  list: boolean;
  onDay: (day: number) => void;
  onOpen: (ev: CalendarEvent) => void;
  /** Held on one day, or dragged across several: first and last. */
  onRange: (from: number, to: number) => void;
}

/** Six weeks. A tap on a day lists what is on it. */
export function Month({ days, day, today, now, events, wide, list, onDay, onOpen, onRange }: Props) {
  const { t } = useTranslation("mobile");
  const hexOf = useEventHex();
  const byDay = useMemo(() => groupByDay(events.filter((e) => !isCancelled(e)), days), [events, days]);
  const month = new Date(day).getMonth();
  const most = wide ? 3 : 4;
  const chosen = byDay.get(day) ?? [];
  const grid = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<{ from: number; to: number } | null>(null);
  const done = useRef(onRange);
  done.current = onRange;
  useEffect(() => {
    let range: { from: number; to: number } | null = null;
    const dayAt = (x: number, y: number) => Number(document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-cell]")?.dataset.cell) || null;
    const show = (next: typeof range) => setPicked((range = next));
    return attachHoldDrag(grid.current!, {
      begin: ({ x, y }) => {
        const at = dayAt(x, y);
        if (at) show({ from: at, to: at });
        return at != null;
      },
      move: ({ x, y }) => {
        const at = dayAt(x, y);
        if (at && range && at !== range.to) show({ ...range, to: at });
      },
      end: (keep) => {
        const r = range;
        show(null);
        if (r && keep) done.current(Math.min(r.from, r.to), Math.max(r.from, r.to));
      },
    });
  }, []);
  const inside = (d: number) => picked != null && d >= Math.min(picked.from, picked.to) && d <= Math.max(picked.from, picked.to);
  return (
    <>
      <div className={c.monthHead} aria-hidden="true">{days.slice(0, 7).map((d) => <span key={d}>{weekday(d)}</span>)}</div>
      <div ref={grid} className={c.monthGrid} data-list={list || undefined}>
        {days.map((d) => {
          const on = byDay.get(d)!;
          return (
            <button
              key={d}
              type="button"
              className={c.cell}
              data-cell={d}
              data-picked={inside(d) || undefined}
              data-wide={wide || undefined}
              data-today={d === today || undefined}
              data-chosen={d === day || undefined}
              data-other={new Date(d).getMonth() !== month || undefined}
              aria-pressed={d === day}
              aria-label={t("calendarScreen.openDay", { date: fullDate(d), events: t("calendar:nEvents", { count: on.length }) })}
              onClick={() => onDay(d)}
            >
              <span className={c.date}>{new Date(d).getDate()}</span>
              <span className={wide ? c.names : c.dots}>
                {on.slice(0, most).map((ev) => (
                  <span key={`${ev.id}-${ev.startsAt}`} style={{ "--cal": tint(hexOf(ev)) } as CSSProperties}>
                    {wide && <>{!ev.allDay && ev.startsAt >= d && <small>{clock(ev.startsAt)}</small>}{ev.summary || t("calendar:noTitle")}</>}
                  </span>
                ))}
              </span>
              {wide && on.length > most && <span className={c.rest}>{t("calendar:moreEvents", { count: on.length - most })}</span>}
            </button>
          );
        })}
      </div>
      {list && (
        <section className={`${s.scroll} ${c.agenda}`} aria-label={fullDate(day)}>
          <h2 className={c.agendaHead}>{fullDate(day)}</h2>
          {chosen.length === 0 && <p className={c.nothing}>{t("calendar:board.nothingPlanned")}</p>}
          {chosen.map((ev) => <Item key={`${ev.id}-${ev.startsAt}`} ev={ev} day={day} now={now} onOpen={onOpen} />)}
        </section>
      )}
    </>
  );
}
