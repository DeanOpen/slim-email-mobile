import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AlignLeft, CalendarDays, Clock, MapPin, Pencil, Repeat, Trash2, User, Users, Video, type LucideIcon } from "lucide-react";
import type { CalendarEvent, RsvpResponse } from "@core/ipc/types";
import { errorMessage } from "@core/ipc/errors";
import { scheduleCalendarDelete } from "@core/queries/calendarDelete";
import { useAccounts, useCalendars, useDeleteEvent, useRsvpEvent } from "@core/queries/hooks";
import { useUi } from "@core/stores/ui";
import { isCancelled, recurrenceKey, rsvpKind } from "@core/components/calendar/eventUtils";
import { tint, useEventHex } from "@core/components/calendar/calendarColor";
import type { Rect } from "../../layout/layout";
import { haptic, openLink } from "../../native";
import { Avatar } from "@kit/avatar/avatar";
import { Badge } from "@kit/badge/badge";
import { Button } from "@kit/button/button";
import SegmentedControl from "@kit/segmented-control/segmented-control";
import { whenLines } from "./dates";
import { PaneSheet } from "./PaneSheet";
import c from "./calendar.module.css";
import s from "./screen.module.css";

const ANSWERS: [RsvpResponse, string][] = [["accepted", "yes"], ["tentative", "maybe"], ["declined", "no"]];
const PEOPLE = 5;

