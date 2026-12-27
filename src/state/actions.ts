import { screenLayout } from "../layout/useLayout";
import {
  Archive, BellOff, CalendarPlus, Clock, FolderInput, Forward, Inbox, ListFilter, Mail, MailOpen, OctagonAlert, PanelsTopLeft, Pin, Printer, Reply,
  ReplyAll, Share, Star, StarOff, Tag, Trash2, UserSearch, type LucideIcon,
} from "lucide-react";
import i18n from "@core/i18n";
import { call } from "@core/ipc/commands";
import { errorMessage } from "@core/ipc/errors";
import type { Account, ActionKind, MessageDetail, Settings, ThreadDetail } from "@core/ipc/types";
import { deleteThreadDrafts, performPermanentDelete, performThreadAction, findCachedSummary, undoLastAction } from "@core/queries/actions";
import { queryClient } from "@core/queries/client";
import { markPointerStale } from "@core/keyboard/hoverTarget";
import { ASIDE_AT, isSetAside } from "@core/lib/aside";
import { startOfDayMs } from "@core/lib/calendarGrid";
import { prepareComposeSource } from "@core/lib/composeSource";
import { createRuleFromThread } from "@core/lib/ruleFromThread";
import { addressName, longTime } from "@core/lib/format";
import { displaySubject } from "@core/lib/subject";
import { messagePlainText } from "@core/lib/translate";
import { latestUnsubscribeMessage, unsubscribeThread } from "@core/lib/unsubscribe";
import { savedComposer, useUi } from "@core/stores/ui";
import { copyAndSay, haptic, print, shareText } from "../native";
import { askToConfirm, openFolders, openLabels, openTabs } from "../ui/filing";
import type { ToolbarItem } from "./look";
import { useMobile, type PaneId, type SwipeAction } from "./mobile";

/** What puts a conversation back when something else happened in between. */
const INVERSE: Partial<Record<ActionKind, ActionKind>> = {
  archive: "unarchive",
  trash: "unarchive",
  spam: "not_spam",
  snooze: "unsnooze",
  star: "unstar",
  unstar: "star",
  mark_read: "mark_unread",
  mark_unread: "mark_read",
  move: "unarchive",
  add_label: "remove_label",
  remove_label: "add_label",
};
const LABEL: Partial<Record<ActionKind, string>> = {
  archive: "markedDone",
  unarchive: "movedToInbox",
  trash: "movedToTrash",
  spam: "markedAsSpam",
  not_spam: "notSpam",
  snooze: "snoozed",
  unsnooze: "unsnoozed",
  star: "starred",
  unstar: "unstarred",
  mark_read: "markedRead",
  mark_unread: "markedUnread",
};
const LEAVES: ActionKind[] = ["archive", "unarchive", "trash", "spam", "not_spam", "snooze", "unsnooze", "move"];

let sequence = 0;

/** Opening mail marks it read quietly: no message, but it counts as an action. */
export function markOpened(id: number) {
  sequence++;
  void performThreadAction("mark_read", [id]);
}

let undoLatest: (() => void) | null = null;
/** The Z shortcut: same as the Undo button of the last message shown. */
export const undoAction = () => undoLatest?.();

/** Every thread action in the app goes through here, so each one can be undone. */
export function act(kind: ActionKind, ids: number[], params?: { wakeAt?: number; targetFolderId?: number; labelId?: number }, label?: string) {
  if (ids.length === 0) return;
  const ui = useUi.getState();
  const mine = ++sequence;
  const open = ui.openThreadId;
  const leaving = LEAVES.includes(kind) && open != null && ids.includes(open);
  if (LEAVES.includes(kind)) {
    // The rows below move up under a still mouse; nobody pointed at those.
    markPointerStale();
    if (open == null) follow(ids);
  }
  if (leaving) leave(ids);
  if (LEAVES.includes(kind) || kind === "mark_read" || kind === "mark_unread") ui.clearSelection();
  // Marking the open email unread only makes sense once it is closed.
  if (kind === "mark_unread" && open != null && ids.includes(open)) ui.openThread(null);

  haptic();
  const done = performThreadAction(kind, ids, params);
  const undo = () => {
    undoLatest = null;
    ui.dismissToast(toast);
    void done.then(async (accepted) => {
      if (!accepted) return;
      const inverse = INVERSE[kind];
      if (sequence === mine || !inverse) await undoLastAction();
      else await performThreadAction(inverse, ids, { labelId: params?.labelId });
      void queryClient.invalidateQueries({ queryKey: ["threads"] });
      if (leaving) useUi.getState().openThread(open);
    });
  };
  const toast = ui.pushToast({
    kind: "info",
    message: label ?? i18n.t(`commands:actionLabel.${LABEL[kind]}`),
    actionLabel: i18n.t("mobile:undo"),
    onAction: undo,
    durationMs: 6000,
  });
  undoLatest = undo;
  void done.then((accepted) => {
    if (!accepted) useUi.getState().dismissToast(toast);
  });
}

