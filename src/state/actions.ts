import {
  Archive, Clock, Forward, Inbox, Mail, MailOpen, OctagonAlert, Reply, ReplyAll, Star, StarOff, Trash2, type LucideIcon,
} from "lucide-react";
import i18n from "@core/i18n";
import { call } from "@core/ipc/commands";
import { errorMessage } from "@core/ipc/errors";
import type { ActionKind, MessageDetail, ThreadDetail } from "@core/ipc/types";
import { performThreadAction, findCachedSummary, undoLastAction } from "@core/queries/actions";
import { queryClient } from "@core/queries/client";
import { prepareComposeSource } from "@core/lib/composeSource";
import { savedComposer, useUi } from "@core/stores/ui";
import { screenLayout } from "../layout/useLayout";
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
const LEAVES: ActionKind[] = ["archive", "unarchive", "trash", "spam", "not_spam", "snooze", "unsnooze"];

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
export function act(kind: ActionKind, ids: number[], params?: { wakeAt?: number }, label?: string) {
  if (ids.length === 0) return;
  const ui = useUi.getState();
  const mine = ++sequence;
  const open = ui.openThreadId;
  const leaving = LEAVES.includes(kind) && open != null && ids.includes(open);
  if (leaving) ui.openThread(screenLayout().panes > 1 ? neighbour(open, ids) : null);
  if (LEAVES.includes(kind) || kind === "mark_read" || kind === "mark_unread") ui.clearSelection();
  // Marking the open email unread only makes sense once it is closed.
  if (kind === "mark_unread" && open != null && ids.includes(open)) ui.openThread(null);

  navigator.vibrate?.(8);
  const done = performThreadAction(kind, ids, params);
  const undo = () => {
    undoLatest = null;
    ui.dismissToast(toast);
    void done.then(async (accepted) => {
      if (!accepted) return;
      const inverse = INVERSE[kind];
      if (sequence === mine || !inverse) await undoLastAction();
      else await performThreadAction(inverse, ids);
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

/** The one list of what can be done to conversations. Bars, sheets, menus and
 *  shortcuts all pick from it, so a gesture always has a button that matches. */
export function threadActions(ids: number[], from: PaneId): Record<string, ThreadAction> {
  const t = (key: string) => i18n.t(`mobile:${key}`);
  const { view } = useUi.getState();
  const found = ids.map(findCachedSummary).filter((s) => s != null);
  const anyUnread = found.some((s) => s.unreadCount > 0);
  const allStarred = found.length > 0 && found.every((s) => s.isStarred);
  const filed = view === "done" || view === "trash" || view === "spam";
  return {
    archive: filed
      ? { id: "archive", icon: Inbox, label: t("toInbox"), run: () => act(view === "spam" ? "not_spam" : "unarchive", ids) }
      : { id: "archive", icon: Archive, label: t("archive"), run: () => act("archive", ids) },
    snooze: view === "snoozed"
      ? { id: "snooze", icon: Clock, label: t("unsnooze"), run: () => act("unsnooze", ids) }
      : { id: "snooze", icon: Clock, label: t("snooze"), run: () => useMobile.getState().openSheet({ kind: "snooze", ids }, from) },
    trash: { id: "trash", icon: Trash2, label: t("delete"), danger: true, run: () => act("trash", ids) },
    star: allStarred
      ? { id: "star", icon: StarOff, label: t("unstar"), run: () => act("unstar", ids) }
      : { id: "star", icon: Star, label: t("star"), run: () => act("star", ids) },
    read: anyUnread
      ? { id: "read", icon: MailOpen, label: t("read"), short: t("short.read"), run: () => act("mark_read", ids) }
      : { id: "read", icon: Mail, label: t("unread"), short: t("short.unread"), run: () => act("mark_unread", ids) },
    spam: { id: "spam", icon: OctagonAlert, label: t("spam"), short: t("short.spam"), danger: true, run: () => act("spam", ids) },
  };
}

export function swipeTarget(action: SwipeAction, id: number): ThreadAction | null {
  if (action === "none") return null;
  return threadActions([id], "list")[action === "toggleRead" ? "read" : action];
}

export type ReplyMode = "reply" | "reply_all" | "forward";

export function answer(message: MessageDetail, mode: ReplyMode) {
  const ui = useUi.getState();
  ui.openComposer(async () => {
    try {
      return { mode, replyTo: await prepareComposeSource(message, mode === "forward"), accountId: message.accountId };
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
