import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { motion, useReducedMotion } from "motion/react";
import type { ContextMenuItem } from "@kit/context-menu/context-menu";
import styles from "@kit/context-menu/context-menu.module.css";
import { motionTokens } from "@kit/lib/motion-tokens";

/**
 * The kit's context menu, opened at a point by one owner for a whole list.
 * The shared one also opens on a plain click, which a list row needs for itself.
 */
export function PointerMenu({
  at, groups, label, onClose,
}: { at: { x: number; y: number; /** Ends at the point instead of starting there. */ up?: boolean }; groups: ContextMenuItem[][]; label: string; onClose: () => void }) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState(at);
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const el = ref.current!;
    setPlace({
      x: Math.max(8, Math.min(at.x, window.innerWidth - el.offsetWidth - 8)),
      y: Math.max(8, Math.min(at.up ? at.y - el.offsetHeight : at.y, window.innerHeight - el.offsetHeight - 8)),
    });
  }, [at]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus({ preventScroll: true });
    const outside = (e: Event) => {
      // Its own list scrolls too, when the window is low.
      if (!ref.current?.contains(e.target as Node)) close.current();
    };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("scroll", outside, true);
    window.addEventListener("resize", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("scroll", outside, true);
      window.removeEventListener("resize", outside);
      before?.focus({ preventScroll: true });
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    const all = [...ref.current!.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    const now = all.indexOf(document.activeElement as HTMLElement);
    const next = { ArrowDown: (now + 1) % all.length, ArrowUp: (now <= 0 ? all.length : now) - 1, Home: 0, End: all.length - 1 }[e.key];
    if (e.key === "Escape" || e.key === "Tab") close.current();
    else if (next != null) all[next]?.focus();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return createPortal(
    <motion.div
      ref={ref}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      className={`${styles.menu} scroll max-h-[calc(100dvh-16px)]`}
      style={{ left: place.x, top: place.y, transformOrigin: at.up ? "50% 100%" : "0 0" }}
      initial={reduced ? false : { opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={reduced ? { duration: 0 } : motionTokens.spring.snappy}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      {groups.map((items, i) => (
        <div key={i} role="group" className={i ? "mt-1 border-t border-line-soft pt-1" : undefined}>
          {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          tabIndex={-1}
          className={`${styles.item} ${item.destructive ? styles.destructive : ""} over:bg-bg2 focus:bg-bg2`}
          onClick={() => {
            close.current();
            item.onSelect?.();
          }}
        >
          <span className={styles.icon} aria-hidden="true">{item.icon}</span>
          <span>{item.label}</span>
        </button>
          ))}
        </div>
      ))}
    </motion.div>,
    document.body,
  );
}
