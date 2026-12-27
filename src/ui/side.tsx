import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { LucideIcon } from "lucide-react";
import { cx, IconButton } from "./basics";

/** The column at the right edge, under the clock, on a phone that has one. Whichever
 *  screen is on top puts its buttons there; null everywhere else. */
export const SideContext = createContext<HTMLElement | null>(null);
export const useSide = () => useContext(SideContext);

export function InSide({ children }: { children: ReactNode }) {
  const side = useSide();
  return side ? createPortal(children, side) : null;
}

export interface SideButton {
  id: string;
  icon: LucideIcon;
  label: string;
  run: () => void;
  active?: boolean;
  disabled?: boolean;
  /** Fills the picture in, like a star that is set. */
  filled?: boolean;
}

const BUTTON = 48;

/** Buttons that belong together share one rounded frame. */
export function SideGroup({ buttons }: { buttons: SideButton[] }) {
  if (buttons.length === 0) return null;
  return (
    <div className="side-group">
      {buttons.map((b) => (
        <IconButton
          key={b.id}
          icon={b.icon}
          label={b.label}
          active={b.active}
          aria-pressed={b.active ?? b.filled}
          disabled={b.disabled}
          onClick={b.run}
          className={cx("h-12 w-13!", b.filled && "[&_svg]:fill-star [&_svg]:text-star")}
        />
      ))}
    </div>
  );
}

/**
 * What moves around at the top, what acts at the bottom under the thumb, the main
 * action last. When it gets low (the keyboard is up), actions leave from the end
 * of the list, then all at the top but the way back; "More" and the main action stay.
 */
export function SideBar({ label, top = [], actions, more, main, keep }: {
  label: string;
  top?: SideButton[][];
  actions: SideButton[];
  more?: SideButton;
  main?: SideButton;
  /** Tapping a button must not close the on-screen keyboard. */
  keep?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(480);
  useLayoutEffect(() => {
    const el = ref.current!;
    const watcher = new ResizeObserver(() => setRoom(el.clientHeight));
    watcher.observe(el);
    return () => watcher.disconnect();
  }, []);
  const fits = sideFit(room, top.map((g) => g.length), actions.length, !!more, !!main);
  return (
    <div ref={ref} role="toolbar" aria-orientation="vertical" aria-label={label} className="side-bar" onPointerDown={keep ? (e) => e.preventDefault() : undefined}>
      {top.slice(0, fits.top ? undefined : 1).map((g) => <SideGroup key={g[0].id} buttons={g} />)}
      <span className="flex-1" />
      <SideGroup buttons={[...actions.slice(0, fits.actions), ...(more ? [more] : [])]} />
      {main && <IconButton icon={main.icon} label={main.label} variant="primary" disabled={main.disabled} onClick={main.run} className="h-13 w-13! rounded-full!" />}
    </div>
  );
}

/** How many actions there is height for, and whether the groups at the top still fit. */
export function sideFit(room: number, top: number[], actions: number, more: boolean, main: boolean): { top: boolean; actions: number } {
  const GAP = 8, MAIN = 52, FRAME = 4;
  const fixed = (more ? BUTTON : 0) + FRAME + (main ? MAIN + GAP : 0);
  const above = top.reduce((sum, n) => sum + n * BUTTON + FRAME + GAP, 0);
  const back = top.length > 0 ? top[0] * BUTTON + FRAME + GAP : 0;
  const least = Math.min(actions, 2);
  const withTop = Math.floor((room - fixed - above) / BUTTON);
  if (withTop >= least) return { top: true, actions: Math.min(actions, withTop) };
  return { top: false, actions: Math.max(0, Math.min(actions, Math.floor((room - fixed - back) / BUTTON))) };
}
