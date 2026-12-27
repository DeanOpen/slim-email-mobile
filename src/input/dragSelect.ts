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

/** Press a row with the mouse and drag to select a range. Touch swipes and scrolls instead. */
export function useDragSelect(list: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = list.current;
    if (!el) return;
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
    el.addEventListener("pointerdown", down);
    el.addEventListener("dragstart", still);
    return () => {
      stop?.();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("dragstart", still);
    };
  }, [list]);
}
