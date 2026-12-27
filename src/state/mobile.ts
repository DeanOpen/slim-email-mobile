import { create } from "zustand";

export type Tab = "mail" | "search" | "calendar" | "settings" | "outbox" | "assistant" | "onboarding";
export type PaneId = "list" | "reader" | "composer";
export type SwipeAction = "archive" | "snooze" | "trash" | "toggleRead" | "none";
export const SWIPE_ACTIONS: SwipeAction[] = ["archive", "snooze", "trash", "toggleRead", "none"];

export type SheetState =
  | { kind: "snooze"; ids: number[] }
  | { kind: "sendLater"; onPick: (at: number) => void }
  /** `at` opens it as a menu beside the pointer (right-click). */
  | { kind: "thread"; ids: number[]; at?: { x: number; y: number } }
  | { kind: "mailboxes" }
  | { kind: "account" };

interface MobileState {
  tab: Tab;
  /** `from` keeps a sheet on the pane that opened it, so never across a fold. */
  sheet: (SheetState & { from: PaneId }) | null;
  swipe: { left: SwipeAction; right: SwipeAction };
  setTab: (tab: Tab) => void;
  openSheet: (sheet: SheetState, from: PaneId) => void;
  closeSheet: () => void;
  setSwipe: (side: "left" | "right", action: SwipeAction) => void;
}

const SWIPE_KEY = "slimmail.swipe";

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

export const useMobile = create<MobileState>((set, get) => ({
  tab: "mail",
  sheet: null,
  swipe: savedSwipe(),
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
