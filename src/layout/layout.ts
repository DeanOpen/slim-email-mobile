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

/** Every divider people can move. "composer" is the third pane, "answer" a reply beside the email it answers. */
export type PaneKey = "list" | "composer" | "answer" | "agenda" | "settings";
export type PaneSizes = Partial<Record<PaneKey, number>>;

/** A line between two panes, in window pixels. `edge` is the outer side of the pane it sizes. */
export interface Divider {
  id: PaneKey;
  x: number;
  min: number;
  max: number;
  edge: number;
}
export const widthAt = (divider: Divider, x: number) => Math.abs(x - divider.edge);

export interface PaneRects {
  nav: Rect;
  list: Rect | null;
  reader: Rect | null;
  composer: Rect | null;
  /** Lower half of a half-open device: the controls for what is above. */
  deck: Rect | null;
  dividers: Divider[];
}

export const MEDIUM_MIN = 600;
export const EXPANDED_MIN = 840;
/** Rail + a list and a reader that are both still comfortable. */
export const TWO_PANE_MIN = 740;
export const THREE_PANE_MIN = 1200;
export const SHORT_MAX = 480;
/** Narrower than this and a pane stops being useful. */
export const LIST_MIN = 280;
export const READER_MIN = 320;
export const COMPOSER_MIN = 320;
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
  {
    hinge = null, insetBottom = 0, insetLeft = 0, sizes = {}, left = "list",
  }: { hinge?: Rect | null; insetBottom?: number; insetLeft?: number; sizes?: PaneSizes; left?: "list" | "settings" } = {},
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
      dividers: [],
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
      dividers: [],
    };
  }

  const railW = (layout.short ? RAIL_SHORT : RAIL) + insetLeft;
  const nav: Rect = { x: 0, y: 0, width: railW, height };
  const area: Rect = { x: railW, y: 0, width: width - railW, height };

  if (layout.panes === 1) return { ...stage(open, area), nav, deck: null, dividers: [] };

  // On a hinge the panes split exactly there, and nothing moves that.
  const fixed = layout.posture === "book";
  const end = area.x + area.width;
  const three = layout.panes === 3 && open.composer !== "none" && open.thread;
  const wanted = sizes[left] ?? (layout.size === "medium" ? 300
    // A very wide window gives the list some of the room, up to where its lines get long.
    : Math.min(Math.round(area.width * 0.4), Math.max(400, Math.min(480, Math.round(area.width * 0.24)))));
  const listMax = Math.max(LIST_MIN, area.width - READER_MIN - (three ? COMPOSER_MIN : 0));
  const split = fixed ? hingeSplit(area, width, hinge) : cutAt(area, clamp(wanted, LIST_MIN, listMax));
  const between: Divider = { id: left, x: split.right.x, min: area.x + LIST_MIN, max: area.x + listMax, edge: area.x };
  const none = { list: null, reader: null, composer: null, nav, deck: null, dividers: fixed ? [] : [between] };
  if (open.composer !== "none") {
    if (three) {
      const composerMax = Math.max(COMPOSER_MIN, split.right.width - READER_MIN);
      const composerW = clamp(sizes.composer ?? Math.min(Math.round(split.right.width * 0.48), Math.max(480, Math.min(720, Math.round(split.right.width * 0.4)))), COMPOSER_MIN, composerMax);
      return {
        ...none,
        list: split.left,
        reader: { ...split.right, width: split.right.width - composerW },
        composer: { ...split.right, x: end - composerW, width: composerW },
        dividers: [
          { ...between, max: Math.min(between.max, end - composerW - READER_MIN) },
          { id: "composer", x: end - composerW, min: end - composerMax, max: end - COMPOSER_MIN, edge: end },
        ],
      };
    }
    // Two panes: answer beside the email being answered, write beside the list.
    if (open.composer === "reply") {
      if (fixed) return { ...none, reader: split.left, composer: split.right };
      const most = Math.max(COMPOSER_MIN, area.width - READER_MIN);
      const pair = cutAt(area, area.width - clamp(sizes.answer ?? Math.round(area.width / 2), COMPOSER_MIN, most));
      return {
        ...none,
        reader: pair.left,
        composer: pair.right,
        dividers: [{ id: "answer", x: pair.right.x, min: end - most, max: end - COMPOSER_MIN, edge: end }],
      };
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

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function cutAt(area: Rect, leftW: number) {
  return {
    left: { ...area, width: leftW },
    right: { ...area, x: area.x + leftW, width: area.width - leftW },
  };
}

function hingeSplit(area: Rect, width: number, hinge: Rect | null) {
  const cut = hinge ?? { x: width / 2, y: 0, width: 0, height: area.height };
  const right = cut.x + cut.width;
  return {
    left: { ...area, width: cut.x - area.x },
    right: { ...area, x: right, width: width - right },
  };
}
