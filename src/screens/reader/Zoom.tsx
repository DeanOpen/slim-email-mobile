import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

const MAX = 5;
export const clampZoom = (z: number) => Math.min(MAX, Math.max(1, z));

/** Pinch, double tap, Ctrl and wheel. What grows is its width, so scrolling does the panning. */
export function Zoom({ zoom, onZoom, center, children }: { zoom: number; onZoom: (zoom: number) => void; center?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const at = useRef({ zoom, x: 0, y: 0 });
  const change = useRef(onZoom);
  change.current = onZoom;
  // The spot under the fingers stays under them.
  useLayoutEffect(() => {
    const el = ref.current!;
    const { zoom: before, x, y } = at.current;
    at.current = { zoom, x: el.clientWidth / 2, y: el.clientHeight / 2 };
    if (before === zoom) return;
    el.scrollLeft = (el.scrollLeft + x) * (zoom / before) - x;
    el.scrollTop = (el.scrollTop + y) * (zoom / before) - y;
  }, [zoom]);
  useEffect(() => {
    const el = ref.current!;
    let from: { gap: number; zoom: number } | null = null;
    const set = (next: number, clientX: number, clientY: number) => {
      const box = el.getBoundingClientRect();
      at.current = { zoom: at.current.zoom, x: clientX - box.left, y: clientY - box.top };
      change.current(clampZoom(next));
    };
    const gap = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const start = (e: TouchEvent) => {
      from = e.touches.length === 2 ? { gap: gap(e), zoom: at.current.zoom } : null;
    };
    const move = (e: TouchEvent) => {
      if (!from || e.touches.length !== 2) return;
      e.preventDefault();
      set(from.zoom * (gap(e) / from.gap), (e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2);
    };
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      set(at.current.zoom * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY);
    };
    const twice = (e: MouseEvent) => set(at.current.zoom > 1 ? 1 : 2.5, e.clientX, e.clientY);
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("dblclick", twice);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("dblclick", twice);
    };
  }, []);
  return (
    <div ref={ref} className="scroll h-full touch-pan-x touch-pan-y overflow-auto">
      <div className={center ? "grid min-h-full place-items-center" : "min-h-full"} style={{ width: `${zoom * 100}%` }}>{children}</div>
    </div>
  );
}
