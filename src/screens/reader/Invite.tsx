import { useTranslation } from "react-i18next";
import { CalendarDays, Video } from "lucide-react";
import { errorMessage } from "@core/ipc/errors";
import type { CalendarEvent, RsvpResponse } from "@core/ipc/types";
import { eventEnd, isCancelled, recurrenceKey, rsvpKind } from "@core/components/calendar/eventUtils";
import { hasConflict } from "@core/lib/availability";
import { useCalendarEvents, useMessageEvents, useRsvpEvent } from "@core/queries/hooks";
import { useUi } from "@core/stores/ui";
import { Badge } from "@kit/badge/badge";
import SegmentedControl from "@kit/segmented-control/segmented-control";
import { haptic, openLink } from "../../native";
import { TextButton } from "../../ui/basics";
import { showDay } from "../../state/actions";
import { whenLines } from "../calendar/dates";

const ANSWERS: [RsvpResponse, string][] = [["accepted", "yes"], ["tentative", "maybe"], ["declined", "no"]];

/** Invitations in an email: when, whether that time is free, and the answer. */
export function Invites({ messageId }: { messageId: number }) {
  const { data: events } = useMessageEvents(messageId);
  return events?.map((ev) => <Invite key={ev.id} event={ev} />);
}

function Invite({ event: ev }: { event: CalendarEvent }) {
  const { t } = useTranslation("calendar");
  const rsvp = useRsvpEvent();
  const cancelled = isCancelled(ev) || ev.method?.toUpperCase() === "CANCEL";
  const reply = ev.method?.toUpperCase() === "REPLY";
  const asks = !cancelled && !reply;
  const day = useCalendarEvents(ev.startsAt, eventEnd(ev), asks && !ev.allDay);
  const busy = asks && !ev.allDay && day.isSuccess && !day.isPlaceholderData && hasConflict(day.data, ev.startsAt, eventEnd(ev), ev.id);
  const [date, time] = whenLines(ev);
  const repeats = recurrenceKey(ev.rrule);
  const chosen = rsvp.isPending ? rsvp.variables?.response : rsvpKind(ev);
  const answer = (response: RsvpResponse) => {
    if (rsvp.isPending || chosen === response) return;
    haptic();
    const say = useUi.getState().pushToast;
    rsvp.mutate({ eventId: ev.id, response }, {
      onSuccess: () => say({ kind: "info", message: t(`rsvpSent.${response}`) }),
      onError: (err) => say({ kind: "error", message: errorMessage(err) }),
    });
  };
  return (
    <section aria-label={ev.summary ?? t("noTitle")} data-find-skip className="mb-4 flex flex-col gap-3 rounded-2xl border border-line p-4">
      <div className="flex gap-3">
        <CalendarDays size={22} strokeWidth={1.75} className="mt-0.5 shrink-0 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <h3 className="font-medium break-words">{ev.summary ?? t("noTitle")}</h3>
          <p>{date}</p>
          <p className="text-sm text-muted">{[time, repeats && t(repeats), ev.location && !/^https?:/.test(ev.location) && ev.location].filter(Boolean).join(", ")}</p>
          {cancelled && <Badge tone="danger">{t("cancelled")}</Badge>}
          {busy && <p className="pt-1 text-sm text-danger">{t("conflict")}</p>}
        </div>
      </div>
      {asks && ev.organizer && (
        <SegmentedControl
          fullWidth
          label={t("mobile:answerInvite")}
          value={chosen ?? "needs"}
          onValueChange={(next) => answer(next as RsvpResponse)}
          options={ANSWERS.map(([value, key]) => ({ value, label: t(`rsvp.${key}`) }))}
        />
      )}
      <div className="flex flex-wrap gap-2">
        {ev.joinUrl && !cancelled && <TextButton onClick={() => openLink(ev.joinUrl!)}><Video size={18} strokeWidth={1.75} aria-hidden />{t("join")}</TextButton>}
        <TextButton onClick={() => showDay(ev.startsAt)}>{t("viewDay")}</TextButton>
      </div>
    </section>
  );
}
