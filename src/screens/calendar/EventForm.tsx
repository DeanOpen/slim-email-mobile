import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AlignLeft, CalendarDays, Clock, MapPin, Sparkles, Users, Video, type LucideIcon } from "lucide-react";
import { Button } from "@kit/button/button";
import { Input } from "@kit/input/input";
import { Select } from "@kit/select/select";
import { Switch } from "@kit/switch/switch";
import { TagInput } from "@kit/tag-input/tag-input";
import { Textarea } from "@kit/textarea/textarea";
import { TimePicker } from "@kit/time-picker/time-picker";
import { call } from "@core/ipc/commands";
import { errorMessage } from "@core/ipc/errors";
import type { CalendarEvent, CreateEventArgs, MeetingProvider } from "@core/ipc/types";
import {
  changeAllDay, changeEventEndTime, dateInput, eventTimeFields, eventTimeRange, moveEventDate, moveEventStartTime,
} from "@core/lib/eventFormTime";
import { parseQuickAdd } from "@core/lib/quickadd";
import { queryClient } from "@core/queries/client";
import { useAccounts, useCalendars, useCreateEvent, useUpdateEvent } from "@core/queries/hooks";
import { reportEventSync, useMeetingProviders } from "@core/queries/meetings";
import { useUi } from "@core/stores/ui";
import type { Rect } from "../../layout/layout";
import { DatePicker } from "./DatePicker";
import { clock, clockStyle, lengthName, shortDate } from "./dates";
import { guestsOf, isEmail, textOf, type EventDraft } from "./draft";
import { PaneSheet } from "./PaneSheet";
import c from "./calendar.module.css";
import s from "./screen.module.css";

