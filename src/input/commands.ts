import i18n from "@core/i18n";
import { call } from "@core/ipc/commands";
import { errorMessage } from "@core/ipc/errors";
import type { Settings, View } from "@core/ipc/types";
import { ALL_COMMANDS, fireComposerAction, threadSelectionText, type ComposerAction } from "@core/keyboard/commands";
import { hoverTarget, installHoverTarget, markPointerStale } from "@core/keyboard/hoverTarget";
import { dispatchKeyboardEvent, installIframeFocusGuard, registerCommands, type Command } from "@core/keyboard/registry";
import { unsubscribeThread } from "@core/lib/unsubscribe";
import { createRuleFromThread } from "@core/lib/ruleFromThread";
import { syncNowAndRefresh } from "@core/lib/syncNow";
import { queryClient } from "@core/queries/client";
import { updateSettings } from "@core/queries/settings";
import { activeInboxTabKey } from "@core/lib/splitOrder";
import { SPLIT_IMPORTANT, useUi } from "@core/stores/ui";
import { screenLayout } from "../layout/useLayout";
import { openLink, print } from "../native";
import {
  answerActions, copyLatestCode, menuFor, newEvent, newMessage, openRow, step, threadActions, undoAction,
} from "../state/actions";
import { controls } from "../state/controls";
import { openSettings, useMobile, type Tab } from "../state/mobile";

/**
 * The desktop's commands, names, keys and search words, doing this app's
 * version of each. Its own list drives the desktop's windows; here every entry
 * is given what it does and when, and one without either isn't offered.
 */
interface Entry { run: () => void; when?: () => boolean; keys?: string[] }

const ui = () => useUi.getState();
const mobile = () => useMobile.getState();
const to = (tab: Tab) => mobile().setTab(tab);

/** Nothing on top that has keys of its own. */
const free = () => !mobile().sheet && !mobile().viewing && (offering || !ui().paletteOpen) && !ui().helpOpen;
/** The command menu asks what is possible behind it, so it doesn't count as being in the way. */
let offering = false;
export function whatIsPossible<T>(read: () => T): T {
  offering = true;
  try {
    return read();
  } finally {
    offering = false;
  }
}
const inMail = () => free() && mobile().tab === "mail";
/** On one pane, a message being written covers the rest. */
const uncovered = () => inMail() && !(ui().composer && screenLayout().panes === 1);
const reading = () => uncovered() && ui().openThreadId != null;
const listing = () => uncovered() && (ui().openThreadId == null || screenLayout().panes > 1);
const writing = () => inMail() && ui().composer != null;
const saved = () => queryClient.getQueryData<Settings>(["settings"]);
const target = () => ui().openThreadId ?? ui().selectedThreadId;
const targets = () => {
  const { selection, openThreadId, visibleThreadIds } = ui();
  if (selection.length > 0) return selection;
  if (openThreadId != null) return [openThreadId];
  // With the mouse resting on a row, that row is meant; on another tab's row, all of its mail.
  const hovered = saved()?.hoverActions === false ? null : hoverTarget();
  if (hovered?.bundle) return hovered.ids;
  if (hovered && visibleThreadIds.includes(hovered.ids[0])) return hovered.ids;
  const one = target();
  return one != null ? [one] : [];
};
const from = () => (ui().openThreadId != null ? "reader" : "list") as "reader" | "list";
const filing = () => uncovered() && targets().length > 0;
const single = () => filing() && targets().length === 1;
const inCalendar = () => free() && mobile().tab === "calendar" && controls.calendar != null;
/** Another screen than the mail asks for a list: go there first. */
const mail = (run: () => void) => () => {
  to("mail");
  run();
};

