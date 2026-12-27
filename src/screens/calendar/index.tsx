import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CalendarCheck, CalendarX2, ChevronDown, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type { CalendarEvent } from "@core/ipc/types";
import { addDays, startOfDayMs, startOfWeekMs } from "@core/lib/calendarGrid";
import { useSettings, useVisibleCalendarEvents } from "@core/queries/hooks";
import { useUi } from "@core/stores/ui";
import { useNow } from "@core/components/calendar/useNow";
import type { Rect } from "../../layout/layout";
import { InDeck, useDeck } from "../../ui/deck";
import { Button } from "@kit/button/button";
import SegmentedControl from "@kit/segmented-control/segmented-control";
import { EmptyState } from "../../kit/empty-state/empty-state";
import { PaneDivider } from "../../kit/pane-divider/pane-divider";
import { saveLook, setPane, useLook } from "../../state/look";
import { Agenda } from "./Agenda";
import { IconAction } from "./bits";
import { DatePicker } from "./DatePicker";
import { clockStyle, fullDate, monthYear } from "./dates";
import { EventForm, newEvent, type EventDraft } from "./EventForm";
import { EventSheet } from "./EventSheet";
import { DayButton, Grid } from "./Grid";
import { usePane } from "./usePane";
import c from "./calendar.module.css";
import s from "./screen.module.css";
import "./strings";

export interface ScreenProps {
  onOpenThread: (threadId: number) => void;
  onCompose: (draftId?: number) => void;
  onBack?: () => void;
}

