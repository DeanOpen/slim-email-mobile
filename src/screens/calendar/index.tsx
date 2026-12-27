import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CalendarX2, ChevronDown, ChevronLeft, ChevronRight, ListChecks, Plus } from "lucide-react";
import type { CalendarEvent } from "@core/ipc/types";
import { addDays, startOfDayMs, startOfWeekMs } from "@core/lib/calendarGrid";
import { useCalendars, useSettings, useVisibleCalendarEvents } from "@core/queries/hooks";
import { eventTimeFields } from "@core/lib/eventFormTime";
import { useUi } from "@core/stores/ui";
import { eventEditorState, isDraggable } from "@core/components/calendar/eventUtils";
import { useNow } from "@core/components/calendar/useNow";
import type { Rect } from "../../layout/layout";
import { InDeck, useDeck } from "../../ui/deck";
import { Button } from "@kit/button/button";
import SegmentedControl from "@kit/segmented-control/segmented-control";
import { EmptyState } from "../../kit/empty-state/empty-state";
import { PaneDivider } from "../../kit/pane-divider/pane-divider";
import { useCalendarView, type CalendarMode } from "../../state/calendarView";
import { useControls } from "../../state/controls";
import { saveLook, setPane, useLook } from "../../state/look";
import { Agenda } from "./Agenda";
import { IconAction, TodayIcon } from "./bits";
import { MainButton } from "../../ui/basics";
import { Calendars } from "./Calendars";
import { DatePicker } from "./DatePicker";
import { addMonths, clockStyle, fullDate, monthYear } from "./dates";
import { eventDraft, newEvent, type EventDraft } from "./draft";
import { EventForm } from "./EventForm";
import { EventSheet } from "./EventSheet";
import { DayButton, Grid } from "./Grid";
import { Month } from "./Month";
import { usePane } from "./usePane";
import c from "./calendar.module.css";
import s from "./screen.module.css";

export interface ScreenProps {
  onOpenThread: (threadId: number) => void;
  onCompose: (draftId?: number) => void;
  onBack?: () => void;
}

/** One page of the header on a half-open book. Anywhere else the header is a single row. */
function Half({ book, side, width, children }: { book: boolean; side: "left" | "right"; width?: number; children: ReactNode }) {
  if (!book) return children;
  return <div className={c.half} data-side={side} style={{ width, padding: "0 12px" }}>{children}</div>;
}

type Mode = CalendarMode;
const MODES: Mode[] = ["agenda", "day", "week", "month"];
const MODE_KEY = "slimemail.calendarView";
const SIDE_BY_SIDE = 800;
const AGENDA = 340, AGENDA_MIN = 260, GRID_MIN = 420;
const PAGE = 28;
/** From here on a sheet takes the half of the screen that was tapped, not all of it. */
const HALVES = 640, SHEET_MIN = 340;
type Side = "left" | "right";

const nextHour = () => new Date(Date.now() + 3_600_000).setMinutes(0, 0, 0);

function savedMode(): Mode {
  try {
    const saved = localStorage.getItem(MODE_KEY) as Mode;
    return MODES.includes(saved) ? saved : "agenda";
  } catch {
    return "agenda";
  }
}

