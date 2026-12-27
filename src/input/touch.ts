import { lockAxis, swipeOutcome, type Axis } from "./swipe";

export interface TouchHandlers {
  /** Sideways drag; `outcome` is what letting go now would do. */
  onDrag?: (dx: number, outcome: "left" | "right" | null) => void;
  onDrop?: (outcome: "left" | "right" | null) => void;
  /** Return false to leave this touch alone. */
  accepts?: (e: TouchEvent) => boolean;
  width: () => number;
}

const EDGE = 24; // the system's own back gesture starts here

/** Touch only on purpose: a mouse or pen gets hover buttons and menus instead. */
export function attachTouch(target: HTMLElement | Document, h: TouchHandlers): () => void {
  let x = 0;
  let y = 0;
  let dx = 0;
  let axis: Axis = "pending";
  let live = false;
  let samples: { t: number; x: number }[] = [];
  let quietUntil = 0;

  const velocity = () => {
    const last = samples.at(-1);
    const first = samples.find((s) => last && last.t - s.t < 90);
    return last && first && last.t > first.t ? (last.x - first.x) / (last.t - first.t) : 0;
  };
  const start = (e: TouchEvent) => {
    if (e.touches.length !== 1 || h.accepts?.(e) === false) {
      if (live) end();
      live = false;
      return;
    }
    ({ screenX: x, screenY: y } = e.touches[0]);
    dx = 0;
    axis = "pending";
    samples = [{ t: e.timeStamp, x }];
    live = true;
  };
  const move = (e: TouchEvent) => {
    if (!live) return;
    const p = e.touches[0];
    dx = p.screenX - x;
    const dy = p.screenY - y;
    if (axis === "pending") {
      axis = lockAxis(dx, dy);
      const fromEdge = x < EDGE || x > window.innerWidth - EDGE;
      if (axis === "horizontal" && (!h.onDrag || fromEdge)) live = false;
      if (axis === "vertical") live = false;
      if (!live) return;
    }
    if (axis === "horizontal") {
      if (e.cancelable) e.preventDefault();
      samples.push({ t: e.timeStamp, x: p.screenX });
      if (samples.length > 12) samples.shift();
      h.onDrag!(dx, swipeOutcome(dx, h.width(), 0));
    }
  };
  const end = (e?: TouchEvent) => {
    if (!live) return;
    live = false;
    if (axis === "horizontal") {
      quietUntil = performance.now() + 350;
      // Holding still before letting go is not a flick.
      const idle = e && samples.length > 0 && e.timeStamp - samples.at(-1)!.t > 100;
      h.onDrop?.(e?.type === "touchend" ? swipeOutcome(dx, h.width(), idle ? 0 : velocity()) : null);
    }
  };
  // The browser still sends a click after a short swipe.
  const click = (e: Event) => {
    if (performance.now() < quietUntil) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const on = target as HTMLElement;
  on.addEventListener("touchstart", start, { passive: true });
  on.addEventListener("touchmove", move, { passive: false });
  on.addEventListener("touchend", end);
  on.addEventListener("touchcancel", end);
  on.addEventListener("click", click, true);
  return () => {
    on.removeEventListener("touchstart", start);
    on.removeEventListener("touchmove", move);
    on.removeEventListener("touchend", end);
    on.removeEventListener("touchcancel", end);
    on.removeEventListener("click", click, true);
  };
}
