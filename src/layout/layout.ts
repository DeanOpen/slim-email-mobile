/**
 * Where everything goes, from the window and how it folds. Never from a device
 * name: a phone, a split-screen tablet and a small desktop window that measure
 * the same get the same layout.
 */

export type SizeClass = "compact" | "medium" | "expanded";
/** "flat": no usable fold. "book": side by side around a vertical hinge.
 *  "tabletop": half-open like a laptop, hinge running across. */
export type Posture = "flat" | "book" | "tabletop";
/** Of a foldable: the one outside or the one that unfolds. "single": it has no other, or it isn't known. */
export type Screen = "outer" | "inner" | "single";
/** What pane widths are remembered for. */
export const SPOTS = [
  "compact", "medium", "expanded", "inner-compact", "inner-medium", "inner-expanded", "outer-compact", "outer-medium", "outer-expanded",
] as const;
export type PaneSpot = (typeof SPOTS)[number];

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
  screen: Screen;
  spot: PaneSpot;
  /** The buttons have a column of their own down one edge: no bars across. */
  side?: boolean;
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
/** With a fold to put between them, two panes work earlier. */
export const FOLD_PANE_MIN = 600;
export const THREE_PANE_MIN = 1200;
export const SHORT_MAX = 480;
/** Narrower than this and a pane stops being useful. */
export const LIST_MIN = 280;
export const READER_MIN = 320;
export const COMPOSER_MIN = 320;
/** Beside a fold the list would rather have its whole half than share it with a side bar. */
const FOLD_LIST_MIN = 300;
const RAIL = 80;
const RAIL_SHORT = 64;
const BOTTOM_BAR = 64;

export function sizeClass(width: number): SizeClass {
  if (width < MEDIUM_MIN) return "compact";
  return width < EXPANDED_MIN ? "medium" : "expanded";
}

interface Device {
  screen?: Screen;
  /** Where a flat inner screen folds from top to bottom. */
  crease?: number | null;
  hinge?: Rect | null;
  /** The person's own choice for the inner screen. */
  sideBySide?: boolean;
  side?: boolean;
}

/** What a pane keeps clear of. `top` null: whatever the safe area says. */
export interface Edges {
  top: number | null;
  right: number;
  /** The clock sits beside the pane's first row: this much of the row's right end is taken... */
  beside: number;
  /** ...and this much under a row of the usual height. */
  under: number;
}
const FIRST_ROW = 60, FIRST_ROW_MIN = 260;

/** The safe area is for the whole window. A pane away from the clock's corner needn't start below it. */
export function paneEdges(pane: Rect, width: number, insetRight: number, corner?: Rect, column = false): Edges {
  const right = Math.max(0, insetRight - Math.max(0, width - pane.x - pane.width));
  // With a column for it, nothing of the system is left across the top, whatever the safe area says.
  if (!corner) return { top: column ? 0 : null, right, beside: 0, under: 0 };
  const beside = Math.max(0, pane.x + pane.width - right - corner.x);
  if (pane.y >= corner.height || beside === 0) return { top: 0, right, beside: 0, under: 0 };
  if (pane.width - beside < FIRST_ROW_MIN) return { top: null, right, beside: 0, under: 0 };
  return { top: 0, right, beside, under: Math.max(0, corner.height - FIRST_ROW) };
}

export function layoutFor(
  width: number, height: number, folded: Posture = "flat", { screen = "single", crease = null, hinge = null, sideBySide = true, side = false }: Device = {},
): Layout {
  if (side && folded !== "tabletop") {
    const across = layoutFor(width, height, folded, { screen, crease, hinge, sideBySide });
    return { ...across, side: true, nav: across.panes > 1 ? "rail" : "bottom" };
  }
  const size = sizeClass(width);
  const short = height < SHORT_MAX;
  const spot: PaneSpot = screen === "single" ? size : `${screen}-${size}`;
  // The screen outside is for one hand, whatever it measures on its side.
  if (screen === "outer") return { size, short, nav: "bottom", panes: 1, posture: "flat", screen, spot };
  // Mid-fold the window can shrink before the news of the fold arrives.
  const posture = folded === "book" && size === "compact" ? "flat" : folded;
  let panes: Layout["panes"] = width >= THREE_PANE_MIN ? 3 : width >= TWO_PANE_MIN ? 2 : 1;
  if (screen === "inner" && posture === "flat") {
    if (!sideBySide) panes = 1;
    else if (crease != null && width >= FOLD_PANE_MIN && panes === 1) panes = 2;
  }
  // A hinge down the middle always makes two panes; one across makes one,
  // with its controls on the other half.
  if (posture === "book") panes = 2;
  if (posture === "tabletop") panes = 1;
  const half = posture === "book" ? hinge?.x ?? width / 2 : posture === "flat" && panes === 2 ? crease : null;
  const tight = screen === "inner" && half != null && half - RAIL < FOLD_LIST_MIN;
  const nav = size === "compact" || tight ? "bottom" : "rail";
  return { size, short, nav, panes, posture, screen, spot };
}

