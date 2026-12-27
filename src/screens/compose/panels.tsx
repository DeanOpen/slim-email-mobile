import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Check, PenLine, TextQuote } from "lucide-react";
import type { Signature, Snippet } from "@core/ipc/types";
import { useNow } from "@core/components/calendar/useNow";
import { availabilityDays, computeFreeSlots, DEFAULT_SLOT_OPTIONS, formatSlotsHtml, groupSlotsByDay } from "@core/lib/availability";
import { startOfDayMs } from "@core/lib/calendarGrid";
import { dateLocale } from "@core/lib/dateLocale";
import { availabilityEventsQuery } from "@core/queries/availability";
import { useSnippets } from "@core/queries/hooks";
import { Button } from "@kit/button/button";
import { SearchField } from "@kit/search-field/search-field";
import { Select } from "@kit/select/select";
import { Skeleton } from "@kit/skeleton/skeleton";
import { closeSheet } from "../../state/mobile";
import { TextButton } from "../../ui/basics";
import { SheetRow } from "../../ui/Sheet";
import { clock, fullDate } from "../calendar/dates";

const Note = ({ children }: { children: ReactNode }) => <p className="py-3 text-muted">{children}</p>;

export function Snippets({ onPick }: { onPick: (snippet: Snippet) => void }) {
  const { t } = useTranslation();
  const { data: all, isPending } = useSnippets();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = (all ?? []).filter((x) => `${x.name} ${x.shortcut ?? ""} ${x.bodyText}`.toLowerCase().includes(q)).sort((a, b) => b.usageCount - a.usageCount);
  if (isPending) return <Skeleton lines={4} label={t("common:loading")} />;
  if (!all?.length) return <Note>{t("compose:noSnippets")}</Note>;
  return (
    <>
      {all.length > 6 && <div className="pb-2"><SearchField label={t("mobile:findSnippet")} value={query} onValueChange={setQuery} /></div>}
      {shown.map((x) => (
        <SheetRow
          key={x.id}
          icon={<TextQuote size={22} strokeWidth={1.75} />}
          label={x.name}
          note={x.bodyText.replace(/\s+/g, " ")}
          detail={x.shortcut ? `;${x.shortcut}` : undefined}
          onClick={() => { closeSheet(); onPick(x); }}
        />
      ))}
      {shown.length === 0 && <Note>{t("compose:noSnippets")}</Note>}
    </>
  );
}

export function Signatures({ list, active, onPick }: { list: Signature[]; active: string | null; onPick: (id: string | null) => void }) {
  const { t } = useTranslation("compose");
  const row = (id: string | null, name: string) => (
    <SheetRow
      key={id ?? "none"}
      icon={id === active ? <Check size={22} strokeWidth={1.75} /> : <PenLine size={22} strokeWidth={1.75} />}
      label={name}
      active={id === active}
      onClick={() => { closeSheet(); onPick(id); }}
    />
  );
  return <>{list.map((x) => row(x.id, x.name))}{row(null, t("signature.none"))}</>;
}

/** Free times from the calendar; the ones left on go into the email. */
export function Availability({ onInsert }: { onInsert: (html: string) => void }) {
  const { t } = useTranslation("calendar");
  const [minutes, setMinutes] = useState(30);
  const [days, setDays] = useState(5);
  const [off, setOff] = useState<ReadonlySet<number>>(new Set());
  const now = useNow();
  const range = useMemo(() => {
    const dates = availabilityDays({ now, days, skipWeekends: DEFAULT_SLOT_OPTIONS.skipWeekends });
    return { startMs: dates[0], endMs: startOfDayMs(dates.at(-1)!, 1) };
  }, [now, days]);
  const query = useQuery(availabilityEventsQuery(range));
  // Old answers could offer a time that has been taken since.
  const events = query.isSuccess && !query.isPlaceholderData && query.fetchStatus === "idle" ? query.data : null;
  const slots = events ? computeFreeSlots(events, { ...DEFAULT_SLOT_OPTIONS, now, days, durationMin: minutes }) : [];
  const chosen = slots.filter((x) => !off.has(x.start));
  const toggle = (start: number) => setOff((all) => {
    const next = new Set(all);
    if (!next.delete(start)) next.add(start);
    return next;
  });
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3">
        <Select label={t("create.duration")} value={String(minutes)} onValueChange={(v) => setMinutes(Number(v))} options={[15, 30, 45, 60].map((m) => ({ value: String(m), label: t("availability.minutes", { count: m }) }))} />
        <Select label={t("availability.days")} value={String(days)} onValueChange={(v) => setDays(Number(v))} options={[3, 5, 7, 10].map((d) => ({ value: String(d), label: t("availability.daysOption", { count: d }) }))} />
      </div>
      {query.isError ? (
        <div className="flex items-center gap-3">
          <p className="flex-1 text-muted">{t("mobile:calendarFailed")}</p>
          <TextButton onClick={() => void query.refetch()}>{t("mobile:retry")}</TextButton>
        </div>
      ) : !events ? <Skeleton lines={5} label={t("mobile:calendarLoading")} />
        : slots.length === 0 ? <p className="text-muted">{t("availability.none")}</p>
          : [...groupSlotsByDay(slots)].map(([day, list]) => (
            <section key={day}>
              <h3 className="pb-2 text-sm font-medium text-muted">{fullDate(day)}</h3>
              <div className="flex flex-wrap gap-2">
                {list.map((x) => {
                  const on = !off.has(x.start);
                  return (
                    <Button key={x.start} variant="secondary" aria-pressed={on} className={on ? "bg-chosen! text-accent!" : "text-muted!"} onClick={() => toggle(x.start)}>
                      {clock(x.start)} – {clock(x.end)}
                    </Button>
                  );
                })}
              </div>
            </section>
          ))}
      <Button
        size="lg"
        disabled={chosen.length === 0}
        onClick={() => {
          closeSheet();
          onInsert(formatSlotsHtml(chosen, dateLocale(), t("availability.leadIn")));
        }}
      >
        {t("availability.insert", { count: chosen.length })}
      </Button>
    </div>
  );
}
