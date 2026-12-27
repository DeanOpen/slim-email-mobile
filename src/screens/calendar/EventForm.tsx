import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CalendarDays } from "lucide-react";
import { Button } from "@kit/button/button";
import { Input } from "@kit/input/input";
import { Select } from "@kit/select/select";
import { Switch } from "@kit/switch/switch";
import { TagInput } from "@kit/tag-input/tag-input";
import { Textarea } from "@kit/textarea/textarea";
import { TimePicker } from "@kit/time-picker/time-picker";
import { errorMessage } from "@core/ipc/errors";
import {
  changeAllDay, changeEventEndTime, dateInput, eventTimeFields, eventTimeRange, moveEventDate, moveEventStartTime,
} from "@core/lib/eventFormTime";
import { useAccounts, useCalendars, useCreateEvent } from "@core/queries/hooks";
import { useUi } from "@core/stores/ui";
import type { Rect } from "../../layout/layout";
import { DatePicker } from "./DatePicker";
import { clockStyle, shortDate } from "./dates";
import { PaneSheet } from "./PaneSheet";
import c from "./calendar.module.css";
import s from "./screen.module.css";

/** What has been typed so far; kept when the form closes so it can come back. */
export interface EventDraft {
  title: string;
  when: ReturnType<typeof eventTimeFields>;
  people: string[];
  place: string;
  link: string;
  notes: string;
  /** "cal:<id>" for a calendar, "acct:<id>" for an account without one. */
  target: string | null;
}

export const newEvent = (startsAt: number): EventDraft => ({
  title: "", when: eventTimeFields(startsAt), people: [], place: "", link: "", notes: "", target: null,
});

const noon = (date: string) => new Date(`${date}T12:00`).getTime();
const isEmail = (s: string) => /^[^\s@]+@[^\s@]+$/.test(s);