/** The cursor of a keyboard goes to the row that takes the place of these. */
function follow(ids: number[]) {
  const ui = useUi.getState();
  const at = ui.selectedThreadId;
  if (at == null || !ids.includes(at)) return;
  ui.set({ selectedThreadId: neighbour(at, ids) });
}

/** Close the open conversation if it is one of these, and go where the settings say. */
export function leave(ids: number[]) {
  const ui = useUi.getState();
  const open = ui.openThreadId;
  if (open == null || !ids.includes(open)) return;
  const goOn = queryClient.getQueryData<Settings>(["settings"])?.autoAdvance !== false;
  ui.openThread(goOn ? neighbour(open, ids) : null);
}

/** The conversation to show once `ids` leave the list: the next, else the one before. */
function neighbour(open: number, ids: number[]): number | null {
  const order = useUi.getState().visibleThreadIds;
  const at = order.indexOf(open);
  if (at < 0) return null;
  const stays = (id: number) => !ids.includes(id);
  return order.slice(at + 1).find(stays) ?? order.slice(0, at).reverse().find(stays) ?? null;
}

export function step(delta: 1 | -1): number | null {
  const { visibleThreadIds: order, openThreadId, selectedThreadId } = useUi.getState();
  const at = order.indexOf(openThreadId ?? selectedThreadId ?? -1);
  return at < 0 ? (order[0] ?? null) : (order[at + delta] ?? null);
}

export interface ThreadAction {
  id: string;
  icon: LucideIcon;
  label: string;
  /** A shorter name for bars, when the full one doesn't fit under an icon. */
  short?: string;
  danger?: boolean;
  run: () => void;
}

export const TOOLBAR_ICONS: Record<ToolbarItem, LucideIcon> = {
  archive: Archive, trash: Trash2, snooze: Clock, read: Mail, spam: OctagonAlert, replyAll: ReplyAll, forward: Forward,
};

const tr = (key: string, options?: Record<string, unknown>) => i18n.t(key.includes(":") ? key : `mobile:${key}`, options) as string;

/** Trash means three things: put mail in Trash, drop a draft, or delete for good. */
function remove(ids: number[], from: PaneId): ThreadAction {
  const { view } = useUi.getState();
  const base = { id: "trash", icon: Trash2, danger: true };
  if (view === "trash") {
    return {
      ...base,
      label: tr("common:permanentDelete.title"),
      short: tr("delete"),
      run: () => askToConfirm(tr("common:permanentDelete.title"), tr("common:permanentDelete.confirm", { count: ids.length }), tr("common:permanentDelete.title"), () => performPermanentDelete(ids), from),
    };
  }
  if (view === "drafts") return { ...base, label: tr("discard"), short: tr("delete"), run: () => void dropDrafts(ids) };
  return { ...base, label: tr("delete"), run: () => act("trash", ids) };
}

async function dropDrafts(ids: number[]) {
  const ui = useUi.getState();
  try {
    const count = await deleteThreadDrafts(ids);
    ui.clearSelection();
    ui.pushToast({ kind: "info", message: tr("thread:draftsDeleted", { count }) });
  } catch (err) {
    ui.pushToast({ kind: "error", message: tr("compose:discardFailed", { detail: errorMessage(err) }) });
  }
}

/** The one list of what can be done to conversations. Bars, sheets, menus and
 *  shortcuts all pick from it, so a gesture always has a button that matches. */