export function CalendarScreen() {
  const { t } = useTranslation("mobile");
  const { ref, layout, box, region, fold } = usePane();
  const deck = useDeck();
  const now = useNow();
  const today = startOfDayMs(now);
  const { data: settings } = useSettings();
  const { data: calendars } = useCalendars();
  const weekStart = settings?.calendarWeekStart ?? "monday";

  const [mode, setModeState] = useState(savedMode);
  const [day, setDay] = useState(today);
  const [range, setRange] = useState({ from: today, days: PAGE });
  const [event, setEvent] = useState<{ ev: CalendarEvent; side: Side } | null>(null);
  const [picking, setPicking] = useState<Side | null>(null);
  const [choosing, setChoosing] = useState<Side | null>(null);
  const [writing, setWritingState] = useState<{ draft: EventDraft; side: Side } | null>(null);
  const tap = useRef({ x: 0, at: -Infinity });
  const agendaRef = useRef<HTMLDivElement>(null);

  // With room for both, the agenda stays put and the grid sits beside it.
  const split = layout.posture !== "tabletop" && layout.screen !== "outer" && (!!fold || box.width >= SIDE_BY_SIDE);
  const grid = split && mode === "agenda" ? "week" : mode;
  const modes = split ? MODES.slice(1) : MODES;
  const wanted = useLook((l) => l.panes[layout.spot]?.agenda) ?? AGENDA;
  const names = useLook((l) => l.names);
  const agendaMax = box.width - GRID_MIN;
  const agendaWidth = fold?.left ?? Math.max(AGENDA_MIN, Math.min(agendaMax, wanted));
  const gridWidth = split ? box.width - agendaWidth - (fold?.gap ?? 0) : box.width;

  /** The side of the last tap. Keys and other screens open things on the right. */
  const tapped = (): Side => {
    if (performance.now() - tap.current.at > 1500) return "right";
    const middle = split ? agendaWidth + (fold?.gap ?? 0) / 2 : box.width / 2;
    return tap.current.x - box.x < middle ? "left" : "right";
  };
  const setWriting = (draft: EventDraft) => setWritingState({ draft, side: tapped() });

  const setMode = (next: Mode) => {
    setModeState(next);
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {
      /* the choice just doesn't stick */
    }
  };
  const goTo = (next: number) => {
    const at = startOfDayMs(next);
    setDay(at);
    setRange((r) => (at >= r.from && at < addDays(r.from, r.days) ? r : { from: at, days: PAGE }));
    requestAnimationFrame(() => {
      const sections = [...(agendaRef.current?.querySelectorAll<HTMLElement>("[data-day]") ?? [])];
      const target = sections.find((s) => Number(s.dataset.day) >= at);
      if (target) agendaRef.current!.scrollTop = target.offsetTop - agendaRef.current!.offsetTop;
    });
  };
  const step = (delta: 1 | -1) => goTo(grid === "month" ? addMonths(day, delta) : addDays(day, grid === "week" ? delta * 7 : delta));

  const agendaDays = useMemo(() => Array.from({ length: range.days }, (_, i) => startOfDayMs(range.from, i)), [range]);
  const week = useMemo(() => {
    const start = startOfWeekMs(day, weekStart);
    return Array.from({ length: 7 }, (_, i) => startOfDayMs(start, i));
  }, [day, weekStart]);
  const gridDays = useMemo(() => {
    if (grid === "week") return week;
    if (grid !== "month") return [day];
    const start = startOfWeekMs(new Date(day).setDate(1), weekStart);
    return Array.from({ length: 42 }, (_, i) => startOfDayMs(start, i));
  }, [grid, week, day, weekStart]);

  const showAgenda = split || mode === "agenda";
  const agenda = useVisibleCalendarEvents(range.from, addDays(range.from, range.days), showAgenda);
  const around = useVisibleCalendarEvents(...(grid === "month" ? [gridDays[0], startOfDayMs(gridDays[41], 1)] as const : [week[0], startOfDayMs(week[6], 1)] as const));
  const shown = useMemo(() => {
    const end = startOfDayMs(gridDays.at(-1)!, 1);
    return (around.data ?? []).filter((e) => e.startsAt < end && (e.endsAt ?? e.startsAt + 1) > gridDays[0]);
  }, [around.data, gridDays]);
  const failed = (showAgenda && agenda.isError) || around.isError;

  // The next full hour today, nine in the morning on any other day.
  const add = () => setWriting(newEvent(day === today ? nextHour() : new Date(day).setHours(9)));

  const edit = (ev: CalendarEvent) => {
    setEvent(null);
    setWriting(eventDraft(eventEditorState(ev), ev.startsAt));
  };

  // Shortcuts and the command menu, while nothing is open on top.
  useControls("calendar", {
    step, today: () => goTo(Date.now()), add, calendars: () => setChoosing(tapped()),
    view: (next) => (split && next === "agenda" ? undefined : setMode(next)),
  }, !(event || picking || writing || choosing));

  // An event or a day another screen asked for.
  const asked = useUi((u) => u.eventCreate);
  const focusDay = useUi((u) => u.calendarFocusDay);
  useEffect(() => {
    if (!asked) return;
    useUi.getState().set({ eventCreate: null });
    // Never over something half written.
    setWritingState((now) => now ?? { draft: eventDraft(asked, nextHour()), side: "right" });
  }, [asked]);
  useEffect(() => {
    if (focusDay == null) return;
    useUi.getState().set({ calendarFocusDay: null });
    goTo(focusDay);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusDay]);

  // Never over a fold: a sheet stays on the side it was opened from.
  const sideRegion = (side: Side): Rect => {
    if (region !== box) return region;
    if (!split) {
      if (box.width < HALVES) return box;
      const width = Math.max(SHEET_MIN, box.width / 2);
      return { ...box, width, x: side === "left" ? box.x : box.x + box.width - width };
    }
    return side === "left"
      ? { ...box, width: agendaWidth }
      : { ...box, x: box.x + box.width - gridWidth, width: gridWidth };
  };

  // Where the tabs float over the screen, the calendar's own tab changes the view and "New event" is beside it.
  const inBar = !deck && !split && layout.nav === "bottom" && !layout.side && layout.panes === 1 && layout.posture !== "tabletop";
  useLayoutEffect(() => {
    if (!inBar) return;
    useCalendarView.setState({ mode, modes: MODES });
    return () => useCalendarView.setState({ mode: null });
  }, [inBar, mode]);

  // The switch and "New event" sit under the thumb wherever there is height for it.
  const dock = !inBar && !deck && !split && (layout.size === "compact" || !layout.short);
  const dockRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = document.documentElement.style;
    root.setProperty("--own-bar", `${dockRef.current?.offsetHeight ?? 0}px`);
    return () => void root.removeProperty("--own-bar");
  }, [dock]);
  // Beside the rail it sits at the right of the header, like Compose over the inbox; without one, under the thumb.
  const rail = layout.nav !== "bottom" && layout.posture !== "tabletop";
  const create = <MainButton icon={Plus} label={t("calendarScreen.newEvent")} names={names && rail && box.width >= 820} className={c.create} aria-haspopup="dialog" onClick={add} />;
  const book = split && !!fold;
  const switcher = (fullWidth: boolean) => (
    <SegmentedControl
      label={t("calendarScreen.views")}
      fullWidth={fullWidth}
      value={grid}
      onValueChange={(next) => setMode(next as Mode)}
      options={modes.map((m) => ({ value: m, label: t(`calendarScreen.${m}`) }))}
    />
  );
  const unit = grid === "week" ? "week" : "day";
  const stepName = (way: "previous" | "next") => (grid === "month" ? t(`calendarScreen.${way}Month`) : t(`calendar:board.${way}_${unit}`));
  const steps = (
    <>
      <IconAction icon={ChevronLeft} label={stepName("previous")} onClick={() => step(-1)} />
      <IconAction icon={ChevronRight} label={stepName("next")} onClick={() => step(1)} />
    </>
  );
  const month = monthYear(grid === "week" ? week[3] : day, box.width < 460);

  const agendaPane = (
    <div ref={agendaRef} className={s.scroll} style={{ position: "relative" }}>
      <Agenda
        events={agenda.data ?? []}
        days={agendaDays}
        today={today}
        now={now}
        loading={agenda.isLoading}
        onOpen={(ev) => setEvent({ ev, side: tapped() })}
        onEarlier={() => setRange((r) => ({ from: addDays(r.from, -14), days: r.days + 14 }))}
        onLater={() => setRange((r) => ({ ...r, days: r.days + PAGE }))}
      />
    </div>
  );
  const gridPane = grid === "month" ? (
    <Month
      days={gridDays}
      day={day}
      today={today}
      now={now}
      events={shown}
      wide={gridWidth >= 700 && !layout.short}
      list={!split}
      onDay={goTo}
      onOpen={(ev) => setEvent({ ev, side: tapped() })}
      onRange={(from, to) => setWriting(from === to
        ? newEvent(new Date(from).setHours(9))
        : eventDraft({ prefill: { startsAt: from, endsAt: startOfDayMs(to, 1), allDay: true } }, from))}
    />
  ) : (
    <>
      {grid === "day" && (
        <div className={c.days} style={{ gridTemplateColumns: "repeat(7, minmax(0, 1fr))" }}>
          {week.map((d) => <DayButton key={d} day={d} today={today} chosen={d === day} label={fullDate(d)} onClick={() => goTo(d)} />)}
        </div>
      )}
      <Grid
        days={gridDays}
        events={shown}
        today={today}
        now={now}
        narrow={grid === "week" && gridWidth < 560}
        onOpen={(ev) => setEvent({ ev, side: tapped() })}
        onDay={(d) => { goTo(d); setMode("day"); }}
        onSlot={(at) => setWriting(newEvent(at))}
        onStep={step}
        onRange={(from, to) => setWriting(eventDraft({ prefill: { startsAt: from, endsAt: to } }, from))}
        // Shown in its form first: guests may hear of it, so saving is a tap of its own.
        onMove={(ev, from, to) => {
          const draft = eventDraft(eventEditorState(ev), ev.startsAt);
          setWriting({ ...draft, when: { ...draft.when, ...eventTimeFields(from, to) } });
        }}
        canMove={(ev) => isDraggable(ev) && !calendars?.find((x) => x.id === ev.calendarId)?.readOnly}
      />
    </>
  );

  return (
    <section ref={ref} aria-label={t("nav.calendar")} className={`${s.screen} ${c.root}`} data-clock={clockStyle()}
      onPointerDownCapture={(e) => { tap.current = { x: e.clientX, at: performance.now() }; }}>
      <header className={`${s.bar} ${book ? c.bookBar : ""}`} data-short={layout.short || undefined}>
        <Half book={book} width={fold?.left} side="left">
        <Button type="button" variant="ghost" className={c.month} aria-haspopup="dialog" aria-label={t("calendarScreen.pickDate", { month })} onClick={() => setPicking(tapped())}>
          {month}
          <ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" />
        </Button>
        <span className={s.space} />
        {!book && !deck && !dock && !inBar && switcher(false)}
        <IconAction icon={ListChecks} label={t("calendar:calendars")} aria-haspopup="dialog" onClick={() => setChoosing(tapped())} />
        <Button type="button" variant="ghost" aria-label={t("calendar:today")} title={t("calendar:today")} className={s.icon} onClick={() => goTo(Date.now())}>
          <TodayIcon day={new Date(today).getDate()} />
        </Button>
        {!book && !deck && grid !== "agenda" && steps}
        {!deck && (rail || !dock) && !inBar && create}
        </Half>
        {book && <span aria-hidden="true" className={c.fold} style={{ width: fold!.gap, alignSelf: "stretch" }} />}
        {book && <Half book side="right">{switcher(false)}<span className={s.space} />{steps}</Half>}
      </header>

      {failed ? (
        <EmptyState
          icon={<CalendarX2 size={24} strokeWidth={1.75} />}
          title={t("calendarScreen.loadFailed")}
          description={t("calendarScreen.loadFailedHint")}
          action={<Button type="button" onClick={() => { void agenda.refetch(); void around.refetch(); }}>{t("retry")}</Button>}
        />
      ) : split ? (
        <div className={c.split}>
          <div className={c.side} style={{ width: agendaWidth }}>{agendaPane}</div>
          {fold && <div aria-hidden="true" className={c.fold} style={{ width: fold.gap }} />}
          <div className={c.main}>{gridPane}</div>
          {!fold && (
            <PaneDivider
              label={t("divider.agenda")}
              x={agendaWidth}
              min={AGENDA_MIN}
              max={agendaMax}
              total={box.width}
              onMove={(x) => setPane(layout.spot, "agenda", x)}
              onEnd={saveLook}
              onReset={() => {
                setPane(layout.spot, "agenda", null);
                saveLook();
              }}
            />
          )}
        </div>
      ) : (
        <div className={c.main}>{mode === "agenda" ? agendaPane : gridPane}</div>
      )}

      {dock && <div ref={dockRef} className={c.dock}>{switcher(true)}{!rail && !layout.side && create}</div>}
      {deck && (
        <InDeck>
          <div className={c.deck}>
            {switcher(true)}
            <div className={c.deckRow}>
              {steps}
              <Button type="button" variant="secondary" onClick={() => goTo(Date.now())}>{t("calendar:today")}</Button>
              {create}
            </div>
          </div>
        </InDeck>
      )}

      {choosing && <Calendars region={sideRegion(choosing)} onClose={() => setChoosing(null)} />}
      {picking && <DatePicker day={day} region={sideRegion(picking)} onClose={() => setPicking(null)} onPick={goTo} />}
      {writing && (
        <EventForm
          start={writing.draft}
          region={sideRegion(writing.side)}
          onClose={() => setWritingState(null)}
          onSaved={goTo}
          onDropped={(draft) => useUi.getState().pushToast({
            kind: "info", message: t("calendarScreen.dropped"), actionLabel: t("undo"), durationMs: 6000,
            onAction: () => setWriting(draft),
          })}
        />
      )}
      {event && <EventSheet event={event.ev} region={sideRegion(event.side)} onClose={() => setEvent(null)} onEdit={edit} />}
    </section>
  );
}
