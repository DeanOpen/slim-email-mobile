import { flushSync } from "react-dom";
import { useUi } from "@core/stores/ui";
import { calm } from "../lib/slide";
import { step } from "../state/actions";
import { SWIPE_SLOP } from "./swipe";
import type { TouchHandlers } from "./touch";

/** Which side the next email comes in from, for the one about to open. */
let arriving: -1 | 0 | 1 = 0;
export function takeArrival() {
  const from = arriving;
  arriving = 0;
  return from;
}
/** Open the newer (-1) or older (1) email, coming in from its side. */
export function turnTo(id: number, delta: -1 | 1) {
  arriving = delta;
  useUi.getState().openThread(id);
}

const LEAVE = 220;

/**
 * Sideways on an open email. Alone on the screen, a swipe either way puts it
 * away and the list below shows as it goes. With `turns` it goes to the next
 * email instead. Moves the element itself: a render per touch would lag.
 */
export function readerSwipe(scroller: () => HTMLElement | null, { turns, alone }: { turns: boolean; alone: boolean }): TouchHandlers & { reset: () => void } {
  let timer = 0;
  const moving = () => (turns ? scroller() : scroller()?.closest<HTMLElement>(".pane")) ?? null;
  const width = () => scroller()?.offsetWidth ?? 360;
  const reset = () => {
    window.clearTimeout(timer);
    timer = 0;
    const el = moving();
    if (!el) return;
    el.style.transform = el.style.opacity = "";
    delete el.dataset.swiped;
    // Without this the jump back would be a slide of its own.
    void el.offsetWidth;
    el.style.transition = "";
  };
  return {
    reset,
    width,
    accepts: () => (turns || alone) && !timer,
    onDrag: (dx) => {
      const el = moving();
      if (!el || timer) return;
      // From where the finger was taken for a swipe, so nothing jumps.
      const x = dx - Math.sign(dx) * SWIPE_SLOP;
      const stuck = turns && step(dx > 0 ? -1 : 1) == null;
      el.dataset.swiped = "";
      el.style.transition = "none";
      el.style.transform = `translateX(${stuck ? x * 0.15 : x}px)`;
      if (turns && !stuck) el.style.opacity = String(1 - Math.min(1, Math.abs(x) / width()) * 0.5);
    },
    onDrop: (outcome) => {
      const el = moving();
      if (!el || timer) return;
      const delta = outcome === "right" ? -1 : 1;
      const target = turns && outcome ? step(delta) : null;
      if (!outcome || (turns && target == null)) {
        // Back to its place, with a spring.
        el.style.transition = "transform var(--duration-spring) var(--ease-spring), opacity var(--duration-standard)";
        el.style.transform = el.style.opacity = "";
        delete el.dataset.swiped;
        return;
      }
      const time = calm() ? 0 : turns ? LEAVE * 0.7 : LEAVE;
      el.style.transition = `transform ${time}ms cubic-bezier(.33,1,.68,1), opacity ${time}ms`;
      el.style.transform = `translateX(${outcome === "right" ? 100 : -100}%)`;
      if (turns) el.style.opacity = "0";
      timer = window.setTimeout(() => {
        if (target != null) turnTo(target, delta);
        else {
          // Out of sight already: it must not cross the screen again.
          el.style.transition = "none";
          flushSync(() => useUi.getState().openThread(null));
          reset();
        }
        timer = 0;
      }, time);
    },
  };
}