const LENGTHS = [15, 30, 45, 60, 120];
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
  const [connecting, setConnecting] = useState(false);
  const saving = connecting || create.isPending || update.isPending;
  /** Said in the form: a note at the bottom of the screen would be behind it. */
  const [problem, setProblem] = useState("");
  const providersFor = useMeetingProviders();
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
  const providers = providersFor(accountId);
  const hosted = edit?.was.meetingProvider ?? null;
  const [wanted, setWanted] = useState<MeetingProvider | "none">(hosted ?? "none");
  // Another calendar may be on an account that can't create this kind.
  const meeting = wanted === hosted || (wanted !== "none" && providers.includes(wanted)) ? wanted : "none";
  // "Lunch with Sam tomorrow 1pm" in the title: offer to put the time where it belongs.
  const said = useMemo(() => (edit ? null : parseQuickAdd(draft.title)), [edit, draft.title]);
  const heard = said?.summary.trim() && said.summary.trim() !== draft.title.trim() ? said : null;

  // Outlook makes the Teams meeting, so its calendar has to be connected first.
  const unlinked = meeting === "teams" && meeting !== hosted && !!calendars && !calendars.some((x) => x.accountId === accountId);
  const connect = async (id: number): Promise<number | null> => {
    await call("connect_calendar", { args: { accountId: id, kind: "microsoft" } });
    // With a server they arrive here a moment later.
    for (let i = 0; i < 40; i++) {
      const own = (await call("list_calendars", { accountId: id })).filter((x) => x.enabled && !x.readOnly);
      if (own.length) {
        void queryClient.invalidateQueries({ queryKey: ["calendars"] });
        return (own.find((x) => x.isDefault) ?? own[0]).id;
      }
      await new Promise((done) => setTimeout(done, 500));
    }
    throw new Error(t("calendarScreen.connectLate"));
  };

  const save = async (close: () => void) => {
    if (accountId == null || !range || !draft.title.trim() || saving) return;
    setProblem("");
    let calendarId = target?.calendarId ?? null;
    if (unlinked) {
      setConnecting(true);
      try {
        calendarId = await connect(accountId);
      } catch (err) {
        return setProblem(errorMessage(err));
      } finally {
        setConnecting(false);
      }
    }
    const args: CreateEventArgs = {
      accountId,
      calendarId: edit ? null : calendarId,
      summary: textOf(draft.title, edit?.was.summary) ?? "",
      description: textOf(draft.notes, edit?.was.description),
      location: textOf(draft.place, edit?.was.location),
      joinUrl: meeting !== "none" && meeting !== hosted ? null : textOf(draft.link, edit?.was.joinUrl),
      ...range,
      allDay: when.allDay,
      attendees: guests,
      // Left out when it stays as it was.
      onlineMeeting: meeting === (hosted ?? "none") ? undefined : meeting,
    };
    const done = {
      onSuccess: (event: CalendarEvent) => {
        saved.current = true;
        close();
        onSaved(range.startsAt);
        if (reportEventSync(event)) return;
        const key = edit ? "updated" : "created";
        useUi.getState().pushToast({
          kind: "info",
          message: guests.length ? t(`calendar:${key}.withInvites`, { count: guests.length }) : t(`calendar:${key}.plain`),
        });
      },
      onError: (err: unknown) => setProblem(errorMessage(err)),
    };
    if (edit) update.mutate({ ...args, eventId: edit.id, expected: edit.expected, notify: true }, done);
    else create.mutate(args, done);
  };

  const leave = () => {
    if (!saved.current && JSON.stringify(draft) !== JSON.stringify(start)) onDropped(draft);
    onClose();
  };

  // Asked to show a day (from a widget, say): an untouched form gets out of the way, a started one stays.
  const wantedDay = useUi((u) => u.calendarFocusDay);
  useEffect(() => {
    if (wantedDay != null && JSON.stringify(draft) === JSON.stringify(start)) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedDay]);

  const day = (field: "date" | "endDate", label: string) => (
    <Button type="button" variant="ghost" className={c.dayPick} aria-haspopup="dialog" aria-label={`${label}, ${shortDate(noon(when[field]))}`} onClick={() => setPicking(field)}>
      {shortDate(noon(when[field]))}
    </Button>
  );
  const minutes = range ? Math.round((range.endsAt - range.startsAt) / 60_000) : 0;
  // A length that isn't one of the usual ones is still shown.
  const lengths = !minutes || LENGTHS.includes(minutes) || minutes > 1440 ? LENGTHS : [...LENGTHS, minutes].sort((a, b) => a - b);

  return (
    <PaneSheet title={t(edit ? (edit.series ? "calendar:edit.seriesTitle" : "calendar:edit.title") : "calendar:create.title")} region={region} onClose={leave}>
      {(close) => (
        <form className={c.form} onSubmit={(e) => { e.preventDefault(); void save(close); }}>
          <div className={c.titleField}><Input label={t("calendar:create.summary")} placeholder={t("calendar:create.summaryPlaceholder")} value={draft.title} onChange={(e) => set({ title: e.target.value })} autoComplete="off" enterKeyHint="done" /></div>
          {heard && (
            <Button type="button" variant="secondary" className={c.heard} onClick={() => set({ title: heard.summary, when: eventTimeFields(heard.startsAt, heard.endsAt, heard.allDay) })}>
              <Sparkles size={16} strokeWidth={1.75} aria-hidden="true" />
              {t("calendarScreen.useWhen", { when: heard.allDay ? shortDate(heard.startsAt) : `${shortDate(heard.startsAt)}, ${clock(heard.startsAt)}` })}
            </Button>
          )}
          <Row icon={Clock}>
            <label className={c.switch}>
              <span>{t("calendar:allDay")}</span>
              <Switch aria-label={t("calendar:allDay")} checked={when.allDay} onCheckedChange={(on) => set({ when: changeAllDay(when, on) })} />
            </label>
            <div className={c.pair}>
              {day("date", t("calendar:create.startDate"))}
              {!when.allDay && <TimePicker label={t("calendar:create.start")} value={when.time} format={clockStyle()} onChange={(time) => set({ when: moveEventStartTime(when, time) })} />}
            </div>
            <div className={c.pair}>
              {day("endDate", t("calendar:create.endDate"))}
              {!when.allDay && <TimePicker label={t("calendar:create.end")} value={when.endTime} format={clockStyle()} onChange={(time) => set({ when: changeEventEndTime(when, time) })} />}
            </div>
            {!range && <p role="alert" className={c.wrong}>{t("calendarScreen.endsEarly")}</p>}
            {!when.allDay && range && (
              <div className={c.lengths} role="group" aria-label={t("calendar:create.duration")}>
                {lengths.map((n) => (
                  <Button key={n} type="button" size="sm" variant="ghost" aria-pressed={n === minutes} onClick={() => set({ when: eventTimeFields(range.startsAt, range.startsAt + n * 60_000) })}>
                    {lengthName(n)}
                  </Button>
                ))}
              </div>
            )}
          </Row>
          <Row icon={Users}>
            <TagInput label={t("calendar:create.attendees")} placeholder={t("calendar:create.attendees")} description={draft.people.length > 0 ? t("calendar:create.attendeesHint") : undefined} value={draft.people} onValueChange={(people) => set({ people })} />
            {wrong.length > 0 && <p role="alert" className={c.wrong}>{t("calendar:create.attendeesInvalid", { count: wrong.length, list: wrong.join(", ") })}</p>}
          </Row>
          <Row icon={Video}>
            {(providers.length > 0 || hosted) && (
              <Select
                label={t("calendar:meeting.label")}
                value={meeting}
                onValueChange={(v) => setWanted(v as typeof meeting)}
                options={[...new Set<typeof meeting>([hosted === "teams" ? "teams" : "none", ...(hosted ? [hosted] : []), ...providers])].map((value) => ({ value, label: t(`calendar:meeting.${value}`) }))}
              />
            )}
            {meeting !== "none" && !draft.link && <p className={c.quiet}>{t(meeting === hosted ? "calendar:meeting.pending" : unlinked ? "calendarScreen.needsOutlook" : "calendar:meeting.onSave")}</p>}
            {(meeting === "none" || !!draft.link) &&             <Input label={t("calendar:create.joinUrl")} type="url" inputMode="url" placeholder={t("calendar:create.joinUrl")} value={draft.link} onChange={(e) => set({ link: e.target.value })} />}
          </Row>
          <Row icon={MapPin}>
            <Input label={t("calendar:create.location")} placeholder={t("calendar:create.location")} value={draft.place} onChange={(e) => set({ place: e.target.value })} />
          </Row>
          <Row icon={AlignLeft}>
            <Textarea label={t("calendar:create.section.notes")} placeholder={t("calendar:create.section.notes")} rows={2} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} />
          </Row>
          {!edit && targets.length > 1 && target && (
            <Row icon={CalendarDays}>
              <Select label={t("calendar:create.calendar")} value={target.value} onValueChange={(value) => set({ target: value })} options={targets} />
            </Row>
          )}
          <div className={c.save}>
            {problem && <p role="alert" className={c.wrong}>{problem}</p>}
            <Button type="submit" size="lg" className={s.wide} loading={saving} disabled={!draft.title.trim() || !range || accountId == null}>
              {unlinked ? t("calendarScreen.connectSave") : t(`calendar:${edit ? "edit" : "create"}.${guests.length ? "saveInvite" : "save"}`)}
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

/** One line of the form. The picture says what it is for; the field keeps its name for a screen reader. */
function Row({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <div className={c.row}>
      <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}