const thread = (id: string): Entry => ({ when: filing, run: () => threadActions(targets(), from())[id].run() });
const view = (v: View): Entry => ({ when: free, run: mail(() => ui().setView(v)) });
const tab = (name: Tab): Entry => ({ when: free, run: () => to(name) });
const compose = (action: ComposerAction): Entry => ({ when: writing, run: () => fireComposerAction(action) });
const settings = (page: Parameters<typeof openSettings>[0]): Entry => ({ when: free, run: () => openSettings(page) });
const theme = (next: Settings["theme"]): Entry => ({
  when: free,
  run: () => {
    ui().set({ theme: next });
    void updateSettings({ theme: next });
  },
});

function move(delta: 1 | -1) {
  const next = step(delta);
  if (next == null) return;
  markPointerStale();
  if (ui().openThreadId != null || screenLayout().panes > 1) ui().openThread(next);
  else ui().set({ selectedThreadId: next });
}
const moveList = (delta: 1 | -1): Entry => ({ when: () => uncovered(), run: () => move(delta) });

function answerKey(kind: "reply" | "replyAll" | "forward"): Entry {
  return { when: reading, run: () => answerActions(ui().openThreadId!)[kind].run() };
}

async function joinNext() {
  const now = Date.now();
  try {
    const events = await call("list_events", { startMs: now - 3_600_000, endMs: now + 86_400_000 });
    const next = events
      .filter((e) => e.joinUrl && e.status?.toUpperCase() !== "CANCELLED" && (e.endsAt ?? e.startsAt + 1) > now)
      .sort((a, b) => a.startsAt - b.startsAt)[0];
    if (next) openLink(next.joinUrl!);
    else ui().pushToast({ kind: "info", message: i18n.t("commands:toast.noMeetingToJoin") });
  } catch (err) {
    ui().pushToast({ kind: "error", message: errorMessage(err) });
  }
}

/** Back, one layer at a time: selection, message being written, email, screen. */
function back() {
  const u = ui();
  if (mobile().tab !== "mail") return to("mail");
  if (u.selection.length > 0) return u.clearSelection();
  if (u.composer) return u.closeComposer();
  if (u.openThreadId != null) return u.openThread(null);
  // Folders, labels and other views are a detour; so is another tab, unless the settings say to stay.
  if (u.view !== "inbox" || u.folderFilter != null) return u.setView("inbox");
  const tab = activeInboxTabKey(u.splitId, u.labelFilter, u.folderFilter);
  if (tab != null && tab !== "important" && saved()?.escToPrimaryTab !== false) u.selectInboxTab({ splitId: SPLIT_IMPORTANT });
}