export function EventForm({
  start, region, onClose, onCreated, onDropped,
}: { start: EventDraft; region: Rect; onClose: () => void; onCreated: (day: number) => void; onDropped: (draft: EventDraft) => void }) {
  const { t } = useTranslation("mobile");
  const [draft, setDraft] = useState(start);
  const [picking, setPicking] = useState<"date" | "endDate" | null>(null);
  const { data: accounts } = useAccounts();
  const { data: calendars } = useCalendars();
  const account = useUi((u) => u.accountFilter);
  const create = useCreateEvent();
  const saved = useRef(false);
  const set = (part: Partial<EventDraft>) => setDraft((d) => ({ ...d, ...part }));
  const { when } = draft;
  const range = eventTimeRange(when);

  const targets = useMemo(() => (accounts ?? []).flatMap((a) => {
    const own = (calendars ?? []).filter((x) => x.accountId === a.id && x.enabled && !x.readOnly);
    if (own.length === 0) return [{ value: `acct:${a.id}`, label: a.email, detail: t("calendar:create.localOnly"), accountId: a.id, calendarId: null, first: true }];
    const main = own.find((x) => x.isDefault) ?? own[0];
    return own.map((x) => ({ value: `cal:${x.id}`, label: x.displayName ?? x.url, detail: a.email, accountId: a.id, calendarId: x.id as number | null, first: x === main }));
  }), [accounts, calendars, t]);
  const target = targets.find((x) => x.value === draft.target)
    ?? targets.find((x) => x.first && x.accountId === account)
    ?? targets.find((x) => x.first);

  const wrong = draft.people.filter((p) => !isEmail(p));
  const guests = draft.people.filter(isEmail);

  const save = (close: () => void) => {
    if (!target || !range || !draft.title.trim() || create.isPending) return;
    create.mutate(
      {
        accountId: target.accountId,
        calendarId: target.calendarId,
        summary: draft.title.trim(),
        description: draft.notes.trim() || null,
        location: draft.place.trim() || null,
        joinUrl: draft.link.trim() || null,
        ...range,
        allDay: when.allDay,
        attendees: guests.map((email) => ({ name: null, email })),
      },
      {
        onSuccess: () => {
          saved.current = true;
          close();
          onCreated(range.startsAt);
          useUi.getState().pushToast({
            kind: "info",
            message: guests.length ? t("calendar:created.withInvites", { count: guests.length }) : t("calendar:created.plain"),
          });
        },
        onError: (err) => useUi.getState().pushToast({ kind: "error", message: errorMessage(err) }),
      },
    );
  };

  const leave = () => {
    if (!saved.current && JSON.stringify(draft) !== JSON.stringify(start)) onDropped(draft);
    onClose();
  };

  const day = (field: "date" | "endDate", label: string) => (
    <div className={c.field}>
      <span id={`event-${field}`}>{label}</span>
      <Button type="button" variant="secondary" aria-haspopup="dialog" aria-describedby={`event-${field}`} onClick={() => setPicking(field)}>
        <CalendarDays size={16} strokeWidth={1.75} className={c.fieldIcon} aria-hidden="true" />
        {shortDate(noon(when[field]))}
      </Button>
    </div>
  );

  return (
    <PaneSheet title={t("calendar:create.title")} region={region} onClose={leave}>
      {(close) => (
        <form className={c.form} onSubmit={(e) => { e.preventDefault(); save(close); }}>
          <Input label={t("calendar:create.summary")} placeholder={t("calendar:create.summaryPlaceholder")} value={draft.title} onChange={(e) => set({ title: e.target.value })} autoComplete="off" enterKeyHint="done" />
          <label className={c.switch}>
            <span>{t("calendar:allDay")}</span>
            <Switch aria-label={t("calendar:allDay")} checked={when.allDay} onCheckedChange={(on) => set({ when: changeAllDay(when, on) })} />
          </label>
          <div className={c.pair} data-single={when.allDay || undefined}>
            {day("date", t("calendar:create.startDate"))}
            {!when.allDay && <TimePicker label={t("calendar:create.start")} value={when.time} format={clockStyle()} onChange={(time) => set({ when: moveEventStartTime(when, time) })} />}
          </div>
          <div className={c.pair} data-single={when.allDay || undefined}>
            {day("endDate", t("calendar:create.endDate"))}
            {!when.allDay && <TimePicker label={t("calendar:create.end")} value={when.endTime} format={clockStyle()} onChange={(time) => set({ when: changeEventEndTime(when, time) })} />}
          </div>
          {!range && <p role="alert" className={c.wrong}>{t("calendarScreen.endsEarly")}</p>}
          <TagInput label={t("calendar:create.attendees")} placeholder={t("calendarScreen.addEmail")} description={t("calendar:create.attendeesHint")} value={draft.people} onValueChange={(people) => set({ people })} />
          {wrong.length > 0 && <p role="alert" className={c.wrong}>{t("calendar:create.attendeesInvalid", { count: wrong.length, list: wrong.join(", ") })}</p>}
          <Input label={t("calendar:create.location")} placeholder={t("calendar:create.locationPlaceholder")} value={draft.place} onChange={(e) => set({ place: e.target.value })} />
          <Input label={t("calendar:create.joinUrl")} type="url" inputMode="url" placeholder="https://" value={draft.link} onChange={(e) => set({ link: e.target.value })} />
          <Textarea label={t("calendar:create.section.notes")} rows={3} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} />
          {targets.length > 1 && target && (
            <Select label={t("calendar:create.calendar")} value={target.value} onValueChange={(value) => set({ target: value })} options={targets} />
          )}
          <div className={c.save}>
            <Button type="submit" size="lg" className={s.wide} loading={create.isPending} disabled={!draft.title.trim() || !range || !target}>
              {t(guests.length ? "calendar:create.saveInvite" : "calendar:create.save")}
            </Button>
          </div>
          {picking && (
            <DatePicker
              day={noon(when[picking])}
              region={region}
              onClose={() => setPicking(null)}
              onPick={(at) => {
                const date = dateInput(at);
                set({ when: picking === "date" ? moveEventDate(when, date) : { ...when, endDate: date } });
              }}
            />
          )}
        </form>
      )}
    </PaneSheet>
  );
}
