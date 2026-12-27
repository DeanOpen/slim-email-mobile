import { useEffect } from "react";
import { queryClient } from "@core/queries/client";
import type { ThreadDetail } from "@core/ipc/types";
import { useUi } from "@core/stores/ui";
import { answerThread, newMessage, openRow, step, threadActions, undoAction } from "../state/actions";
import { useMobile } from "../state/mobile";
import { screenLayout } from "../layout/useLayout";

/**
 * The mouse and keyboard layer. Nothing here is needed to use the app: it
 * switches on when a mouse moves or a shortcut is pressed (a docked phone, a
 * tablet with a keyboard), and touching the screen switches it off again.
 */
export function useDesktopInput() {
  useEffect(() => {
    const root = document.documentElement;
    const pointer = (e: PointerEvent) => {
      root.dataset.pointer = e.pointerType === "mouse" ? "mouse" : "touch";
      if (e.type === "pointerdown") delete root.dataset.keys;
    };
    window.addEventListener("pointermove", pointer, { passive: true });
    window.addEventListener("pointerdown", pointer, { passive: true });
    window.addEventListener("keydown", onShortcut);
    return () => {
      window.removeEventListener("pointermove", pointer);
      window.removeEventListener("pointerdown", pointer);
      window.removeEventListener("keydown", onShortcut);
    };
  }, []);
}

const TYPING = "input, textarea, select, [contenteditable=true]";

export function onShortcut(e: KeyboardEvent) {
  if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
  if ((e.target as Element | null)?.closest?.(TYPING)) return;
  const ui = useUi.getState();
  const mobile = useMobile.getState();
  if (mobile.sheet || mobile.tab !== "mail") return;

  const target = ui.openThreadId ?? ui.selectedThreadId;
  const ids = ui.selection.length > 0 ? ui.selection : target != null ? [target] : [];
  const actions = threadActions(ids, ui.openThreadId != null ? "reader" : "list");
  const detail = () => queryClient.getQueryData<ThreadDetail>(["thread", ui.openThreadId]);
  const move = (delta: 1 | -1) => {
    const next = step(delta);
    if (next == null) return;
    if (ui.openThreadId != null || screenLayout().panes > 1) ui.openThread(next);
    else ui.set({ selectedThreadId: next });
  };

  const keys: Record<string, () => void> = {
    j: () => move(1),
    k: () => move(-1),
    c: newMessage,
    z: undoAction,
    x: () => target != null && ui.toggleSelect(target),
    ...(ids.length > 0 && {
      e: actions.archive.run,
      h: actions.snooze.run,
      s: actions.star.run,
      u: actions.read.run,
      "#": actions.trash.run,
      "!": actions.spam.run,
    }),
    ...(ui.openThreadId != null
      ? {
          r: () => answerThread(detail(), "reply"),
          a: () => answerThread(detail(), "reply_all"),
          f: () => answerThread(detail(), "forward"),
        }
      : ui.selectedThreadId != null &&
        !(e.target as Element | null)?.closest?.("button, a") && {
          Enter: () => void openRow(ui.selectedThreadId!),
        }),
    Escape: () => {
      if (ui.selection.length > 0) ui.clearSelection();
      else if (ui.composer) ui.closeComposer();
      else if (ui.openThreadId != null) ui.openThread(null);
    },
  };
  const run = keys[e.key];
  if (!run) return;
  e.preventDefault();
  document.documentElement.dataset.keys = "on";
  run();
}
