import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { CalendarEvent } from "@core/ipc/types";
import { HOUR_PX, layoutDay, msToY, packSpans, startOfDayMs } from "@core/lib/calendarGrid";
import { eventEnd, isCancelled, rsvpKind, withoutShadowedCancels } from "@core/components/calendar/eventUtils";
import { tint, useEventHex } from "@core/components/calendar/calendarColor";
import { attachHoldDrag } from "../../input/holdDrag";
import { attachTouch } from "../../input/touch";
import { slideIn } from "../../lib/slide";
import { clock, clockRange, fullDate, weekday } from "./dates";
import { firstSpan, minuteOf, moved, stretched, type Span } from "./drag";
import c from "./calendar.module.css";
import s from "./screen.module.css";

const TAP = 48;
const MAX_ALL_DAY = 2;
const HOURS = Array.from({ length: 23 }, (_, i) => i + 1);

interface Props {
  days: number[];
  events: CalendarEvent[];
  today: number;
  now: number;
  /** Columns too narrow to hit an event in: the whole column opens its day. */
  narrow: boolean;
  onOpen: (ev: CalendarEvent) => void;
  onDay: (day: number) => void;
  /** An empty spot, to the half hour. */
  onSlot: (at: number) => void;
  onStep: (delta: 1 | -1) => void;
  /** Held and dragged over empty hours. */
  onRange: (from: number, to: number) => void;
  /** Held and dragged to another time. Nothing has changed yet. */
  onMove: (ev: CalendarEvent, from: number, to: number) => void;
  canMove: (ev: CalendarEvent) => boolean;
}

/** What is being dragged: a new event, or one that exists. */
interface Drag extends Span {
  day: number;
  ev: CalendarEvent | null;
  start: number;
  grip: number;
  y: number;
  going: boolean;
}

