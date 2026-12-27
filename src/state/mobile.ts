import type { ReactNode } from "react";
import { create } from "zustand";
import type { AttachmentMeta } from "@core/ipc/types";
import { useUi } from "@core/stores/ui";

export type Tab = "mail" | "search" | "calendar" | "settings" | "outbox" | "subscriptions" | "assistant" | "onboarding";
export type PaneId = "list" | "reader" | "composer";
export type SwipeAction = "archive" | "snooze" | "trash" | "toggleRead" | "none";
export const SWIPE_ACTIONS: SwipeAction[] = ["archive", "snooze", "trash", "toggleRead", "none"];

export type SheetState =
  | { kind: "snooze"; ids: number[] }
  /** Also when to be reminded: `title` and `remind` say so. `extra` sits below the times. */
  | { kind: "sendLater"; onPick: (at: number) => void; title?: string; remind?: boolean; extra?: ReactNode }
  /** `at` opens it as a menu beside the pointer (right-click). */
  | { kind: "thread"; ids: number[]; at?: { x: number; y: number } }
  | { kind: "mailboxes" }
  | { kind: "account" }
  /** Anything a feature wants to show in the one sheet; `id` tells two of them apart. */
  | { kind: "panel"; id: string; title: string; body: ReactNode };

interface MobileState {
  tab: Tab;
  /** `from` keeps a sheet on the pane that opened it, so never across a fold. */
  sheet: (SheetState & { from: PaneId }) | null;
  swipe: { left: SwipeAction; right: SwipeAction };
  /** The attachment shown over everything, among the files it came with. */
  viewing: { files: AttachmentMeta[]; index: number } | null;
  view: (files: AttachmentMeta[], index: number) => void;
  closeView: () => void;
  setTab: (tab: Tab) => void;
  openSheet: (sheet: SheetState, from: PaneId) => void;
  closeSheet: () => void;
  setSwipe: (side: "left" | "right", action: SwipeAction) => void;
}

const SWIPE_KEY = "slimemail.swipe";

export const SWIPE_DEFAULTS: MobileState["swipe"] = { right: "archive", left: "snooze" };

function savedSwipe(): MobileState["swipe"] {
  const fallback = SWIPE_DEFAULTS;
  try {
    const raw = JSON.parse(localStorage.getItem(SWIPE_KEY) ?? "{}") as Partial<MobileState["swipe"]>;
    const valid = (a: unknown): a is SwipeAction => SWIPE_ACTIONS.includes(a as SwipeAction);
    return {
      right: valid(raw.right) ? raw.right : fallback.right,
      left: valid(raw.left) ? raw.left : fallback.left,
    };
  } catch {
    return fallback;
  }
}

/** Show `body` in the sheet of the pane it was asked from. */
export function openPanel(id: string, title: string, body: ReactNode, from: PaneId) {
  useMobile.getState().openSheet({ kind: "panel", id, title, body }, from);
}
export const closeSheet = () => useMobile.getState().closeSheet();
/** The settings screen reads which page to show from the shared store. */
export function openSettings(settingsTab: NonNullable<ReturnType<typeof useUi.getState>["settingsTab"]>) {
  useUi.getState().set({ settingsTab });
  useMobile.getState().setTab("settings");
}

export const useMobile = create<MobileState>((set, get) => ({
  tab: "mail",
  sheet: null,
  swipe: savedSwipe(),
  viewing: null,
  view: (files, index) => set({ viewing: { files, index } }),
  closeView: () => set({ viewing: null }),
  setTab: (tab) => set({ tab }),
  openSheet: (sheet, from) => set({ sheet: { ...sheet, from } }),
  closeSheet: () => set({ sheet: null }),
  setSwipe: (side, action) => {
    const swipe = { ...get().swipe, [side]: action };
    try {
      localStorage.setItem(SWIPE_KEY, JSON.stringify(swipe));
    } catch {
      /* the choice just doesn't stick */
    }
    set({ swipe });
  },
}));
