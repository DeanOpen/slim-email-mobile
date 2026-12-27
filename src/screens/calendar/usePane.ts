import { useLayoutEffect, useState } from "react";
import type { Rect } from "../../layout/layout";
import { useFold } from "../../layout/posture";
import { useLayout } from "../../layout/useLayout";

const NOTHING_OPEN = { thread: false, composer: "none" } as const;

/**
 * Where a screen sits and how much room it has. The window decides the layout;
 * the box of the pane itself decides columns, since a screen can be given the
 * whole area or just the list's side of it.
 */
export function usePane() {
  const { layout, rects, win } = useLayout(NOTHING_OPEN);
  const { hinge } = useFold();
  const [el, ref] = useState<HTMLElement | null>(null);
  const [box, setBox] = useState<Rect>({ x: 0, y: 0, width: 0, height: 0 });

  useLayoutEffect(() => {
    if (!el) return;
    const measure = () => {
      const { x, y, width, height } = el.getBoundingClientRect();
      setBox((b) => (b.x === x && b.y === y && b.width === width && b.height === height ? b : { x, y, width, height }));
    };
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
    // The pane can move without changing size, so measure on window changes too.
  }, [el, win, rects]);

  // A vertical fold crossing this pane, in the pane's own pixels.
  const crossed = layout.posture === "book" && hinge && hinge.x > box.x && hinge.x + hinge.width < box.x + box.width;
  const fold = crossed ? { left: hinge.x - box.x, gap: hinge.width } : null;
  /** Sheets cover the pane, or the lower half of a half-open device. */
  const region = layout.posture === "tabletop" && rects.deck ? rects.deck : box;
  return { ref, layout, box, region, fold };
}
