import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CalendarDays, Sparkles, Video } from "lucide-react";
import { Button } from "@kit/button/button";
import { Input } from "@kit/input/input";
import { Select } from "@kit/select/select";
import { Switch } from "@kit/switch/switch";
import { TagInput } from "@kit/tag-input/tag-input";
import { Textarea } from "@kit/textarea/textarea";
import { TimePicker } from "@kit/time-picker/time-picker";
import { call } from "@core/ipc/commands";
import { errorMessage } from "@core/ipc/errors";
import {
  changeAllDay, changeEventEndTime, dateInput, eventTimeFields, eventTimeRange, moveEventDate, moveEventStartTime,
} from "@core/lib/eventFormTime";
import { parseQuickAdd } from "@core/lib/quickadd";
import { useAccounts, useCalendars, useCreateEvent, useUpdateEvent } from "@core/queries/hooks";
import { useUi } from "@core/stores/ui";
import type { Rect } from "../../layout/layout";
import { DatePicker } from "./DatePicker";
import { clock, clockStyle, shortDate } from "./dates";
import { guestsOf, isEmail, textOf, type EventDraft } from "./draft";
import { PaneSheet } from "./PaneSheet";
import c from "./calendar.module.css";
import s from "./screen.module.css";

const noon = (date: string) => new Date(`${date}T12:00`).getTime();

export function EventForm({
  start, region, onClose, onSaved, onDropped,
}: { start: EventDraft; region: Rect; onClose: () => void; onSaved: (day: number) => void; onDropped: (draft: EventDraft) => void }) {
  const { t } = useTranslation("mobile");
  const [draft, setDraft] = useState(start);
  const [picking, setPicking] = useState<"date" | "endDate" | null>(null);
  const { data: accounts } = useAccounts();
  const { data: calendars } = useCalendars();
  const account = useUi((u) => u.accountFilter);
  const create = useCreateEvent();
  const update = useUpdateEvent();
  const saving = create.isPending || update.isPending;
  const [meeting, setMeeting] = useState(false);
  const saved = useRef(false);
  const set = (part: Partial<EventDraft>) => setDraft((d) => ({ ...d, ...part }));
  const { when, edit } = draft;
  const range = eventTimeRange(when, edit?.was);

  const targets = useMemo(() => (accounts ?? []).flatMap((a) => {
    const own = (calendars ?? []).filter((x) => x.accountId === a.id && x.enabled && !x.readOnly);
    if (own.length === 0) return [{ value: `acct:${a.id}`, label: a.email, detail: t("calendar:create.localOnly"), accountId: a.id, calendarId: null, first: true }];
    const main = own.find((x) => x.isDefault) ?? own[0];
    return own.map((x) => ({ value: `cal:${x.id}`, label: x.displayName ?? x.url, detail: a.email, accountId: a.id, calendarId: x.id as number | null, first: x === main }));
  }), [accounts, calendars, t]);
  const target = targets.find((x) => x.value === draft.target)
    ?? targets.find((x) => x.first && x.accountId === (draft.accountId ?? account))
    ?? targets.find((x) => x.first);

  const wrong = draft.people.filter((p) => !isEmail(p));
  const guests = guestsOf(draft);
  // An event stays in the calendar it is in.
  const accountId = edit?.was.accountId ?? target?.accountId ?? null;
  const microsoft = accounts?.find((a) => a.id === accountId)?.provider === "microsoft";
  // "Lunch with Sam tomorrow 1pm" in the title: offer to put the time where it belongs.
  const said = useMemo(() => (edit ? null : parseQuickAdd(draft.title)), [edit, draft.title]);
  const heard = said?.summary.trim() && said.summary.trim() !== draft.title.trim() ? said : null;

  const addMeeting = async () => {
    if (accountId == null || !range) return;
    setMeeting(true);
    const say = useUi.getState().pushToast;
    try {
      const { joinUrl } = await call("create_teams_meeting", {
        accountId, subject: draft.title.trim() || t("calendar:create.teamsMeeting"), startMs: range.startsAt, endMs: range.endsAt,
      });
      set({ link: joinUrl });
      say({ kind: "info", message: t("calendar:create.teamsAdded") });
    } catch (err) {
      say({ kind: "error", message: t("calendar:create.teamsError", { error: errorMessage(err) }) });
    } finally {
      setMeeting(false);
    }
  };

  const save = (close: () => void) => {
    if (accountId == null || !range || !draft.title.trim() || saving) return;
    const args = {
      accountId,
      calendarId: edit ? null : target?.calendarId ?? null,
      summary: textOf(draft.title, edit?.was.summary) ?? "",
      description: textOf(draft.notes, edit?.was.description),
      location: textOf(draft.place, edit?.was.location),
      joinUrl: textOf(draft.link, edit?.was.joinUrl),
      ...range,
      allDay: when.allDay,
      attendees: guests,
    };
    const done = {
      onSuccess: () => {
        saved.current = true;
        close();
        onSaved(range.startsAt);
        const key = edit ? "updated" : "created";
        useUi.getState().pushToast({
          kind: "info",
          message: guests.length ? t(`calendar:${key}.withInvites`, { count: guests.length }) : t(`calendar:${key}.plain`),
        });
      },
      onError: (err: unknown) => void useUi.getState().pushToast({ kind: "error", message: errorMessage(err) }),
    };
    if (edit) update.mutate({ ...args, eventId: edit.id, expected: edit.expected, notify: true }, done);
    else create.mutate(args, done);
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
    <PaneSheet title={t(edit ? (edit.series ? "calendar:edit.seriesTitle" : "calendar:edit.title") : "calendar:create.title")} region={region} onClose={leave}>
      {(close) => (
        <form className={c.form} onSubmit={(e) => { e.preventDefault(); save(close); }}>
          <Input label={t("calendar:create.summary")} placeholder={t("calendar:create.summaryPlaceholder")} value={draft.title} onChange={(e) => set({ title: e.target.value })} autoComplete="off" enterKeyHint="done" />
          {heard && (
            <Button type="button" variant="secondary" className={c.heard} onClick={() => set({ title: heard.summary, when: eventTimeFields(heard.startsAt, heard.endsAt, heard.allDay) })}>
              <Sparkles size={16} strokeWidth={1.75} aria-hidden="true" />
              {t("calendarScreen.useWhen", { when: heard.allDay ? shortDate(heard.startsAt) : `${shortDate(heard.startsAt)}, ${clock(heard.startsAt)}` })}
            </Button>
          )}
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
          <div className={c.linkRow}>
            <Input label={t("calendar:create.joinUrl")} type="url" inputMode="url" placeholder="https://" value={draft.link} onChange={(e) => set({ link: e.target.value })} />
            {microsoft && !draft.link && (
              <Button type="button" variant="secondary" loading={meeting} disabled={!range} onClick={() => void addMeeting()}>
                <Video size={18} strokeWidth={1.75} aria-hidden="true" />
                {t("calendarScreen.teamsMade")}
              </Button>
            )}
          </div>
          <Textarea label={t("calendar:create.section.notes")} rows={3} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} />
          {!edit && targets.length > 1 && target && (
            <Select label={t("calendar:create.calendar")} value={target.value} onValueChange={(value) => set({ target: value })} options={targets} />
          )}
          <div className={c.save}>
            <Button type="submit" size="lg" className={s.wide} loading={saving} disabled={!draft.title.trim() || !range || accountId == null}>
              {t(`calendar:${edit ? "edit" : "create"}.${guests.length ? "saveInvite" : "save"}`)}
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
