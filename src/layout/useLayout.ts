import { useMemo, useSyncExternalStore } from "react";
import { layoutFor, paneRects, SHORT_MAX, type Layout, type Open, type PaneRects } from "./layout";
import { useFold } from "./posture";
import { useLook } from "../state/look";

interface Win {
  width: number;
  height: number;
  /** Space the on-screen keyboard takes when the window doesn't shrink for it. */
  keyboard: number;
  insetBottom: number;
  insetLeft: number;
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
  };
}

let win: Win | null = null;
let layout: Layout = layoutFor(0, 0);

function subscribe(notify: () => void) {
  const update = () => {
    const next = read();
    if (win && (Object.keys(next) as (keyof Win)[]).every((k) => next[k] === win![k])) return;
    win = next;
    notify();
  };
  window.addEventListener("resize", update);
  window.visualViewport?.addEventListener("resize", update);
  window.visualViewport?.addEventListener("scroll", update);
  return () => {
    window.removeEventListener("resize", update);
    window.visualViewport?.removeEventListener("resize", update);
    window.visualViewport?.removeEventListener("scroll", update);
  };
}

/** The layout as last rendered, for code that runs outside React. */
export const screenLayout = () => layout;

export function useLayout(open: Open, left: "list" | "settings" = "list"): { layout: Layout; rects: PaneRects; win: Win } {
  const w = useSyncExternalStore(subscribe, () => (win ??= read()));
  const { screen, posture, hinge, crease } = useFold();
  const sideBySide = useLook((s) => s.sideBySide);
  // Wide enough for a thumb at every size; names need more, and grow with the text.
  const rail = useLook((s) => (s.names && w.height >= SHORT_MAX ? Math.max(76, Math.round((80 * s.size) / 100)) : 72));
  const { thread, composer } = open;
  // Its own memo: dragging a divider moves panes, it doesn't change the kind of layout.
  const kind = useMemo(() => layoutFor(w.width, w.height, posture, { screen, crease, hinge, sideBySide }), [w.width, w.height, posture, screen, crease, hinge, sideBySide]);
  const sizes = useLook((s) => s.panes[kind.spot]);
  layout = kind;
  return useMemo(() => {
    const rects = paneRects(kind, w.width, w.height, { thread, composer }, {
      hinge, crease, insetBottom: w.insetBottom, insetLeft: w.insetLeft, sizes, left, rail,
    });
    return { layout: kind, rects, win: w };
  }, [w, kind, hinge, crease, thread, composer, sizes, left, rail]);
}