export function threadActions(ids: number[], from: PaneId): Record<string, ThreadAction> {
  const { view } = useUi.getState();
  const found = ids.map(findCachedSummary).filter((s) => s != null);
  const anyUnread = found.some((s) => s.unreadCount > 0);
  const allStarred = found.length > 0 && found.every((s) => s.isStarred);
  const filed = view === "done" || view === "trash" || view === "spam";
  const waiting = view === "snoozed" || view === "aside" || (found.length > 0 && found.every((s) => s.snoozedUntil != null));
  const aside = view === "aside" || (found.length > 0 && found.every((s) => isSetAside(s.snoozedUntil)));
  return {
    archive: filed
      ? { id: "archive", icon: Inbox, label: tr("toInbox"), run: () => act(view === "spam" ? "not_spam" : "unarchive", ids) }
      : { id: "archive", icon: Archive, label: tr("archive"), run: () => act("archive", ids) },
    snooze: waiting
      ? { id: "snooze", icon: Clock, label: tr("unsnooze"), run: () => act("unsnooze", ids) }
      : { id: "snooze", icon: Clock, label: tr("snooze"), run: () => useMobile.getState().openSheet({ kind: "snooze", ids }, from) },
    aside: aside
      ? { id: "aside", icon: Pin, label: tr("toInbox"), run: () => act("unsnooze", ids) }
      : { id: "aside", icon: Pin, label: tr("commands:title.setAside"), run: () => act("snooze", ids, { wakeAt: ASIDE_AT }, tr("commands:actionLabel.setAside")) },
    trash: remove(ids, from),
    star: allStarred
      ? { id: "star", icon: StarOff, label: tr("unstar"), run: () => act("unstar", ids) }
      : { id: "star", icon: Star, label: tr("star"), run: () => act("star", ids) },
    read: anyUnread
      ? { id: "read", icon: MailOpen, label: tr("read"), short: tr("short.read"), run: () => act("mark_read", ids) }
      : { id: "read", icon: Mail, label: tr("unread"), short: tr("short.unread"), run: () => act("mark_unread", ids) },
    spam: { id: "spam", icon: OctagonAlert, label: tr("spam"), short: tr("short.spam"), danger: true, run: () => act("spam", ids) },
    move: { id: "move", icon: FolderInput, label: tr("moveTo"), run: () => openFolders(ids, from) },
    label: { id: "label", icon: Tag, label: tr("common:label.title"), run: () => openLabels(ids, from) },
    tab: { id: "tab", icon: PanelsTopLeft, label: tr("moveTab"), run: () => openTabs(ids, from) },
  };
}

/** Everything else one conversation offers, beyond where it is filed. */
function oneActions(id: number): Record<string, ThreadAction> {
  const detail = queryClient.getQueryData<ThreadDetail>(["thread", id]);
  const found = findCachedSummary(id);
  const own = new Set((queryClient.getQueryData<Account[]>(["accounts"]) ?? []).map((a) => a.email.toLowerCase()));
  const sender = found?.participants.find((p) => !own.has(p.email.toLowerCase()));
  return {
    // Only an open email tells whether its sender has a way out.
    ...((!detail || latestUnsubscribeMessage(detail.messages)) && {
      unsubscribe: { id: "unsubscribe", icon: BellOff, label: tr("thread:unsubscribe"), run: () => void unsubscribeThread(id) },
    }),
    ...(sender && {
      sender: { id: "sender", icon: UserSearch, label: tr("allFrom", { name: addressName(sender) }), run: () => searchFor(`from:${sender.email} `) },
      rule: { id: "rule", icon: ListFilter, label: tr("commands:title.createRuleFromThread"), run: () => void createRuleFromThread(id) },
    }),
    event: { id: "event", icon: CalendarPlus, label: tr("eventFrom"), run: () => void eventFromThread(id) },
    print: { id: "print", icon: Printer, label: tr("printThread"), run: () => void print(id) },
    share: { id: "share", icon: Share, label: tr("share"), run: () => void shareThread(id) },
  };
}

/** The full menu, in groups: the same behind "More", a long list's ⋯ and a right-click. */
export function menuFor(ids: number[], from: PaneId): ThreadAction[][] {
  const all: Record<string, ThreadAction | undefined> = { ...threadActions(ids, from), ...(ids.length === 1 && oneActions(ids[0])) };
  const inbox = useUi.getState().view === "inbox" || from === "reader";
  // From an open email, answering belongs here too: the toolbar may not show it.
  const { replyAll, forward } = answerActions(ids[0]);
  return [
    from === "reader" ? [replyAll, forward] : [],
    [all.archive, all.snooze, all.aside, all.star, all.read],
    [all.move, all.label, inbox && all.tab],
    [all.unsubscribe, all.sender, all.rule, all.event],
    [all.print, all.share],
    [all.spam, all.trash],
  ].map((group) => group.filter((x): x is ThreadAction => !!x)).filter((group) => group.length > 0);
}

export function searchFor(query: string) {
  useUi.getState().openSearch({ query });
  useMobile.getState().setTab("search");
}

const threadDetail = (id: number) => queryClient.fetchQuery({
  queryKey: ["thread", id], queryFn: () => call("get_thread", { threadId: id }), staleTime: 60_000,
});

async function shareThread(id: number) {
  const detail = await threadDetail(id);
  const last = detail.messages.filter((m) => !m.isDraft).at(-1);
  if (last) await shareMessage(last);
}

export const shareMessage = (m: MessageDetail) => {
  const subject = displaySubject(m.subject);
  return shareText(subject, `${subject}\n${addressName(m.from)}, ${longTime(m.date)}\n\n${messagePlainText(m).trim()}`);
};

/** A new event with the email's subject and people already in it. */
async function eventFromThread(id: number) {
  const { thread } = await threadDetail(id);
  const own = new Set((queryClient.getQueryData<Account[]>(["accounts"]) ?? []).map((a) => a.email.toLowerCase()));
  newEvent({ summary: displaySubject(thread.subject), accountId: thread.accountId, attendees: thread.participants.filter((p) => !own.has(p.email.toLowerCase())) });
}