type Mode = "agenda" | "day" | "week";
const MODES: Mode[] = ["agenda", "day", "week"];
const MODE_KEY = "slimmail.calendarView";
const SIDE_BY_SIDE = 800;
const AGENDA = 340, AGENDA_MIN = 260, GRID_MIN = 420;
const PAGE = 28;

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
  const weekStart = settings?.calendarWeekStart ?? "monday";

  const [mode, setModeState] = useState(savedMode);
  const [day, setDay] = useState(today);
  const [range, setRange] = useState({ from: today, days: PAGE });
  const [event, setEvent] = useState<{ ev: CalendarEvent; side: "left" | "right" } | null>(null);
  const [picking, setPicking] = useState(false);
  const [writing, setWriting] = useState<EventDraft | null>(null);
  const agendaRef = useRef<HTMLDivElement>(null);

  // With room for both, the agenda stays put and the grid sits beside it.
  const split = layout.posture !== "tabletop" && (!!fold || box.width >= SIDE_BY_SIDE);
  const grid = split && mode === "agenda" ? "week" : mode;
  const modes = split ? MODES.slice(1) : MODES;
  const wanted = useLook((l) => l.panes[layout.size]?.agenda) ?? AGENDA;
  const agendaMax = box.width - GRID_MIN;
  const agendaWidth = fold?.left ?? Math.max(AGENDA_MIN, Math.min(agendaMax, wanted));
  const gridWidth = split ? box.width - agendaWidth - (fold?.gap ?? 0) : box.width;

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
  const step = (delta: 1 | -1) => goTo(addDays(day, grid === "week" ? delta * 7 : delta));

  const agendaDays = useMemo(() => Array.from({ length: range.days }, (_, i) => startOfDayMs(range.from, i)), [range]);
  const week = useMemo(() => {
    const start = startOfWeekMs(day, weekStart);
    return Array.from({ length: 7 }, (_, i) => startOfDayMs(start, i));
  }, [day, weekStart]);
  const gridDays = useMemo(() => (grid === "week" ? week : [day]), [grid, week, day]);

  const showAgenda = split || mode === "agenda";
  const agenda = useVisibleCalendarEvents(range.from, addDays(range.from, range.days), showAgenda);
  const around = useVisibleCalendarEvents(week[0], startOfDayMs(week[6], 1));
  const shown = useMemo(() => {
    const end = startOfDayMs(gridDays.at(-1)!, 1);
    return (around.data ?? []).filter((e) => e.startsAt < end && (e.endsAt ?? e.startsAt + 1) > gridDays[0]);
  }, [around.data, gridDays]);
  const failed = (showAgenda && agenda.isError) || around.isError;

  // The next full hour today, nine in the morning on any other day.
  const add = () => setWriting(newEvent(day === today ? new Date(Date.now() + 3_600_000).setMinutes(0, 0, 0) : new Date(day).setHours(9)));

  // The keyboard layer: arrows, T for today, B for a new event, D and W for the view.
  const keys = useRef<Record<string, () => void>>({});
  keys.current = {
    ArrowLeft: () => step(-1), ArrowRight: () => step(1), t: () => goTo(Date.now()), b: add,
    a: () => !split && setMode("agenda"), d: () => setMode("day"), w: () => setMode("week"),
  };
  const busy = !!event || picking || !!writing;
  useEffect(() => {
    if (busy) return;
    const press = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as Element | null)?.closest?.("input, textarea, select, [contenteditable=true]")) return;
      const run = keys.current[e.key];
      if (!run) return;
      e.preventDefault();
      run();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [busy]);

  // Never over a fold: a sheet stays on the side it was opened from.
  const sideRegion = (side: "left" | "right"): Rect => {
    if (!split || region !== box) return region;
    return side === "left"
      ? { ...box, width: agendaWidth }
      : { ...box, x: box.x + box.width - gridWidth, width: gridWidth };
  };

  // The switch and "New event" sit under the thumb wherever there is height for it.
  const dock = !deck && !split && (layout.size === "compact" || !layout.short);
  // Beside the rail it sits at the right of the header, like Compose over the inbox; without one, under the thumb.
  const rail = layout.nav !== "bottom" && layout.posture !== "tabletop";
  const roomy = box.width >= (dock ? 520 : 740);
  const create = rail && roomy ? (
    <Button type="button" aria-haspopup="dialog" onClick={add}>
      <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
      {t("calendarScreen.newEvent")}
    </Button>
  ) : (
    <IconAction icon={Plus} variant="primary" label={t("calendarScreen.newEvent")} aria-haspopup="dialog" onClick={add} />
  );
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
  const steps = (
    <>
      <IconAction icon={ChevronLeft} label={t(`calendar:board.previous_${unit}`)} onClick={() => step(-1)} />
      <IconAction icon={ChevronRight} label={t(`calendar:board.next_${unit}`)} onClick={() => step(1)} />
    </>
  );
  const month = monthYear(grid === "week" ? week[3] : day);

  const agendaPane = (
    <div ref={agendaRef} className={s.scroll} style={{ position: "relative" }}>
      <Agenda
        events={agenda.data ?? []}
        days={agendaDays}
        today={today}
        now={now}
        loading={agenda.isLoading}
        onOpen={(ev) => setEvent({ ev, side: "left" })}
        onEarlier={() => setRange((r) => ({ from: addDays(r.from, -14), days: r.days + 14 }))}
        onLater={() => setRange((r) => ({ ...r, days: r.days + PAGE }))}
      />
    </div>
  );
  const gridPane = (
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
        onOpen={(ev) => setEvent({ ev, side: "right" })}
        onDay={(d) => { goTo(d); setMode("day"); }}
        onStep={step}
      />
    </>
  );

  return (
    <section ref={ref} aria-label={t("nav.calendar")} className={`${s.screen} ${c.root}`} data-clock={clockStyle()}>
      <header className={s.bar} data-short={layout.short || undefined}>
        <Button type="button" variant="ghost" className={c.month} aria-haspopup="dialog" aria-label={t("calendarScreen.pickDate", { month })} onClick={() => setPicking(true)}>
          {month}
          <ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" />
        </Button>
        <span className={s.space} />
        {!deck && !dock && switcher(false)}
        <IconAction icon={CalendarCheck} label={t("calendar:today")} onClick={() => goTo(Date.now())} />
        {!deck && grid !== "agenda" && steps}
        {!deck && (rail || !dock) && create}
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
              onMove={(x) => setPane(layout.size, "agenda", x)}
              onEnd={saveLook}
              onReset={() => {
                setPane(layout.size, "agenda", null);
                saveLook();
              }}
            />
          )}
        </div>
      ) : (
        <div className={c.main}>{mode === "agenda" ? agendaPane : gridPane}</div>
      )}

      {dock && <div className={c.dock}>{switcher(true)}{!rail && create}</div>}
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

      {picking && <DatePicker day={day} region={sideRegion("left")} onClose={() => setPicking(false)} onPick={goTo} />}
      {writing && (
        <EventForm
          start={writing}
          region={sideRegion("right")}
          onClose={() => setWriting(null)}
          onCreated={goTo}
          onDropped={(draft) => useUi.getState().pushToast({
            kind: "info", message: t("calendarScreen.dropped"), actionLabel: t("undo"), durationMs: 6000,
            onAction: () => setWriting(draft),
          })}
        />
      )}
      {event && <EventSheet event={event.ev} region={sideRegion(event.side)} onClose={() => setEvent(null)} />}
    </section>
  );
}
