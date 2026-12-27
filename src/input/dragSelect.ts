import { useEffect, type RefObject } from "react";
import type { Settings } from "@core/ipc/types";
import { queryClient } from "@core/queries/client";
import { useUi } from "@core/stores/ui";

/** Everything between two rows, both included, whichever comes first. */
export function between(order: readonly number[], a: number, b: number): number[] {
  const [i, j] = [order.indexOf(a), order.indexOf(b)];
  return i < 0 || j < 0 ? [] : order.slice(Math.min(i, j), Math.max(i, j) + 1);
}

const rowAt = (target: Element | null) => {
  const id = Number(target?.closest("[data-thread]")?.getAttribute("data-thread"));
  return id > 0 ? id : null;
};

const EDGE = 72;
/** Pixels to scroll in one frame while the finger is this close to an end of the list: the closer, the faster. */
export function edgeSpeed(y: number, top: number, bottom: number): number {
  const near = y < top + EDGE ? y - (top + EDGE) : y > bottom - EDGE ? y - (bottom - EDGE) : 0;
  return Math.max(-1, Math.min(1, near / EDGE)) * 14;
}

let scroller: HTMLElement | null = null;
let touched: EventTarget | null = null;

/** A finger holds this row: select it, and everything up to the row it is dragged to. */
export function selectByTouch(start: number) {
  const { selection, setSelection } = useUi.getState();
  const before = selection.includes(start) ? selection : [...selection, start];
  setSelection(before);
  const [list, target] = [scroller, touched];
  if (!list || !target) return;
  let at: { x: number; y: number } | null = null;
  let last = start;
  let frame = 0;
  const follow = () => {
    frame = requestAnimationFrame(follow);
    if (!at) return;
    const box = list.getBoundingClientRect();
    // The bar floats over the end of the list.
    const bottom = box.bottom - (parseFloat(getComputedStyle(list).paddingBottom) || 0);
    list.scrollTop += edgeSpeed(at.y, box.top, bottom);
    const over = rowAt(document.elementFromPoint(at.x, Math.max(box.top + 2, Math.min(bottom - 2, at.y))));
    if (over == null || over === last) return;
    last = over;
    const ui = useUi.getState();
    ui.setSelection([...new Set([...before, ...between(ui.visibleThreadIds, start, over)])]);
  };
  const move = (e: Event) => {
    const touch = (e as TouchEvent).touches[0];
    // Neither scrolling nor pulling to refresh meanwhile.
    e.preventDefault();
    e.stopPropagation();
    at = { x: touch.clientX, y: touch.clientY };
  };
  const end = () => {
    cancelAnimationFrame(frame);
    target.removeEventListener("touchmove", move);
    target.removeEventListener("touchend", end);
    target.removeEventListener("touchcancel", end);
  };
  // On what was touched itself: a picture that turns into a tick leaves the page, and its events no longer reach the list.
  target.addEventListener("touchmove", move, { passive: false });
  target.addEventListener("touchend", end);
  target.addEventListener("touchcancel", end);
  frame = requestAnimationFrame(follow);
}

/** Press a row with the mouse and drag to select a range. A finger holds first: `selectByTouch`. */
export function useDragSelect(list: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    scroller = el;
    const touch = (e: TouchEvent) => {
      touched = e.target;
    };
    let stop: (() => void) | null = null;
    const down = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0 || e.shiftKey || e.metaKey || e.ctrlKey) return;
      if (queryClient.getQueryData<Settings>(["settings"])?.dragSelect === false) return;
      const target = e.target as Element;
      const start = target.closest("[data-row-actions]") ? null : rowAt(target);
      if (start == null) return;
      const before = useUi.getState().selection;
      let moved = false;
      const move = (m: PointerEvent) => {
        const over = rowAt(document.elementFromPoint(m.clientX, m.clientY));
        if (over == null || (!moved && over === start)) return;
        moved = true;
        const ui = useUi.getState();
        ui.setSelection([...before, ...between(ui.visibleThreadIds, start, over)]);
      };
      const up = () => {
        stop?.();
        if (!moved) return;
        // Letting go over the first row would open it as well.
        const swallow = (c: MouseEvent) => {
          c.preventDefault();
          c.stopPropagation();
        };
        window.addEventListener("click", swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener("click", swallow, true), 0);
      };
      stop = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
        stop = null;
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
    };
    // Dragging a picture would take the pointer away.
    const still = (e: DragEvent) => rowAt(e.target as Element) != null && e.preventDefault();
    el.addEventListener("touchstart", touch, { passive: true, capture: true });
    el.addEventListener("pointerdown", down);
    el.addEventListener("dragstart", still);
    return () => {
      stop?.();
      if (scroller === el) scroller = null;
      el.removeEventListener("touchstart", touch, true);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("dragstart", still);
    };
  }, [list]);
}
