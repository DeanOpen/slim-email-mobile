import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { call } from "@core/ipc/commands";
import { errorMessage } from "@core/ipc/errors";
import type { Address, CalendarEvent, MeetingProvider } from "@core/ipc/types";
import { calendarDurationFormatter } from "@core/lib/calendarGrid";
import { eventTimeFields } from "@core/lib/eventFormTime";
import { nextMeetingStart } from "@core/lib/meeting";
import { useCreateEvent } from "@core/queries/hooks";
import { Button } from "@kit/button/button";
import { Input } from "@kit/input/input";
import { Select } from "@kit/select/select";
import { Switch } from "@kit/switch/switch";
import { TimePicker } from "@kit/time-picker/time-picker";
import { clockStyle } from "../calendar/dates";

const LENGTHS = [15, 30, 45, 60, 90, 120];

/** Puts a real Teams or Zoom meeting in the calendar and hands it back for the email. */
export function Meeting({ accountId, providers, subject, guests, onCreated }: {
  accountId: number;
  providers: MeetingProvider[];
  subject: string;
  /** To and Cc. Bcc stays private, so it isn't offered. */
  guests: Address[];
  onCreated: (event: CalendarEvent) => void;
}) {
  const { t, i18n } = useTranslation();
  const create = useCreateEvent();
  const [provider, setProvider] = useState(providers[0]);
  const [title, setTitle] = useState(subject.trim());
  const first = useMemo(() => eventTimeFields(nextMeetingStart()), []);
  const [date, setDate] = useState(first.date);
  const [time, setTime] = useState(first.time);
  const [minutes, setMinutes] = useState(30);
  const [invite, setInvite] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const length = useMemo(() => calendarDurationFormatter(i18n.language), [i18n.language]);
  const startsAt = new Date(`${date}T${time}`).getTime();
  // A second tap before the button has changed must not make a second meeting.
  const asked = useRef(false);

  const submit = () => {
    if (!Number.isFinite(startsAt) || asked.current) return;
    asked.current = true;
    setError(null);
    create.mutate(
      {
        accountId,
        summary: title.trim() || t("compose:meeting.defaultTitle"),
        startsAt,
        endsAt: startsAt + minutes * 60_000,
        attendees: invite ? guests : [],
        onlineMeeting: provider,
      },
      { onSuccess: onCreated, onError: (err) => setError(errorMessage(err)), onSettled: () => (asked.current = false) },
    );
  };

  return (
    <form className="flex flex-col gap-4 pb-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      {providers.length > 1 && (
        <Select label={t("compose:meeting.service")} value={provider} onValueChange={(v) => setProvider(v as MeetingProvider)} options={providers.map((value) => ({ value, label: t(`calendar:meeting.${value}`) }))} />
      )}
      <Input label={t("calendar:create.summary")} placeholder={t("compose:meeting.defaultTitle")} value={title} onChange={(e) => setTitle(e.target.value)} autoComplete="off" />
      <Input type="date" label={t("compose:meeting.date")} value={date} onChange={(e) => setDate(e.target.value)} />
      <div className="grid grid-cols-2 gap-3">
        <TimePicker label={t("calendar:create.start")} value={time} format={clockStyle()} onChange={setTime} />
        <Select label={t("compose:meeting.duration")} value={String(minutes)} onValueChange={(v) => setMinutes(Number(v))} options={LENGTHS.map((m) => ({ value: String(m), label: length(m) }))} />
      </div>
      {guests.length > 0 && <Switch label={t("compose:meeting.invite")} checked={invite} onCheckedChange={setInvite} />}
      <p className="text-sm text-muted">
        {guests.length === 0 ? t("compose:meeting.noGuests") : invite ? `${t("compose:meeting.inviteOn", { count: guests.length })} ${guests.map((g) => g.name || g.email).join(", ")}` : t("compose:meeting.inviteOff")}
      </p>
      {error && <p role="alert" className="text-danger">{error}</p>}
      <Button type="submit" size="lg" loading={create.isPending} disabled={!Number.isFinite(startsAt)}>{t("compose:meeting.create")}</Button>
      {/* It may be waiting for a sign-in page. */}
      {create.isPending && <Button type="button" variant="ghost" onClick={() => void call("cancel_oauth", {}).catch(() => {})}>{t("common:action.cancel")}</Button>}
    </form>
  );
}
