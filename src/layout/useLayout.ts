import { useMemo, useSyncExternalStore } from "react";
import { layoutFor, paneEdges, paneRects, SHORT_MAX, type Edges, type Layout, type Open, type PaneRects, type Rect } from "./layout";
import { onFold, useFold } from "./posture";
import { useLook } from "../state/look";

interface Win {
  width: number;
  height: number;
  /** Space the on-screen keyboard takes when the window doesn't shrink for it. */
  keyboard: number;
  insetBottom: number;
  insetLeft: number;
  insetRight: number;
}

function read(): Win {
  const page = document.documentElement;
  const root = getComputedStyle(page);
  const px = (name: string) => parseFloat(root.getPropertyValue(name)) || 0;
  const vv = window.visualViewport;
  const covered = vv && vv.scale === 1 ? window.innerHeight - vv.height - vv.offsetTop : 0;
  return {
    // Not innerWidth: while Android's web view starts, that can be twice the real width.
    width: page.clientWidth || window.innerWidth,
    height: page.clientHeight || window.innerHeight,
    keyboard: covered > 80 ? Math.round(covered) : 0,
    insetBottom: px("--safe-bottom"),
    insetLeft: px("--safe-left"),
    insetRight: px("--safe-right"),
  };
}

let win: Win | null = null;
let layout: Layout = layoutFor(0, 0);

const listeners = new Set<() => void>();
let stop: (() => void) | null = null;

/** One reading for everyone: the first to notice a new size must not keep it from the rest. */
function subscribe(notify: () => void) {
  listeners.add(notify);
  stop ??= watch();
  return () => {
    listeners.delete(notify);
    if (listeners.size > 0) return;
    stop?.();
    stop = null;
  };
}

function watch() {
  const update = () => {
    const next = read();
    if (win && (Object.keys(next) as (keyof Win)[]).every((k) => next[k] === win![k])) return;
    win = next;
    for (const notify of [...listeners]) notify();
  };
  // The safe area moves with the fold without an event of its own, and a page can still
  // measure what it did before when the news of the fold comes: look again until it settles.
  let timers: number[] = [];
  const settle = () => {
    timers.forEach(clearTimeout);
    timers = [0, 60, 200, 500, 1000].map((ms) => window.setTimeout(update, ms));
  };
  const off = onFold(settle);
  const page = new ResizeObserver(update);
  page.observe(document.documentElement);
  window.addEventListener("resize", update);
  window.visualViewport?.addEventListener("resize", update);
  window.visualViewport?.addEventListener("scroll", update);
  return () => {
    off();
    timers.forEach(clearTimeout);
    page.disconnect();
    window.removeEventListener("resize", update);
    window.visualViewport?.removeEventListener("resize", update);
    window.visualViewport?.removeEventListener("scroll", update);
  };
}

/** The layout as last rendered, for code that runs outside React. */
export const screenLayout = () => layout;

export function useLayout(open: Open, left: "list" | "settings" = "list"): { layout: Layout; rects: PaneRects; win: Win; /** The window without the column of buttons, when there is one. */ body: Rect } {
  const w = useSyncExternalStore(subscribe, () => (win ??= read()));
  const { screen, posture, hinge, crease, column: side = null } = useFold();
  const sideBySide = useLook((s) => s.sideBySide);
  // Wide enough for a thumb at every size; names need more, and grow with the text.
  const rail = useLook((s) => (s.names && w.height >= SHORT_MAX ? Math.max(76, Math.round((80 * s.size) / 100)) : 72));
  const { thread, composer } = open;
  // Its own memo: dragging a divider moves panes, it doesn't change the kind of layout.
  const kind = useMemo(() => layoutFor(w.width, w.height, posture, { screen, crease, hinge, sideBySide, side: !!side }), [w.width, w.height, posture, screen, crease, hinge, sideBySide, side]);
  const sizes = useLook((s) => s.panes[kind.spot]);
  layout = kind;
  return useMemo(() => {
    const rects = paneRects(kind, w.width, w.height, { thread, composer }, {
      hinge, crease, insetBottom: w.insetBottom, insetLeft: w.insetLeft, sizes, left, rail, side,
    });
    const body = kind.side ? { x: rects.nav.x > 0 ? 0 : rects.nav.width, y: 0, width: w.width - rects.nav.width, height: w.height } : { x: 0, y: 0, width: w.width, height: w.height };
    return { layout: kind, rects, win: w, body };
  }, [w, kind, hinge, crease, thread, composer, sizes, left, rail, side]);
}

/** What an area of the window keeps clear of. */
export function useEdges(area: Rect): Edges {
  const w = useSyncExternalStore(subscribe, () => (win ??= read()));
  const { corner, column } = useFold();
  return paneEdges(area, w.width, w.insetRight, corner, !!column);
}
