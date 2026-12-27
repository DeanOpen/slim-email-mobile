import type { Posture, Rect, Screen } from "./layout";

/** One fold or hinge inside the window, in CSS pixels from the corner of the page. */
export interface FoldFact extends Rect {
  /** Runs from top to bottom. */
  vertical: boolean;
  half: boolean;
  /** Two areas that people see as separate, even when open flat. */
  separating: boolean;
  /** Hides what is drawn under it, like the hinge between two panels. */
  covers: boolean;
}

export interface Column extends Rect {
  edge: "left" | "right";
}

interface Size {
  width: number;
  height: number;
}

/** What the native plugin reports: facts only. See `plugins/window-fold`. */
export interface WindowFacts {
  /** Goes up with every state, so an older answer can be told from a newer one. */
  seq: number;
  /** False until the system has answered once: "no fold" means nothing before that. */
  ready: boolean;
  folds: FoldFact[];
  /** What the system draws over the page: camera, clock. iPhone only; elsewhere the safe area says enough. */
  taken?: Rect[];
  /** The edge where the system stacks buttons from top to bottom. Absent: bars go across. */
  bars?: "left" | "right" | null;
  /** Android: how much the system's own bar covers at the bottom. The web view there answers 0. */
  bottom?: number;
  /** The device has a hinge, and would report a fold if there was one in the window. */
  hinge: boolean;
  /** Only where the hinge itself says so. Null when it can't. */
  closed: boolean | null;
  /** The window is on the device's own display, not on a monitor or in desktop mode. */
  builtIn: boolean;
  /** The page, in CSS pixels. */
  view: Size;
  /** The window and the most it could be, in the same unit as each other. */
  window: Size;
  screen: Size;
}

export interface Fold {
  screen: Screen;
  posture: Posture;
  /** Band nothing may sit on, in window pixels. Null when the screen is one surface. */
  hinge: Rect | null;
  /** Where a flat screen folds from top to bottom. The place to put a divider. */
  crease: number | null;
  /** The corner the clock and camera take, where they take a corner and not a whole edge. */
  corner?: Rect;
  /** Where buttons go when the system wants them down one edge. */
  column?: Column;
  /** What the system's own bar covers at the bottom, where only the app can say it. */
  bottom?: number;
}

export const NO_FOLD: Fold = { screen: "single", posture: "flat", hinge: null, crease: null };

/** A side smaller than this isn't worth splitting the window for. */
const SIDE_MIN = 300;
const HALF_MIN = 200;

/**
 * Which screen, and how it is folded. `inner` is the shape of the inner screen
 * once a fold has been seen on it, or null. Never decided from a device name, or
 * from how wide the window is.
 */
export function decide(facts: WindowFacts, inner: Size | null = null): { fold: Fold; inner: Size | null } {
  const next = foldOf(facts, inner);
  const corner = cornerOf(facts);
  const column = columnOf(facts);
  const { bottom } = facts;
  return corner || column || bottom !== undefined ? { ...next, fold: { ...next.fold, ...(corner && { corner }), ...(column && { column }), ...(bottom !== undefined && { bottom }) } } : next;
}

/** What the system's own column of buttons measures where nothing in it says otherwise. */
const COLUMN = 84;
/** Room for back, one action, "More" and the main button. */
const COLUMN_MIN = 240;

/** The free stretch of that edge: under the clock, above the camera, or all of it. */
export function columnOf({ bars, taken = [], view }: Pick<WindowFacts, "bars" | "taken" | "view">): Column | null {
  if (!bars) return null;
  const inColumn = taken.filter((b) => (bars === "right" ? b.x + b.width > view.width - COLUMN : b.x < COLUMN) && b.width < view.width / 2);
  const width = Math.min(120, Math.max(COLUMN, ...inColumn.map((b) => Math.ceil(bars === "right" ? view.width - b.x : b.x + b.width))));
  let best = { y: 0, height: 0 };
  let from = 0;
  for (const b of [...inColumn].sort((a, z) => a.y - z.y)) {
    if (b.y - from > best.height) best = { y: from, height: b.y - from };
    from = Math.max(from, Math.ceil(b.y + b.height));
  }
  if (view.height - from > best.height) best = { y: from, height: view.height - from };
  if (best.height < COLUMN_MIN || view.width - width < 280) return null;
  return { edge: bars, x: bars === "right" ? view.width - width : 0, width, ...best };
}

