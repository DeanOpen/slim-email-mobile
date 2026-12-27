import { useLayoutEffect, useRef, useState } from "react";
import type { ThreadAction } from "../state/actions";
import { BarButton } from "./basics";

/** Icon and name need this much each, or just the icon where the bar is low. */
const SLOT = 58, BARE_SLOT = 48;

/** As many of the chosen actions as fit; "More" keeps the last place and has them all. */
export function ToolbarActions({ actions, more, bare }: { actions: ThreadAction[]; more: ThreadAction; bare: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [slots, setSlots] = useState(4);
  useLayoutEffect(() => {
    const el = ref.current!;
    const measure = () => setSlots(Math.max(1, Math.floor(el.clientWidth / (bare ? BARE_SLOT : SLOT))));
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [bare]);
  return (
    <div ref={ref} className="flex min-w-0 flex-1">
      {[...actions.slice(0, slots - 1), more].map((a) => <BarButton key={a.id} action={a} bare={bare} className="max-w-18" />)}
    </div>
  );
}
