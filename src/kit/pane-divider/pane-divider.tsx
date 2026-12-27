import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import styles from "./pane-divider.module.css";

/** Keyboard steps in px; Shift takes the larger one. */
const STEP = 16, BIG_STEP = 64;
/** Two taps this close together, without moving, put the divider back. */
const DOUBLE_TAP_MS = 350;
const SLOP = 3;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export interface PaneDividerProps {
  /** Names the pane it sizes. */
  label: string;
  /** Where it sits, in px from the left of its container, and how far it may go. */
  x: number;
  min: number;
  max: number;
  /** Width everything shares, to tell assistive technology a percentage. */
  total: number;
  onMove: (x: number) => void;
  /** The drag or key press is over: time to remember the size. */
  onEnd: () => void;
  onReset: () => void;
}

/**
 * The line between two panes that people drag to trade space. The owner lays the panes out and stores the size;
 * this only reports where the line should go. Arrows move it, Home and End go to the limits, Enter or a double tap resets,
 * Escape puts a drag back.
 */
export function PaneDivider({ label, x, min, max, total, onMove, onEnd, onReset }: PaneDividerProps) {
  const [active, setActive] = useState(false);
  const drag = useRef<{ pointer: number; from: number; x: number; moved: boolean } | null>(null);
  const tapped = useRef(-Infinity);

  const stop = () => {
    drag.current = null;
    setActive(false);
    delete document.documentElement.dataset.resizing;
  };
  // Folding can take the divider away in the middle of a drag.
  useEffect(() => () => { delete document.documentElement.dataset.resizing; }, []);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (drag.current || !event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    // Keeps the focus, and the on-screen keyboard, where it is.
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointer: event.pointerId, from: event.clientX, x, moved: false };
    setActive(true);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    const dx = event.clientX - current.from;
    if (!current.moved) {
      if (Math.abs(dx) < SLOP) return;
      current.moved = true;
      document.documentElement.dataset.resizing = "";
    }
    onMove(clamp(current.x + dx, min, max));
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    stop();
    if (current.moved) return onEnd();
    const twice = event.timeStamp - tapped.current < DOUBLE_TAP_MS;
    tapped.current = twice ? -Infinity : event.timeStamp;
    if (twice) onReset();
  }

  function onPointerCancel(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    stop();
    if (current.moved) onEnd();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const step = event.shiftKey ? BIG_STEP : STEP;
    const to = { ArrowLeft: x - step, ArrowRight: x + step, Home: min, End: max }[event.key];
    if (to == null && event.key !== "Enter") return;
    event.preventDefault();
    event.stopPropagation();
    if (to == null) return onReset();
    onMove(clamp(to, min, max));
    onEnd();
  }

  // Escape reaches a drag even though the pointer, not the keyboard, has the divider.
  const undo = useRef(() => {});
  undo.current = () => {
    const current = drag.current;
    if (!current) return;
    stop();
    if (current.moved) onMove(current.x);
    onEnd();
  };
  useEffect(() => {
    if (!active) return;
    const press = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      undo.current();
    };
    window.addEventListener("keydown", press, true);
    return () => window.removeEventListener("keydown", press, true);
  }, [active]);

  const percent = (at: number) => Math.round((at / Math.max(1, total)) * 100);
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={percent(x)}
      aria-valuemin={percent(min)}
      aria-valuemax={percent(max)}
      aria-valuetext={`${percent(x)}%`}
      data-active={active || undefined}
      className={styles.divider}
      style={{ left: x }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onKeyDown={onKeyDown}
    >
      <span className={styles.grip} aria-hidden="true" />
    </div>
  );
}
