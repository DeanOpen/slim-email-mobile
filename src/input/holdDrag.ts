import { haptic } from "../native/haptic";

export interface Point { x: number; y: number }

export interface HoldDragHandlers {
  /** Return false to leave this press alone. */
  begin: (at: Point, target: Element, touch: boolean) => boolean;
  move: (at: Point) => void;
  /** `keep` false: the system took the touch away, or Escape. */
  end: (keep: boolean) => void;
}

const HOLD = 280, STILL = 9, MOUSE_STILL = 4, EDGE = 56;

/**
 * Press, hold and drag with a finger; a mouse or pen drags right away. Before the
 * hold is over the finger scrolls and swipes as always, after it nothing else does.
 */
export function attachHoldDrag(scroller: HTMLElement, h: HoldDragHandlers): () => void {
  let from: Point | null = null;
  let last: Point = { x: 0, y: 0 };
  let on = false;
  let timer = 0;
  let frame = 0;
  let quietUntil = 0;

  // Held near the top or bottom, the page comes along.
  const follow = () => {
    const box = scroller.getBoundingClientRect();
    const past = last.y < box.top + EDGE ? last.y - box.top - EDGE : last.y > box.bottom - EDGE ? last.y - box.bottom + EDGE : 0;
    if (past) {
      const before = scroller.scrollTop;
      scroller.scrollTop += Math.max(-12, Math.min(12, past / 4));
      if (scroller.scrollTop !== before) h.move(last);
    }
    frame = requestAnimationFrame(follow);
  };
  const start = (target: Element, touch: boolean) => {
    if (!from || !h.begin(from, target, touch)) return void (from = null);
    on = true;
    if (touch) haptic("firm");
    frame = requestAnimationFrame(follow);
  };
  const finish = (keep: boolean) => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    from = null;
    if (!on) return;
    on = false;
    quietUntil = performance.now() + 400;
    h.end(keep);
  };
  const far = (p: Point, limit: number) => from != null && Math.hypot(p.x - from.x, p.y - from.y) > limit;

  const touchStart = (e: TouchEvent) => {
    if (e.touches.length !== 1) return finish(false);
    const p = e.touches[0];
    from = last = { x: p.clientX, y: p.clientY };
    clearTimeout(timer);
    timer = window.setTimeout(() => start(e.target as Element, true), HOLD);
  };
  const touchMove = (e: TouchEvent) => {
    const p = e.touches[0];
    const at = { x: p.clientX, y: p.clientY };
    if (!on) {
      if (far(at, STILL)) {
        clearTimeout(timer);
        from = null;
      }
      return;
    }
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    last = at;
    h.move(at);
  };
  const touchEnd = (e: TouchEvent) => {
    if (on) e.stopPropagation();
    finish(e.type === "touchend");
  };

  const down = (e: PointerEvent) => {
    if (e.pointerType === "touch" || e.button !== 0) return;
    const target = e.target as Element;
    from = last = { x: e.clientX, y: e.clientY };
    const move = (m: PointerEvent) => {
      last = { x: m.clientX, y: m.clientY };
      if (!on && far(last, MOUSE_STILL)) start(target, false);
      if (on) h.move(last);
    };
    const key = (k: KeyboardEvent) => {
      if (k.key !== "Escape" || !on) return;
      k.preventDefault();
      k.stopPropagation();
      stop(false);
    };
    const stop = (keep: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      finish(keep);
    };
    const up = () => stop(true);
    const cancel = () => stop(false);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
  };
  // Letting go is not a tap on what is under the finger.
  const click = (e: Event) => {
    if (performance.now() > quietUntil) return;
    e.preventDefault();
    e.stopPropagation();
  };
  // Holding a finger down asks Android for a menu, which would end the touch.
  const menu = (e: Event) => {
    if (from || on) e.preventDefault();
  };

  const capture = { capture: true };
  scroller.addEventListener("touchstart", touchStart, { capture: true, passive: true });
  scroller.addEventListener("touchmove", touchMove, { capture: true, passive: false });
  scroller.addEventListener("touchend", touchEnd, capture);
  scroller.addEventListener("touchcancel", touchEnd, capture);
  scroller.addEventListener("pointerdown", down);
  scroller.addEventListener("click", click, capture);
  scroller.addEventListener("contextmenu", menu);
  return () => {
    finish(false);
    scroller.removeEventListener("touchstart", touchStart, capture);
    scroller.removeEventListener("touchmove", touchMove, capture);
    scroller.removeEventListener("touchend", touchEnd, capture);
    scroller.removeEventListener("touchcancel", touchEnd, capture);
    scroller.removeEventListener("pointerdown", down);
    scroller.removeEventListener("click", click, capture);
    scroller.removeEventListener("contextmenu", menu);
  };
}