/**
 * Exact pane positions. `insetBottom` is the home-indicator area under a
 * bottom bar. `hinge` is the band the fold covers; nothing is placed on it.
 * `crease` is where a flat screen folds: the panes meet there until someone
 * drags the divider away.
 */
export function paneRects(
  layout: Layout,
  width: number,
  height: number,
  open: Open,
  {
    hinge = null, crease = null, insetBottom = 0, insetLeft = 0, sizes = {}, left = "list", rail = layout.short ? RAIL_SHORT : RAIL, side = null,
  }: { /** The column of buttons, when they go down one edge. */ side?: Rect | null; hinge?: Rect | null; crease?: number | null; insetBottom?: number; insetLeft?: number; sizes?: PaneSizes; left?: "list" | "settings"; /** Width of the side bar: narrower without names, wider when everything is larger. */ rail?: number } = {},
): PaneRects {
  if (side && layout.side) {
    // The column holds every bar, so the panes get the full height beside it.
    const from = side.x > 0 ? 0 : side.width;
    const move = <T extends { x: number } | null>(r: T): T => r && { ...r, x: r.x + from };
    const rects = paneRects({ ...layout, side: false, nav: "bottom" }, width - side.width, height, open, {
      hinge: hinge && { ...hinge, x: hinge.x - from }, crease: crease == null ? null : crease - from, insetBottom: -BOTTOM_BAR, sizes, left,
    });
    return {
      nav: side,
      list: move(rects.list),
      reader: move(rects.reader),
      composer: move(rects.composer),
      deck: null,
      dividers: rects.dividers.map((d) => ({ ...move(d), min: d.min + from, max: d.max + from, edge: d.edge + from })),
    };
  }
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

  const bottom = layout.nav === "bottom";
  const barH = BOTTOM_BAR + insetBottom;
  if (bottom && layout.panes === 1) {
    // An open email or composer uses the whole window, bar included.
    const full: Rect = { x: 0, y: 0, width, height };
    return {
      ...stage(open, full),
      list: { ...full, height: height - barH },
      nav: { x: 0, y: height - barH, width, height: barH },
      deck: null,
      dividers: [],
    };
  }

  const railW = rail + insetLeft;
  // Half open, the bar stays on its own side of the hinge.
  const nav: Rect = bottom
    ? { x: 0, y: height - barH, width: layout.posture === "book" ? hinge?.x ?? width / 2 : width, height: barH }
    : { x: 0, y: 0, width: railW, height };
  const area: Rect = bottom ? { x: 0, y: 0, width, height: height - barH } : { x: railW, y: 0, width: width - railW, height };

  if (layout.panes === 1) return { ...stage(open, area), nav, deck: null, dividers: [] };

  // On a hinge the panes split exactly there, and nothing moves that.
  const fixed = layout.posture === "book";
  const end = area.x + area.width;
  const three = layout.panes === 3 && open.composer !== "none" && open.thread;
  const atCrease = layout.screen === "inner" && crease != null && crease > area.x && crease < end ? crease - area.x : null;
  const wanted = sizes[left] ?? atCrease ?? (layout.size === "medium" ? 300
    // A very wide window gives the list some of the room, up to where its lines get long.
    : Math.min(Math.round(area.width * 0.4), Math.max(400, Math.min(480, Math.round(area.width * 0.24)))));
  // Half of a small inner screen can be a little under the usual minimum.
  const readerMin = atCrease == null ? READER_MIN : Math.min(READER_MIN, area.width - atCrease);
  const listMax = Math.max(LIST_MIN, area.width - readerMin - (three ? COMPOSER_MIN : 0));
  const split = fixed ? hingeSplit(area, width, hinge) : cutAt(area, clamp(wanted, LIST_MIN, listMax));
  // Nothing sits under the far half then, so it goes all the way down.
  if (bottom && fixed) split.right.height = height;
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
      // On a fold the email keeps the list's side and the answer the email's.
      const least = Math.min(COMPOSER_MIN, atCrease == null ? COMPOSER_MIN : area.width - atCrease);
      const most = Math.max(least, area.width - (atCrease == null ? READER_MIN : Math.min(READER_MIN, atCrease)));
      const pair = cutAt(area, area.width - clamp(sizes.answer ?? (atCrease == null ? Math.round(area.width / 2) : area.width - atCrease), least, most));
      return {
        ...none,
        reader: pair.left,
        composer: pair.right,
        dividers: [{ id: "answer", x: pair.right.x, min: end - most, max: end - least, edge: end }],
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