/** Everything taken, as one block. Null when it isn't in a corner at the top, like a status bar across the page. */
export function cornerOf({ taken = [], view }: Pick<WindowFacts, "taken" | "view">): Rect | null {
  const boxes = taken.filter((b) => b.width > 0 && b.height > 0);
  if (boxes.length === 0) return null;
  const x = Math.floor(Math.min(...boxes.map((b) => b.x)));
  const y = Math.min(...boxes.map((b) => b.y));
  const right = Math.ceil(Math.max(...boxes.map((b) => b.x + b.width)));
  const bottom = Math.ceil(Math.max(...boxes.map((b) => b.y + b.height)));
  const width = right - x;
  if (y > 2 || right < view.width - 2 || width > view.width / 2 || bottom > view.height / 2) return null;
  return { x, y: 0, width, height: bottom };
}

function foldOf(facts: WindowFacts, inner: Size | null): { fold: Fold; inner: Size | null } {
  // Only an inner screen folds, so a fold in the window settles it.
  if (facts.folds.length > 0) return { fold: { ...NO_FOLD, screen: "inner", ...shapeOf(facts) }, inner: facts.screen };
  return { fold: { ...NO_FOLD, screen: withoutFold(facts, inner) }, inner };
}

/** No fold in the window: the outer screen, an ordinary device, a window beside the fold, or another display. */
function withoutFold({ ready, hinge, closed, builtIn, window, screen }: WindowFacts, inner: Size | null): Screen {
  if (!ready || !builtIn) return "single";
  if (closed != null) return closed ? "outer" : "inner";
  // The fold was seen on a screen of this shape: the window is beside it.
  if (inner) return sameShape(screen, inner) ? "inner" : "outer";
  if (!hinge) return "single";
  // A window that fills its screen would have the fold in it on the inner one.
  // A smaller one could be on either.
  return fills(window, screen) ? "outer" : "single";
}

function shapeOf({ folds, view }: WindowFacts): Pick<Fold, "posture" | "hinge" | "crease"> {
  const flat = { posture: "flat", hinge: null, crease: null } as const;
  const parted = (f: FoldFact) => f.half || f.separating;
  const usable = folds.filter((f) => (f.vertical
    ? Math.min(f.x, view.width - f.x - f.width) >= SIDE_MIN
    : Math.min(f.y, view.height - f.y - f.height) >= HALF_MIN));
  const offCentre = (f: FoldFact) => (f.vertical ? Math.abs(f.x + f.width / 2 - view.width / 2) : Math.abs(f.y + f.height / 2 - view.height / 2));
  // Some devices fold twice: the bent one first, then the one nearest the middle.
  const [main] = usable.sort((a, b) => Number(parted(b)) - Number(parted(a)) || offCentre(a) - offCentre(b));
  if (!main) return flat;
  const { x, y, width, height } = main;
  if (parted(main)) return { posture: main.vertical ? "book" : "tabletop", hinge: { x, y, width, height }, crease: null };
  return main.vertical ? { ...flat, crease: Math.round(x + width / 2) } : flat;
}

const fills = (window: Size, screen: Size) => Math.abs(window.width - screen.width) <= 2 && Math.abs(window.height - screen.height) <= 2;

/** Compares proportions, so turning the device or changing its resolution or density makes no difference. */
function sameShape(a: Size, b: Size): boolean {
  const ratio = (s: Size) => Math.max(s.width, s.height) / Math.max(1, Math.min(s.width, s.height));
  return Math.abs(ratio(a) / ratio(b) - 1) < 0.03;
}

export interface FactSource {
  listen(onFacts: (facts: WindowFacts) => void): Promise<unknown>;
  read(): Promise<WindowFacts>;
}

/**
 * Listens first and reads second. The other way round, a fold between the two
 * is never heard of. A read that comes back after a newer event is dropped.
 */
export async function followFold(source: FactSource, apply: (fold: Fold) => void) {
  let seen = -1;
  let inner: Size | null = null;
  const take = (facts: WindowFacts) => {
    if (facts.seq <= seen) return;
    seen = facts.seq;
    const next = decide(facts, inner);
    inner = next.inner;
    apply(next.fold);
  };
  await source.listen(take);
  take(await source.read());
}