export function EventSheet({ event, region, onEdit, onClose }: { event: CalendarEvent; region: Rect; onEdit: (ev: CalendarEvent) => void; onClose: () => void }) {
  const { t } = useTranslation("mobile");
  const [ev, setEv] = useState(event);
  const [everyone, setEveryone] = useState(false);
  const [asking, setAsking] = useState(false);
  const rsvp = useRsvpEvent();
  const remove = useDeleteEvent();
  const { data: calendars } = useCalendars();
  const { data: accounts } = useAccounts();
  const hex = useEventHex()(ev);

  const title = ev.summary || t("calendar:noTitle");
  const cancelled = isCancelled(ev);
  const canAnswer = !ev.isLocal && !cancelled && ev.organizer != null && ev.method?.toUpperCase() !== "REPLY";
  const chosen = rsvp.isPending ? rsvp.variables?.response : rsvpKind(ev);
  const calendar = calendars?.find((c) => c.id === ev.calendarId);
  const account = accounts?.find((a) => a.id === ev.accountId);
  const series = !!ev.rrule || ev.seriesStartsAt != null;
  const repeats = recurrenceKey(ev.rrule);
  const [date, time] = whenLines(ev);
  const link = ev.joinUrl ?? ev.location?.match(/https?:\/\/[^\s,;]+/)?.[0] ?? null;
  const place = ev.location?.replace(/https?:\/\/[^\s,;]+/g, "").replace(/[;,\s]+$/, "").trim();
  // "Google Meet" is somewhere to click, not somewhere to go.
  const online = !!link && /\b(meet|zoom|teams|webex|online|video|call)\b/i.test(place ?? "");
  const people = everyone ? ev.attendees : ev.attendees.slice(0, PEOPLE);
  const toast = useUi.getState().pushToast;

  const answer = (response: RsvpResponse) => {
    if (rsvp.isPending || chosen === response) return;
    haptic();
    rsvp.mutate({ eventId: ev.id, response }, {
      onSuccess: (next) => {
        // The answer covers a series; keep showing the day that was tapped.
        setEv({ ...ev, rsvpStatus: next.rsvpStatus });
        toast({ kind: "info", message: t(`calendar:rsvpSent.${response}`) });
      },
      onError: (e) => toast({ kind: "error", message: errorMessage(e) }),
    });
  };

  const guests = ev.isLocal ? ev.attendees.length : 0;
  const deleteLabel = t(series ? "calendar:detail.deleteSeries" : "calendar:detail.delete");
  const drop = (close: () => void) => {
    close();
    scheduleCalendarDelete(ev.id, t(series ? "calendar:board.deletedSeries" : "calendar:board.deleted", { title }), () =>
      remove.mutateAsync({ eventId: ev.id, notify: ev.isLocal }),
    );
  };

  return (
    <PaneSheet title={title} region={region} onClose={onClose}>
      {(close) => (
        <div className={c.details}>
          {cancelled && <span><Badge tone="danger">{t("calendar:cancelled")}</Badge></span>}
          <Line icon={Clock}>
            <p>{date}</p>
            <p className={c.sub}>{time}</p>
          </Line>
          {link && !cancelled && (
            <Button type="button" className={s.wide} onClick={() => openLink(link)}>
              <Video size={18} strokeWidth={1.75} aria-hidden="true" />
              {t("calendar:join")}
            </Button>
          )}
          {canAnswer && (
            <div className={c.answer}>
              <p className={c.sub}>{chosen === "needs" ? t("calendarScreen.answerFrom", { organizer: ev.organizer }) : t("calendarScreen.answered")}</p>
              <SegmentedControl
                label={t("calendarScreen.answer")}
                fullWidth
                value={chosen ?? "needs"}
                onValueChange={(next) => answer(next as RsvpResponse)}
                options={ANSWERS.map(([value, key]) => ({ value, label: t(`calendar:rsvp.${key}`) }))}
              />
            </div>
          )}
          {place && online && <Line icon={Video}><p>{place}</p></Line>}
          {place && !online && (
            <button type="button" className={c.link} onClick={() => openLink(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`)}>
              <Line icon={MapPin}>
                <p>{place}</p>
                <p className={c.sub}>{t("calendarScreen.directions")}</p>
              </Line>
            </button>
          )}
          {repeats && <Line icon={Repeat}><p>{t(repeats)}</p></Line>}
          {ev.organizer && (
            <Line icon={User}>
              <p>{ev.organizer}</p>
              <p className={c.sub}>{t("calendar:board.organizer")}</p>
            </Line>
          )}
          {ev.attendees.length > 0 && (
            <Line icon={Users}>
              <p>{t("calendar:board.people", { count: ev.attendees.length })}</p>
              {people.map((p) => (
                <div key={p.email} className={c.person}>
                  <Avatar name={p.name ?? p.email} size="sm" aria-hidden="true" />
                  <span>{p.name ?? p.email}</span>
                  <Badge size="sm" tone={p.partstat?.toUpperCase() === "ACCEPTED" ? "success" : "neutral"}>{t(`calendar:board.status_${status(p.partstat)}`)}</Badge>
                </div>
              ))}
              {ev.attendees.length > PEOPLE && (
                <Button type="button" variant="ghost" onClick={() => setEveryone(!everyone)}>
                  {everyone ? t("calendar:showLess") : t("calendar:moreEvents", { count: ev.attendees.length - PEOPLE })}
                </Button>
              )}
            </Line>
          )}
          {ev.description && <Line icon={AlignLeft}><p className={c.notes}>{ev.description}</p></Line>}
          <Line icon={CalendarDays} colour={tint(hex)}>
            <p>{calendar ? (calendar.displayName ?? calendar.url) : t("calendar:localCalendar")}</p>
            {account && <p className={c.sub}>{account.email}</p>}
          </Line>
          {ev.isLocal && !cancelled && !calendar?.readOnly && !asking && (
            <Button type="button" variant="secondary" className={s.wide} onClick={() => onEdit(ev)}>
              <Pencil size={18} strokeWidth={1.75} aria-hidden="true" />
              {t(series ? "calendar:detail.editSeries" : "calendar:detail.edit")}
            </Button>
          )}
          {!calendar?.readOnly && (
            asking ? (
              <div className={c.answer}>
                <p>{confirmText()}</p>
                <div className={c.confirm}>
                  <Button type="button" variant="ghost" onClick={() => setAsking(false)}>{t("cancel")}</Button>
                  <Button type="button" variant="danger" onClick={() => drop(close)}>{deleteLabel}</Button>
                </div>
              </div>
            ) : (
              // Undo covers a plain delete; ask first only when others or a whole series are affected.
              <Button type="button" variant="danger" className={s.wide} onClick={() => (guests > 0 || series ? setAsking(true) : drop(close))}>
                <Trash2 size={18} strokeWidth={1.75} aria-hidden="true" />
                {deleteLabel}
              </Button>
            )
          )}
        </div>
      )}
    </PaneSheet>
  );

  function confirmText() {
    if (series) return guests ? t("calendar:detail.confirmSeriesCancel", { count: guests }) : t("calendar:detail.confirmSeriesRemove");
    return t("calendar:detail.confirmCancel", { count: guests });
  }
}

function status(partstat: string | null) {
  switch (partstat?.toUpperCase()) {
    case "ACCEPTED": return "yes";
    case "TENTATIVE": return "maybe";
    case "DECLINED": return "no";
    default: return "pending";
  }
}

function Line({ icon: Icon, colour, children }: { icon: LucideIcon; colour?: string; children: ReactNode }) {
  return (
    <div className={c.line}>
      <Icon size={20} strokeWidth={1.75} aria-hidden="true" style={{ color: colour }} />
      <div>{children}</div>
    </div>
  );
}