const ENTRIES: Record<string, Entry> = {
  "mark-done": { when: () => filing() && !filed(), run: () => threadActions(targets(), from()).archive.run() },
  unarchive: { when: () => filing() && filed(), run: () => threadActions(targets(), from()).archive.run(), keys: ["e"] },
  snooze: thread("snooze"),
  "set-aside": thread("aside"),
  star: thread("star"),
  read: thread("read"),
  trash: thread("trash"),
  spam: thread("spam"),
  "move-to-folder": thread("move"),
  label: thread("label"),
  "split-by-sender": thread("tab"),
  select: {
    when: () => uncovered() && target() != null,
    run: () => {
      ui().toggleSelect(target()!);
      if (saved()?.selectAdvance !== false && ui().openThreadId == null) move(1);
    },
  },
  "select-all": {
    when: () => listing() && ui().visibleThreadIds.length > 0 && !(document.activeElement as HTMLElement | null)?.closest("input, textarea, [contenteditable=true]"),
    run: () => {
      const { visibleThreadIds: all, selection, setSelection } = ui();
      setSelection(all.every((id) => selection.includes(id)) ? [] : all);
    },
  },
  "extend-selection-down": { when: listing, run: () => ui().extendSelection(1) },
  "extend-selection-up": { when: listing, run: () => ui().extendSelection(-1) },
  unsubscribe: { when: single, run: () => void unsubscribeThread(targets()[0]) },
  "unsubscribe-key": { when: single, run: () => void unsubscribeThread(targets()[0]) },
  undo: { when: free, run: undoAction },
  "next-thread": moveList(1),
  "prev-thread": moveList(-1),
  "list-down": { when: listing, run: () => move(1) },
  "list-up": { when: listing, run: () => move(-1) },
  "next-thread-arrow": { when: reading, run: () => move(1) },
  "prev-thread-arrow": { when: reading, run: () => move(-1) },
  "open-thread": { when: () => listing() && ui().openThreadId == null && ui().selectedThreadId != null, run: () => void openRow(ui().selectedThreadId!) },
  back: { when: free, run: back },
  "next-split": { when: () => listing() && ui().view === "inbox" && ui().openThreadId == null && onPage(), run: () => cycle(1) },
  "prev-split": { when: () => listing() && ui().view === "inbox" && ui().openThreadId == null && onPage(), run: () => cycle(-1) },
  "find-in-conversation": { when: reading, run: () => controls.reader?.find() },
  "toggle-expand-all": { when: reading, run: () => controls.reader?.expandAll() },
  "scroll-down": { when: reading, run: () => controls.reader?.scroll(1) },
  "scroll-up": { when: reading, run: () => controls.reader?.scroll(-1) },
  "next-message": { when: reading, run: () => controls.reader?.message(1) },
  "prev-message": { when: reading, run: () => controls.reader?.message(-1) },
  "go-inbox": view("inbox"),
  "go-starred": view("starred"),
  "go-drafts": view("drafts"),
  "go-outbox": tab("outbox"),
  "go-sent": view("sent"),
  "go-done": view("done"),
  "go-snoozed": view("snoozed"),
  "go-trash": view("trash"),
  "go-spam": view("spam"),
  "go-all": view("all"),
  "go-subscriptions": tab("subscriptions"),
  compose: { when: free, run: mail(newMessage) },
  reply: answerKey("reply"),
  "reply-all": { ...answerKey("replyAll"), keys: ["enter", "a"] },
  forward: answerKey("forward"),
  "quote-selection": { when: () => reading() && threadSelectionText() != null, run: () => controls.reader?.quote() },
  send: compose("send"),
  "send-done": { when: () => writing() && ui().composer?.replyTo != null, run: () => fireComposerAction("send_done") },
  "send-later": compose("send_later"),
  "insert-snippet": compose("snippet"),
  "instant-send": compose("instant_send"),
  "attach-files": compose("attach"),
  "discard-draft": compose("discard"),
  "ai-write": compose("ai"),
  "ai-proofread": compose("proofread"),
  "share-availability": compose("share_availability"),
  "ai-summarize": { when: () => reading() && !ui().composer, run: () => controls.reader?.summarize() },
  "translate-message": { when: reading, run: () => controls.reader?.translate() },
  "ask-ai": tab("assistant"),
  "copy-verification-code": { when: free, run: () => void copyLatestCode() },
  "calendar-today": { when: free, run: () => { to("calendar"); requestAnimationFrame(() => controls.calendar?.today()); } },
  "calendar-week": { when: () => free() && mobile().tab !== "calendar", run: () => to("calendar") },
  "calendar-day-view": { when: inCalendar, run: () => controls.calendar!.view("day") },
  "calendar-week-view": { when: inCalendar, run: () => controls.calendar!.view("week") },
  "calendar-month-toggle": { when: inCalendar, run: () => controls.calendar!.view("month") },
  "calendar-sidebar": { when: inCalendar, run: () => controls.calendar!.calendars() },
  "calendar-back-inbox": { when: () => free() && mobile().tab === "calendar", run: () => to("mail") },
  "create-event": { when: free, run: () => (controls.calendar ? controls.calendar.add() : newEvent()) },
  "calendar-prev": { when: inCalendar, run: () => controls.calendar!.step(-1), keys: ["-", "arrowleft"] },
  "calendar-next": { when: inCalendar, run: () => controls.calendar!.step(1), keys: ["=", "arrowright"] },
  "calendar-jump-today": { when: inCalendar, run: () => controls.calendar!.today() },
  "join-next-meeting": { when: free, run: () => void joinNext() },
  palette: { run: () => ui().set({ paletteOpen: !ui().paletteOpen }), when: () => !mobile().sheet },
  search: tab("search"),
  "search-find-key": { when: () => free() && !reading(), run: () => to("search") },
  "view-from-sender": { when: () => single() && senderAction() != null, run: () => senderAction()!.run() },
  help: { when: free, run: () => ui().set({ helpOpen: true }) },
  "sync-now": { when: free, run: () => void syncNowAndRefresh(ui().accountFilter) },
  "open-settings": tab("settings"),
  "open-ai-settings": settings("ai"),
  "open-account-settings": settings("accounts"),
  "open-shortcut-settings": settings("shortcuts"),
  "manage-snippets": settings("snippets"),
  "manage-labels": settings("labels"),
  "edit-splits": settings("splits"),
  "relabel-auto": settings("labels"),
  "print-thread": { when: single, run: () => void print(targets()[0]) },
  "print-message": { when: reading, run: () => controls.reader?.printMessage() },
  "create-rule-from-thread": { when: single, run: () => void createRuleFromThread(targets()[0]) },
  "theme-snow": theme("snow"),
  "theme-carbon": theme("carbon"),
  "theme-system": theme("system"),
};

