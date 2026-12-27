/**
 * Where everything goes, from the window alone. Never from a device name: a
 * folded phone, a split-screen tablet and a small desktop window that measure
 * the same get the same layout.
 */

export type SizeClass = "compact" | "medium" | "expanded";
/** "flat": no usable fold. "book": side by side around a vertical hinge.
 *  "tabletop": half-open like a laptop, hinge running across. */
export type Posture = "flat" | "book" | "tabletop";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Layout {
  size: SizeClass;
  /** Low windows (a phone on its side): bars shrink, labels go. */
  short: boolean;
  nav: "bottom" | "rail";
  /** Panes that can show at once. */
  panes: 1 | 2 | 3;
  posture: Posture;
}

/** What is open, from the pane's point of view. */
export interface Open {
  thread: boolean;
  /** "reply" keeps the email being answered in view when there is room. */
  composer: "none" | "new" | "reply";
}

export interface PaneRects {
  nav: Rect;
  list: Rect | null;
  reader: Rect | null;
  composer: Rect | null;
  /** Lower half of a half-open device: the controls for what is above. */
  deck: Rect | null;
}

export const MEDIUM_MIN = 600;
export const EXPANDED_MIN = 840;
/** Rail + a list and a reader that are both still comfortable. */
export const TWO_PANE_MIN = 740;
export const THREE_PANE_MIN = 1200;
export const SHORT_MAX = 480;
const RAIL = 80;
const RAIL_SHORT = 64;
const BOTTOM_BAR = 64;

export function sizeClass(width: number): SizeClass {
  if (width < MEDIUM_MIN) return "compact";
  return width < EXPANDED_MIN ? "medium" : "expanded";
}

export function layoutFor(width: number, height: number, posture: Posture = "flat"): Layout {
  const size = sizeClass(width);
  const short = height < SHORT_MAX;
  const nav = size === "compact" ? "bottom" : "rail";
  let panes: Layout["panes"] = width >= THREE_PANE_MIN ? 3 : width >= TWO_PANE_MIN ? 2 : 1;
  // A hinge down the middle always makes two panes; one across makes one,
  // with its controls on the other half.
  if (posture === "book") panes = 2;
  if (posture === "tabletop") panes = 1;
  return { size, short, nav, panes, posture };
}

/**
 * Exact pane positions. `insetBottom` is the home-indicator area under a
 * bottom bar. `hinge` is the band the fold covers; nothing is placed on it.
 */
export function paneRects(
  layout: Layout,
  width: number,
  height: number,
  open: Open,
  { hinge = null, insetBottom = 0, insetLeft = 0 }: { hinge?: Rect | null; insetBottom?: number; insetLeft?: number } = {},
): PaneRects {
  if (layout.posture === "tabletop") {
    const cut = hinge ?? { x: 0, y: height / 2, width, height: 0 };
    const top: Rect = { x: 0, y: 0, width, height: cut.y };
    const low = cut.y + cut.height;
    const navH = BOTTOM_BAR + insetBottom;
    return {
      ...stage(open, top),
      nav: { x: 0, y: height - navH, width, height: navH },
      deck: { x: 0, y: low, width, height: height - low - navH },
    };
  }

  if (layout.nav === "bottom") {
    // An open email or composer uses the whole window, bar included.
    const navH = BOTTOM_BAR + insetBottom;
    const full: Rect = { x: 0, y: 0, width, height };
    return {
      ...stage(open, full),
      list: { ...full, height: height - navH },
      nav: { x: 0, y: height - navH, width, height: navH },
      deck: null,
    };
  }

  const railW = (layout.short ? RAIL_SHORT : RAIL) + insetLeft;
  const nav: Rect = { x: 0, y: 0, width: railW, height };
  const area: Rect = { x: railW, y: 0, width: width - railW, height };

  if (layout.panes === 1) return { ...stage(open, area), nav, deck: null };

  const split = splitAt(layout, area, width, hinge);
  const none = { list: null, reader: null, composer: null, nav, deck: null };
  if (open.composer !== "none") {
    if (layout.panes === 3 && open.thread) {
      const composerW = Math.min(480, Math.round(split.right.width * 0.48));
      return {
        ...none,
        list: split.left,
        reader: { ...split.right, width: split.right.width - composerW },
        composer: { ...split.right, x: width - composerW, width: composerW },
      };
    }
    // Two panes: answer beside the email being answered, write beside the list.
    if (open.composer === "reply") {
      const even = layout.posture === "book" ? split : halves(area);
      return { ...none, reader: even.left, composer: even.right };
    }
    return { ...none, list: split.left, composer: split.right };
  }
  return { ...none, list: split.left, reader: split.right };
}

function stage(open: Open, area: Rect) {
  const composer = open.composer !== "none";
  // The list stays laid out underneath, so coming back lands on the same row.
  return {
    list: area,
    reader: open.thread ? area : null,
    composer: composer ? area : null,
  };
}

function halves(area: Rect) {
  const left = Math.round(area.width / 2);
  return {
    left: { ...area, width: left },
    right: { ...area, x: area.x + left, width: area.width - left },
  };
}

function splitAt(layout: Layout, area: Rect, width: number, hinge: Rect | null) {
  if (layout.posture === "book") {
    const cut = hinge ?? { x: width / 2, y: 0, width: 0, height: area.height };
    const right = cut.x + cut.width;
    return {
      left: { ...area, width: cut.x - area.x },
      right: { ...area, x: right, width: width - right },
    };
  }
  const listW = layout.size === "medium" ? 300 : Math.min(400, Math.round(area.width * 0.4));
  return {
    left: { ...area, width: listW },
    right: { ...area, x: area.x + listW, width: area.width - listW },
  };
}