/** One day or a week by the hour. */
export function Grid({ days, events, today, now, narrow, onOpen, onDay, onSlot, onStep, onRange, onMove, canMove }: Props) {
  const { t } = useTranslation("mobile");
  const one = days.length === 1;
  // Tall enough that a half-hour (day) or 45-minute (week) meeting is a full target.
  const hourPx = one ? 96 : narrow ? 52 : 64;
  const shortest = narrow ? 20 : (TAP / hourPx) * 60;
  const scale = hourPx / HOUR_PX;
  const scroller = useRef<HTMLDivElement>(null);
  const step = useRef(onStep);
  step.current = onStep;

  useEffect(
    () =>
      attachTouch(scroller.current!, {
        width: () => scroller.current?.offsetWidth ?? 0,
        onDrag: () => {},
        // Pulling the page left brings the next one in.
        onDrop: (side) => side && step.current(side === "left" ? 1 : -1),
      }),
    [],
  );

  const [drag, setDrag] = useState<Drag | null>(null);
  const live = useRef<Drag | null>(null);
  const doing = useRef({ onRange, onMove, canMove, events, hourPx });
  doing.current = { onRange, onMove, canMove, events, hourPx };
  useEffect(() => {
    const el = scroller.current!;
    const show = (next: Drag | null) => {
      live.current = next;
      setDrag(next);
    };
    const minutesAt = (y: number) => ((y - el.querySelector("[data-column]")!.getBoundingClientRect().top) / doing.current.hourPx) * 60;
    const columnAt = (x: number) => {
      const all = [...el.querySelectorAll<HTMLElement>("[data-column]")];
      return all.find((col) => x < col.getBoundingClientRect().right) ?? all.at(-1)!;
    };
    return attachHoldDrag(el, {
      begin: ({ x, y }, target) => {
        if (!target.closest("[data-column]")) return false;
        const at = minutesAt(y);
        const day = Number(columnAt(x).dataset.column);
        const key = target.closest<HTMLElement>("[data-event]")?.dataset.event;
        if (!key) {
          const span = firstSpan(at);
          show({ ...span, day, ev: null, start: span.from, grip: 0, y, going: false });
          return true;
        }
        const ev = doing.current.events.find((e) => eventKey(e) === key);
        if (!ev || !doing.current.canMove(ev) || ev.startsAt < day || eventEnd(ev) > startOfDayMs(day, 1)) return false;
        const from = (ev.startsAt - day) / 60_000;
        show({ from, to: from + (eventEnd(ev) - ev.startsAt) / 60_000, day, ev, start: from, grip: at - from, y, going: false });
        return true;
      },
      move: ({ x, y }) => {
        const d = live.current;
        if (!d) return;
        const going = d.going || Math.abs(y - d.y) > 6;
        const at = minutesAt(y);
        if (d.ev) return show({ ...d, going, day: Number(columnAt(x).dataset.column), ...(going && moved(d.to - d.from, d.grip, at)) });
        show({ ...d, going, ...(going && stretched(d.start, at)) });
      },
      end: (keep) => {
        const d = live.current;
        show(null);
        if (!d || !keep) return;
        const from = minuteOf(d.day, d.from), to = minuteOf(d.day, d.to);
        if (!d.ev) doing.current.onRange(from, to);
        else if (from !== d.ev.startsAt) doing.current.onMove(d.ev, from, to);
      },
    });
  }, []);

  const allDay = useMemo(() => packSpans(events.filter((e) => e.allDay), days), [events, days]);
  const columns = useMemo(() => {
    const timed = withoutShadowedCancels(events.filter((e) => !e.allDay));
    return days.map((day) => {
      const end = startOfDayMs(day, 1);
      const source = new Map<CalendarEvent, CalendarEvent>();
      for (const ev of timed) {
        if (ev.startsAt >= end || eventEnd(ev) <= day) continue;
        // Stretch short meetings before lanes are given out, so targets never overlap.
        source.set({ ...ev, endsAt: Math.max(eventEnd(ev), ev.startsAt + shortest * 60_000) }, ev);
      }
      return { day, blocks: layoutDay([...source.keys()], day).map((b) => ({ ...b, ev: source.get(b.ev)! })) };
    });
  }, [events, days, shortest]);
  const count = (day: number) =>
    t("calendar:nEvents", { count: events.filter((e) => e.startsAt < startOfDayMs(day, 1) && eventEnd(e) > day).length });

  // Another day or week comes in from the side it lies on; the hours stay where they are.
  const first = days[0];
  const before = useRef({ first, length: days.length });
  useLayoutEffect(() => {
    const was = before.current;
    before.current = { first, length: days.length };
    if (was.length !== days.length || was.first === first) return;
    scroller.current?.querySelectorAll("[data-column]").forEach((col) => slideIn(col, first - was.first));
  }, [first, days.length]);

  // Land on now, or on the first thing planned, with a little space above.
  const ready = events.length > 0;
  useEffect(() => {
    const starts = columns.flatMap((col) => col.blocks.map((b) => b.top * scale));
    const at = days.includes(today) ? msToY(Date.now(), today, hourPx) : starts.length ? Math.min(...starts) : 8 * hourPx;
    scroller.current?.scrollTo({ top: Math.max(0, at - hourPx * 1.25) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first, days.length, ready, hourPx]);

  const rows = Math.min(MAX_ALL_DAY, Math.max(0, ...allDay.map((x) => x.row + 1)));
  const spare = allDay.filter((x) => x.row >= MAX_ALL_DAY).length;
  const rowH = narrow ? 24 : TAP;
  const cols = { gridTemplateColumns: `var(--gutter) repeat(${days.length}, minmax(0, 1fr))` };
  const part = (i: number, n = 1) => ({ left: `${(i / days.length) * 100}%`, width: `${(n / days.length) * 100}%` });

  return (
    <>
      {(!one || rows > 0) && (
        <div className={c.heads}>
          {!one && (
            <div className={c.headRow} style={cols}>
              <span />
              {days.map((day) => (
                <DayButton key={day} day={day} today={today} chosen={day === today} label={t("calendarScreen.openDay", { date: fullDate(day), events: count(day) })} onClick={() => onDay(day)} />
              ))}
            </div>
          )}
          {rows > 0 && (
            <div className={c.allDayRow} style={{ ...cols, height: rows * rowH + (spare ? 20 : 4) }}>
              <span className={c.allDayLabel}>{t("calendar:allDay")}</span>
              <div className={c.allDayLane} style={{ gridColumn: `2 / span ${days.length}` }}>
                {allDay.filter((x) => x.row < MAX_ALL_DAY).map((x) => (
                  <Piece key={`${x.ev.id}-${x.ev.startsAt}`} ev={x.ev} still={narrow} base={c.allDay} onOpen={onOpen} style={{ ...part(x.startCol, x.endCol - x.startCol + 1), top: x.row * rowH, height: rowH }}>
                    <span><span className={c.name} style={{ fontSize: "inherit" }}>{x.ev.summary || t("calendar:noTitle")}</span></span>
                  </Piece>
                ))}
                {spare > 0 && <span className={c.spare} aria-label={t("calendarScreen.allDayMore", { count: spare })}>{t("calendar:allDayMore", { count: spare })}</span>}
                {narrow && days.map((day, i) => <ColumnTap key={day} style={part(i)} onClick={() => onDay(day)} />)}
              </div>
            </div>
          )}
        </div>
      )}
      <div ref={scroller} className={s.scroll}>
        <div className={c.body} style={{ ...cols, height: 24 * hourPx }}>
          {HOURS.map((h) => (
            <div key={h} aria-hidden="true" className={c.hour} style={{ top: h * hourPx }}>
              <span>{clock(new Date(first).setHours(h, 0, 0, 0))}</span>
            </div>
          ))}
          <span />
          {columns.map(({ day, blocks }) => (
            // The New event button does the same without aiming.
            <div
              key={day}
              className={c.columnDay}
              data-column={day}
              onClick={(e) => {
                if (e.target !== e.currentTarget) return;
                const half = Math.floor(((e.clientY - e.currentTarget.getBoundingClientRect().top) / hourPx) * 2);
                onSlot(new Date(day).setHours(0, Math.min(47, Math.max(0, half)) * 30, 0, 0));
              }}
              data-divided={!one || undefined} data-weekend={(!one && [0, 6].includes(new Date(day).getDay())) || undefined}
            >
              {blocks.map((b) => (
                <Piece
                  key={`${b.ev.id}-${b.ev.startsAt}`}
                  ev={b.ev}
                  id={eventKey(b.ev)}
                  lifted={drag?.ev != null && eventKey(drag.ev) === eventKey(b.ev)}
                  still={narrow}
                  dense={!one}
                  past={eventEnd(b.ev) <= now}
                  base={c.event}
                  onOpen={onOpen}
                  style={{ top: b.top * scale, height: b.height * scale, left: `${(b.lane / b.lanes) * 100}%`, width: `${100 / b.lanes}%` }}
                >
                  <span>
                    <span className={c.name}>{b.ev.summary || t("calendar:noTitle")}</span>
                    {!narrow && <span className={c.time}>{one ? [clockRange(b.ev), b.ev.location].filter(Boolean).join(", ") : clock(b.ev.startsAt)}</span>}
                  </span>
                </Piece>
              ))}
              {drag?.day === day && (
                <span aria-hidden="true" className={c.dragged} data-dense={!one || undefined} style={{ top: (drag.from / 60) * hourPx, height: ((drag.to - drag.from) / 60) * hourPx }}>
                  <span className={c.name}>{drag.ev ? drag.ev.summary || t("calendar:noTitle") : t("calendarScreen.newEvent")}</span>
                  <span className={c.time}>{`${clock(minuteOf(day, drag.from))} – ${clock(minuteOf(day, drag.to))}`}</span>
                </span>
              )}
              {day === today && <span aria-hidden="true" className={c.now} style={{ top: msToY(now, day, hourPx) }} />}
              {narrow && <ColumnTap onClick={() => onDay(day)} />}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

const eventKey = (ev: CalendarEvent) => `${ev.id}-${ev.startsAt}`;

/** The day's own button, above, is the one for keyboards and screen readers. */
function ColumnTap({ style, onClick }: { style?: CSSProperties; onClick: () => void }) {
  return <button type="button" tabIndex={-1} aria-hidden="true" onClick={onClick} className={c.columnTap} style={style} />;
}

/** The week above a day. One mark glides to the chosen day; another week slides in under it. */
export function DayStrip({ week, day, today, onDay }: { week: number[]; day: number; today: number; onDay: (day: number) => void }) {
  const row = useRef<HTMLDivElement>(null);
  const start = week[0];
  const was = useRef(start);
  useLayoutEffect(() => {
    slideIn(row.current, start - was.current, 40);
    was.current = start;
  }, [start]);
  return (
    <div className={`${c.days} ${c.strip}`}>
      <span aria-hidden="true" className={c.mark} style={{ transform: `translateX(${Math.max(0, week.indexOf(day)) * 100}%)` }} />
      <div ref={row} className={c.stripDays}>
        {/* By place, not by date: a button stays itself when the week changes. */}
        {week.map((d, i) => <DayButton key={i} day={d} today={today} chosen={d === day} label={fullDate(d)} onClick={() => onDay(d)} />)}
      </div>
    </div>
  );
}

export function DayButton({ day, today, chosen, label, onClick }: { day: number; today: number; chosen: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} aria-current={day === today ? "date" : undefined} className={c.day} data-today={day === today || undefined} data-chosen={chosen || undefined}>
      <span className={c.weekday}>{weekday(day)}</span>
      <span className={c.date}>{new Date(day).getDate()}</span>
    </button>
  );
}

function Piece({
  ev, id, lifted, still, dense, past, base, style, onOpen, children,
}: { ev: CalendarEvent; id?: string; lifted?: boolean; still: boolean; dense?: boolean; past?: boolean; base: string; style: CSSProperties; onOpen: (ev: CalendarEvent) => void; children: ReactNode }) {
  const hex = useEventHex()(ev);
  const { t } = useTranslation("mobile");
  const answer = rsvpKind(ev);
  const off = isCancelled(ev) || answer === "declined";
  const shared = {
    className: base,
    style: { ...style, "--cal": tint(hex) } as CSSProperties,
    "data-event": id,
    "data-lifted": lifted || undefined,
    "data-dense": dense || undefined,
    "data-still": still || undefined,
    "data-past": past || undefined,
    "data-off": off || undefined,
    "data-unsure": (!off && ev.organizer != null && (answer === "needs" || answer === "tentative")) || undefined,
  };
  if (still) return <span aria-hidden="true" {...shared}>{children}</span>;
  return (
    <button type="button" onClick={() => onOpen(ev)} aria-label={`${ev.summary || t("calendar:noTitle")}, ${ev.allDay ? t("calendar:allDay") : clockRange(ev)}`} {...shared}>
      {children}
    </button>
  );
}