const filed = () => ["done", "trash", "spam"].includes(ui().view);
const senderAction = () => menuFor(targets(), from()).flat().find((a) => a.id === "sender");
/** Tab moves between the inbox tabs only while no control has the focus, so it still walks the page. */
const onPage = () => document.activeElement === document.body || document.activeElement === document.documentElement;
function cycle(delta: 1 | -1) {
  const tabs = document.querySelectorAll<HTMLElement>(".inbox-tabs [data-value]");
  const at = [...tabs].findIndex((el) => el.getAttribute("aria-pressed") === "true");
  tabs[(at + delta + tabs.length) % tabs.length]?.click();
}

/** Entries for things the person made (labels, tabs, accounts) already work on
 *  the shared store; they only need to bring the mail forward. Zoom is a shared setting. */
const SHARED = /^(go-label|move-to-tab|split-tab|account-filter)-\d+$|^zoom-/;

function adopt(command: Command): Command | null {
  const own = ENTRIES[command.id];
  if (own) return { ...command, keys: own.keys ?? command.keys, when: own.when, run: own.run };
  if (!SHARED.test(command.id)) return null;
  const moves = command.id.startsWith("move-to-tab");
  return {
    ...command,
    when: (ctx) => (moves ? filing() : free()) && (command.when?.(ctx) ?? true),
    run: (ctx) => {
      if (!moves && !command.id.startsWith("zoom-")) to("mail");
      command.run(ctx);
    },
  };
}

/** Controls that use the arrows, letters or Enter themselves. */
const OWN_KEYS = "[role=slider], [role=separator], [role=radiogroup], [role=tablist], [role=listbox], [role=combobox], [role=dialog], [role=grid]";

export function onKey(e: KeyboardEvent) {
  if (e.defaultPrevented || e.isComposing) return;
  const at = e.target as Element | null;
  if (!e.metaKey && !e.ctrlKey && e.key !== "Escape" && at?.closest?.(OWN_KEYS)) return;
  dispatchKeyboardEvent(e);
  if (e.defaultPrevented) document.documentElement.dataset.keys = "on";
}

/** Switch the keyboard on. Nothing here is needed to use the app by touch. */
export function startCommands() {
  registerCommands(ALL_COMMANDS.map(adopt).filter((c) => c != null));
  window.addEventListener("keydown", onKey);
  const unhover = installHoverTarget();
  const unguard = installIframeFocusGuard();
  return () => {
    window.removeEventListener("keydown", onKey);
    unguard();
    unhover();
  };
}
