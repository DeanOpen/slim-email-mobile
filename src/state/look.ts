import { create } from "zustand";
import { SPOTS, type Layout, type PaneKey, type PaneSizes, type PaneSpot } from "../layout/layout";
import { SWIPE_DEFAULTS, useMobile } from "./mobile";

/** How this person likes the interface. Stays on this device: a phone and a tablet want different things. */
export const NAV_ITEMS = ["mail", "search", "calendar", "settings"] as const;
export type NavItem = (typeof NAV_ITEMS)[number];
/** Without these there is no way back to the mail, or to this choice. */
export const ALWAYS_SHOWN: readonly NavItem[] = ["mail", "settings"];
export const TOOLBAR_ITEMS = ["archive", "trash", "snooze", "read", "spam", "replyAll", "forward"] as const;
export type ToolbarItem = (typeof TOOLBAR_ITEMS)[number];
const DENSITIES = ["comfortable", "compact"] as const;
const WIDE_SPOTS = ["header", "rail", "floating"] as const;
const PHONE_SPOTS = ["bar", "floating"] as const;
/** Of the normal size, in percent. */
export const SIZES = [80, 90, 100, 110, 120] as const;
const PANES: PaneKey[] = ["list", "composer", "answer", "agenda", "settings"];

export interface Look {
  /** How big text, buttons and icons are. */
  size: (typeof SIZES)[number];
  /** Names with the icons of the side bar, the toolbars and the main buttons. */
  names: boolean;
  /** Senders, subjects and events on the home screen, not only the count. */
  widgetContent: boolean;
  density: (typeof DENSITIES)[number];
  /** Lines of message text per row. Null follows the shared "message previews" setting. */
  lines: 0 | 1 | 2 | null;
  pictures: boolean;
  /** Labels on each row of the list. */
  labels: boolean;
  nav: NavItem[];
  hidden: NavItem[];
  toolbar: ToolbarItem[];
  composeWide: (typeof WIDE_SPOTS)[number];
  composePhone: (typeof PHONE_SPOTS)[number];
  /** List and email together on the open screen of a foldable. */
  sideBySide: boolean;
  /** Swiping an open email goes to the next one. Otherwise it closes the email. */
  swipeEmails: boolean;
  /** Pane widths people dragged, per window class and per screen of a foldable. */
  panes: Partial<Record<PaneSpot, PaneSizes>>;
}

export const DEFAULT_LOOK: Look = {
  size: 100,
  names: false,
  widgetContent: true,
  density: "comfortable",
  lines: null,
  pictures: true,
  labels: true,
  nav: [...NAV_ITEMS],
  hidden: [],
  toolbar: ["archive", "trash", "snooze"],
  composeWide: "header",
  composePhone: "bar",
  sideBySide: true,
  swipeEmails: false,
  panes: {},
};

const KEY = "slimemail.layout";

/** Whatever was stored, turned into something usable: unknown values fall back, missing items come back. */
export function readLook(raw: string | null): Look {
  let saved: Partial<Record<keyof Look, unknown>> = {};
  try {
    const parsed: unknown = JSON.parse(raw ?? "{}");
    if (parsed && typeof parsed === "object") saved = parsed;
  } catch {
    /* start from the defaults */
  }
  const one = <T,>(value: unknown, allowed: readonly T[], fallback: T) => (allowed.includes(value as T) ? (value as T) : fallback);
  const some = <T,>(value: unknown, allowed: readonly T[]) =>
    Array.isArray(value) ? [...new Set(value as T[])].filter((x) => allowed.includes(x)) : null;
  const nav = some(saved.nav, NAV_ITEMS) ?? [];
  const panes: Look["panes"] = {};
  const given = (saved.panes ?? {}) as Record<string, Record<string, unknown> | undefined>;
  for (const spot of SPOTS) {
    const widths = Object.entries(given[spot] ?? {}).filter(([key, w]) => PANES.includes(key as PaneKey) && Number.isFinite(w));
    if (widths.length > 0) panes[spot] = Object.fromEntries(widths) as PaneSizes;
  }
  return {
    size: one(saved.size, SIZES, DEFAULT_LOOK.size),
    names: one(saved.names, [true, false], DEFAULT_LOOK.names),
    widgetContent: one(saved.widgetContent, [true, false], DEFAULT_LOOK.widgetContent),
    density: one(saved.density, DENSITIES, DEFAULT_LOOK.density),
    lines: one(saved.lines, [0, 1, 2, null] as const, null),
    pictures: one(saved.pictures, [true, false], true),
    labels: one(saved.labels, [true, false], true),
    nav: [...nav, ...NAV_ITEMS.filter((x) => !nav.includes(x))],
    hidden: (some(saved.hidden, NAV_ITEMS) ?? []).filter((x) => !ALWAYS_SHOWN.includes(x)),
    toolbar: some(saved.toolbar, TOOLBAR_ITEMS) ?? DEFAULT_LOOK.toolbar,
    composeWide: one(saved.composeWide, WIDE_SPOTS, DEFAULT_LOOK.composeWide),
    composePhone: one(saved.composePhone, PHONE_SPOTS, DEFAULT_LOOK.composePhone),
    sideBySide: one(saved.sideBySide, [true, false], true),
    swipeEmails: one(saved.swipeEmails, [true, false], false),
    panes,
  };
}

function stored(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export const useLook = create<Look>(() => readLook(stored()));

/** Everything is measured in rem, so the size of the root is the size of the app. Icons follow `--ui` (kit/theme.css). */
const applySize = ({ size }: Pick<Look, "size">) => document.documentElement.style.setProperty("--size", String(size / 100));
if (typeof document !== "undefined") {
  applySize(useLook.getState());
  useLook.subscribe((now, before) => now.size !== before.size && applySize(now));
}

export function saveLook() {
  try {
    localStorage.setItem(KEY, JSON.stringify(useLook.getState()));
  } catch {
    /* the choice just doesn't stick */
  }
}

export function setLook(patch: Partial<Look>) {
  useLook.setState(patch);
  saveLook();
}

/** Follows the finger, so it only stores once the drag ends (`saveLook`). Null goes back to the default width. */
export function setPane(spot: PaneSpot, key: PaneKey, width: number | null) {
  const { panes } = useLook.getState();
  const next = { ...panes[spot] };
  if (width == null) delete next[key];
  else next[key] = Math.round(width);
  useLook.setState({ panes: { ...panes, [spot]: next } });
}

/** Everything back to how it came, swipes included. Returns the way back. */
export function resetLook(): () => void {
  const look = useLook.getState();
  const { swipe, setSwipe } = useMobile.getState();
  const swipes = (to: typeof swipe) => {
    setSwipe("left", to.left);
    setSwipe("right", to.right);
  };
  setLook(DEFAULT_LOOK);
  swipes(SWIPE_DEFAULTS);
  return () => {
    setLook(look);
    swipes(swipe);
  };
}

/** Whether Compose hangs in the corner of the list. Half open, it has its own big button instead. */
export const composeFloats = (look: Look, layout: Layout) =>
  layout.posture !== "tabletop" && (layout.nav === "bottom" ? look.composePhone : look.composeWide) === "floating";

export const shownNav = (look: Pick<Look, "nav" | "hidden">) => look.nav.filter((x) => !look.hidden.includes(x));
