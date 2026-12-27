import { useMemo, useSyncExternalStore } from "react";
import { layoutFor, paneRects, type Layout, type Open, type PaneRects } from "./layout";
import { useFold } from "./posture";

interface Win {
  width: number;
  height: number;
  /** Space the on-screen keyboard takes when the window doesn't shrink for it. */
  keyboard: number;
  insetBottom: number;
  insetLeft: number;
}

function read(): Win {
  const root = getComputedStyle(document.documentElement);
  const px = (name: string) => parseFloat(root.getPropertyValue(name)) || 0;
  const vv = window.visualViewport;
  const covered = vv && vv.scale === 1 ? window.innerHeight - vv.height - vv.offsetTop : 0;
  return {
    width: window.innerWidth,
    height: window.innerHeight,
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

export function useLayout(open: Open): { layout: Layout; rects: PaneRects; win: Win } {
  const w = useSyncExternalStore(subscribe, () => (win ??= read()));
  const { posture, hinge } = useFold();
  const { thread, composer } = open;
  return useMemo(() => {
    layout = layoutFor(w.width, w.height, posture);
    const rects = paneRects(layout, w.width, w.height, { thread, composer }, {
      hinge, insetBottom: w.insetBottom, insetLeft: w.insetLeft,
    });
    return { layout, rects, win: w };
  }, [w, posture, hinge, thread, composer]);
}