type Prefill = NonNullable<NonNullable<ReturnType<typeof useUi.getState>["eventCreate"]>["prefill"]>;
/** The calendar opens its form for whatever is waiting in the shared store. */
export function newEvent(prefill: Prefill = {}) {
  useUi.getState().set({ eventCreate: { prefill } });
  useMobile.getState().setTab("calendar");
}

/** The calendar, on the day of `at`. */
export function showDay(at: number) {
  useUi.getState().set({ calendarFocusDay: startOfDayMs(at) });
  useMobile.getState().setTab("calendar");
}

export function swipeTarget(action: SwipeAction, id: number): ThreadAction | null {
  if (action === "none") return null;
  return threadActions([id], "list")[action === "toggleRead" ? "read" : action];
}

export type ReplyMode = "reply" | "reply_all" | "forward";

/** `start` puts words or a quote in the reply before any typing. */
export function answer(message: MessageDetail, mode: ReplyMode, start: { prefillBody?: string; prefillQuote?: string } = {}) {
  const ui = useUi.getState();
  ui.openComposer(async () => {
    try {
      return { mode, replyTo: await prepareComposeSource(message, mode === "forward"), accountId: message.accountId, ...start };
    } catch (err) {
      ui.pushToast({ kind: "error", message: i18n.t("compose:sourceUnavailable", { detail: errorMessage(err) }) });
      return undefined;
    }
  });
}

/** Answer the newest message that isn't a draft. */
export function answerThread(detail: ThreadDetail | undefined, mode: ReplyMode) {
  const last = detail?.messages.filter((m) => !m.isDraft).at(-1);
  if (last) answer(last, mode);
}

/** The three ways to answer an open conversation. */
export function answerActions(id: number): Record<"reply" | "replyAll" | "forward", ThreadAction> {
  const run = (mode: ReplyMode) => () => answerThread(queryClient.getQueryData<ThreadDetail>(["thread", id]), mode);
  return {
    reply: { id: "reply", icon: Reply, label: i18n.t("mobile:reply"), run: run("reply") },
    replyAll: { id: "replyAll", icon: ReplyAll, label: i18n.t("mobile:replyAll"), run: run("reply_all") },
    forward: { id: "forward", icon: Forward, label: i18n.t("mobile:forward"), run: run("forward") },
  };
}

export async function continueDraft(draftId: number, replyTo?: MessageDetail) {
  const ui = useUi.getState();
  try {
    ui.openComposer(savedComposer(await call("reopen_draft", { draftId }), replyTo));
  } catch (err) {
    ui.pushToast({ kind: "error", message: errorMessage(err) });
  }
}

export function newMessage() {
  useUi.getState().openComposer({ mode: "new", accountId: useUi.getState().accountFilter ?? undefined });
}

/** A row tap. In Drafts there is nothing to read, so go straight to writing. */
export async function openRow(id: number) {
  const ui = useUi.getState();
  if (ui.view !== "drafts") return ui.openThread(id);
  const detail = await queryClient.fetchQuery({
    queryKey: ["thread", id],
    queryFn: () => call("get_thread", { threadId: id }),
  });
  const draft = detail.messages.filter((m) => m.isDraft).at(-1);
  if (draft) await continueDraft(draft.id, detail.messages.filter((m) => !m.isDraft).at(-1));
  else ui.openThread(id);
}

/** The newest sign-in code from the last half hour, on the clipboard. */
export async function copyLatestCode() {
  const ui = useUi.getState();
  try {
    const found = await call("latest_verification_code", { maxAgeMinutes: 30 });
    if (!found) ui.pushToast({ kind: "info", message: tr("commands:toast.noVerificationCode") });
    else await copyAndSay(found.code, tr("commands:toast.verificationCodeCopied", { code: found.code, sender: found.sender }));
  } catch (err) {
    ui.pushToast({ kind: "error", message: errorMessage(err) });
  }
}

/**
 * Another inbox tab. With the list and the email side by side only the list changes:
 * the open email, and an answer to it, stay. (The desktop closes it: its email covers the list.)
 */
export function showInboxTab(tab: { splitId?: number | null; labelId?: number | null; folderId?: number | null }) {
  const ui = useUi.getState();
  if (screenLayout().panes === 1 || ui.openThreadId == null) return ui.selectInboxTab(tab as Parameters<typeof ui.selectInboxTab>[0]);
  ui.set({
    splitId: tab.splitId ?? null, labelFilter: tab.labelId ?? null, folderFilter: tab.folderId ?? null,
    selectAnchorId: null, selectedIndex: 0, selectedThreadId: null, selection: [],
  });
}
