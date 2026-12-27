import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Account, CalendarEvent, ThreadSummary } from "@core/ipc/types";
import { addDays, startOfDayMs } from "@core/lib/calendarGrid";
import { participantSummary } from "@core/lib/format";
import { displaySubject } from "@core/lib/subject";
import { useAccounts, useSettings, useThreads, useUnreadCounts, useVisibleCalendarEvents } from "@core/queries/hooks";
import { queryClient } from "@core/queries/client";
import { useUi } from "@core/stores/ui";
import { newEvent, newMessage, openRow, searchFor, showDay } from "../state/actions";
import { useLook } from "../state/look";
import { openSettings, useMobile } from "../state/mobile";
import { isServerLink, useOpenedLink } from "../screens/onboarding/connection";
import { isNative } from ".";

/** The native half is `plugins/mail-widgets`. */
const SCHEME = "slimemail://";
const MAILS = 20, EVENTS = 20, DAYS = 7;

export interface WidgetSnapshot {
  unread: number;
  content: boolean;
  mails: { id: number; from: string; subject: string; at: number; unread: boolean }[];
  events: { id: number; title: string; place: string; start: number; end: number; allDay: boolean }[];
  words: Record<string, string>;
}

/** What the widgets may know: names, subjects and times, never the text of an email. Nothing but the count when `content` is off. */
export function snapshot({ unread, content, threads, events, own, words, untitled }: {
  unread: number; content: boolean; threads: ThreadSummary[]; events: CalendarEvent[]; own: Set<string>;
  words: Record<string, string>; untitled: string;
}): WidgetSnapshot {
  return {
    unread, content, words,
    mails: !content ? [] : threads.slice(0, MAILS).map((x) => ({
      id: x.id, from: participantSummary(x.participants, own), subject: displaySubject(x.subject) || untitled, at: x.lastMessageAt, unread: x.unreadCount > 0,
    })),
    events: !content ? [] : events.filter((e) => e.status !== "CANCELLED" && e.rsvpStatus !== "DECLINED")
      .sort((a, b) => a.startsAt - b.startsAt).slice(0, EVENTS)
      .map((e) => ({ id: e.id, title: e.summary || untitled, place: e.location ?? "", start: e.startsAt, end: e.endsAt ?? e.startsAt, allDay: e.allDay })),
  };
}

/** Where a tap on a widget leads. Other apps can send these too, so they only ever open something. */
export function openPlace(address: string) {
  if (!address.startsWith(SCHEME)) return;
  const [place, detail] = address.slice(SCHEME.length).split("?")[0].split("/");
  const number = /^\d+$/.test(detail ?? "") ? Number(detail) : null;
  const mobile = useMobile.getState();
  mobile.closeSheet();
  if (place === "thread" && number != null) {
    mobile.setTab("mail");
    useUi.getState().clearSelection();
    void openRow(number);
  } else if (place === "compose") {
    mobile.setTab("mail");
    newMessage();
  } else if (place === "notifications") openSettings("notifications");
  else if (place === "search") searchFor("");
  else if (place === "event") newEvent();
  else if (place === "calendar") showDay(number ?? Date.now());
  else if (place === "inbox") {
    mobile.setTab("mail");
    useUi.getState().setView("inbox");
  }
}

/** Only shows the question. Any app or page can open such a link, so nothing is sent before the person says yes. */
function openServerLink(link: string) {
  useOpenedLink.getState().set(link);
  const { setTab } = useMobile.getState();
  if (queryClient.getQueryData<Account[]>(["accounts"])?.length) {
    useUi.getState().set({ settingsTab: "sync" });
    setTab("settings");
  } else setTab("onboarding");
}

/** Keeps the widgets in step with the mail, and opens what was tapped on them. */
export function useWidgets() {
  const { t, i18n } = useTranslation(["mobile", "thread"]);
  const { data: accounts } = useAccounts();
  const { data: settings } = useSettings();
  const content = useLook((s) => s.widgetContent);
  const [today, setToday] = useState(() => startOfDayMs(Date.now()));
  const { data: pages } = useThreads("inbox", null, null);
  const { data: counts } = useUnreadCounts(null);
  const { data: events } = useVisibleCalendarEvents(today, addDays(today, DAYS), isNative);
  const unread = settings?.dockBadgeSource === "important" ? counts?.important : counts?.inbox;

  const next = useMemo(() => {
    if (!accounts || (accounts.length > 0 && (!pages || unread == null))) return null;
    const words = Object.fromEntries(["inbox", "compose", "search", "calendar", "newEvent", "noMail", "noEvents", "allDay", "unread", "hidden"].map((k) => [k, t(`mobile:widgets.${k}`)]));
    return JSON.stringify(snapshot({
      unread: accounts.length > 0 ? unread ?? 0 : 0,
      content,
      threads: accounts.length > 0 ? pages?.pages.flatMap((p) => p.threads) ?? [] : [],
      events: accounts.length > 0 ? events ?? [] : [],
      own: new Set(accounts.map((a) => a.email.toLowerCase())),
      words,
      untitled: t("thread:noSubject"),
    }));
    // The language decides the words.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts, pages, events, unread, content, t, i18n.language]);

  useEffect(() => {
    if (!isNative || !next) return;
    // Mail arrives in bursts; the home screen needs only the last state.
    const timer = setTimeout(() => void import("@tauri-apps/api/core")
      .then((m) => m.invoke("plugin:mail-widgets|update", { snapshot: next }))
      .catch((err) => console.warn("The widgets were not updated", err)), 600);
    return () => clearTimeout(timer);
  }, [next]);

  const ready = accounts != null && accounts.length > 0;
  const waiting = useRef<string | null>(null);
  useEffect(() => {
    if (!isNative || !accounts) return;
    if (ready && waiting.current) {
      openPlace(waiting.current);
      waiting.current = null;
    }
    const take = async () => {
      const { invoke } = await import("@tauri-apps/api/core");
      const { open } = await invoke<{ open: string | null }>("plugin:mail-widgets|take");
      if (!open) return;
      if (isServerLink(open)) openServerLink(open);
      else if (ready) openPlace(open);
      // There is no mail to open yet; once there is, it still is what was tapped.
      else waiting.current = open;
    };
    let later = 0;
    const look = () => {
      if (document.visibilityState !== "visible") return;
      setToday(startOfDayMs(Date.now()));
      void take().catch(() => {});
      // iOS says what was tapped a moment after the app is back in front.
      clearTimeout(later);
      later = window.setTimeout(() => void take().catch(() => {}), 500);
    };
    look();
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    return () => {
      clearTimeout(later);
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("focus", look);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, accounts != null]);
}
