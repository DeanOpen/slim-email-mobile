import { useEffect, useRef, useState, type ReactNode } from "react";
import { Reorder, useDragControls, useMotionValue, useReducedMotion } from "motion/react";
import { ChevronDown, ChevronUp, GripVertical } from "lucide-react";
import { Button } from "@kit/button/button";
import { motionTokens } from "@kit/lib/motion-tokens";
import styles from "./reorderable-list.module.css";

export interface ReorderableItem {
  id: string;
  title: string;
  icon?: ReactNode;
  /** Fades the name, for an item that is switched off. */
  dim?: boolean;
  /** Sits at the end of the row, such as a switch. */
  trailing?: ReactNode;
}
export interface ReorderableMessages {
  handle: (title: string, position: number, count: number) => string;
  up: (title: string) => string;
  down: (title: string) => string;
}
interface ReorderableListProps {
  items: ReorderableItem[];
  onReorder: (ids: string[]) => void;
  label: string;
  messages: ReorderableMessages;
}

/** Rows people put in their own order: drag the handle, use the arrow keys on it, or the up and down buttons. */
export function ReorderableList({ items, onReorder, label, messages }: ReorderableListProps) {
  const [moved, setMoved] = useState<string | null>(null);
  const focus = useRef<HTMLElement | null>(null);
  const ids = items.map((item) => item.id);
  useEffect(() => {
    if (!moved) return;
    // Reordering moves DOM nodes, which can drop focus. Keep it on the control that moved the row.
    if (focus.current && document.activeElement !== focus.current) focus.current.focus({ preventScroll: true });
    const timer = window.setTimeout(() => setMoved(null), 260);
    return () => window.clearTimeout(timer);
  }, [moved, ids.join()]);
  const move = (id: string, by: -1 | 1, from: HTMLElement) => {
    const at = ids.indexOf(id);
    const to = at + by;
    if (to < 0 || to >= ids.length) return;
    const next = [...ids];
    [next[at], next[to]] = [next[to], next[at]];
    focus.current = from;
    setMoved(id);
    onReorder(next);
  };
  return (
    <Reorder.Group axis="y" values={ids} onReorder={onReorder} className={styles.list} aria-label={label}>
      {items.map((item, index) => (
        <Row key={item.id} item={item} index={index} count={items.length} messages={messages} lifted={moved === item.id} onMove={move} />
      ))}
    </Reorder.Group>
  );
}

function Row({ item, index, count, messages, lifted, onMove }: {
  item: ReorderableItem; index: number; count: number; messages: ReorderableMessages; lifted: boolean;
  onMove: (id: string, by: -1 | 1, from: HTMLElement) => void;
}) {
  const controls = useDragControls();
  const reduced = useReducedMotion() ?? false;
  const [dragging, setDragging] = useState(false);
  // With reduced motion the row still follows the finger, but lands in its slot at once.
  const y = useMotionValue(0);
  return (
    <Reorder.Item
      value={item.id}
      dragControls={controls}
      dragListener={false}
      dragMomentum={false}
      style={{ y }}
      data-lifted={dragging || lifted || undefined}
      data-dim={item.dim || undefined}
      onDragStart={() => setDragging(true)}
      onDragEnd={() => {
        setDragging(false);
        if (reduced) y.jump(0);
      }}
      transition={reduced ? { duration: 0 } : motionTokens.spring.smooth}
      className={styles.row}
    >
      <Button
        type="button"
        variant="ghost"
        className={styles.handle}
        aria-label={messages.handle(item.title, index + 1, count)}
        onPointerDown={(event) => controls.start(event)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
          event.preventDefault();
          onMove(item.id, event.key === "ArrowUp" ? -1 : 1, event.currentTarget);
        }}
      >
        <GripVertical size={18} strokeWidth={1.75} aria-hidden />
      </Button>
      {item.icon && <span className={styles.icon} aria-hidden>{item.icon}</span>}
      <span className={styles.title}>{item.title}</span>
      <Button type="button" variant="ghost" className={styles.move} aria-label={messages.up(item.title)} aria-disabled={index === 0 || undefined} onClick={(e) => onMove(item.id, -1, e.currentTarget)}>
        <ChevronUp size={20} strokeWidth={1.75} aria-hidden />
      </Button>
      <Button type="button" variant="ghost" className={styles.move} aria-label={messages.down(item.title)} aria-disabled={index === count - 1 || undefined} onClick={(e) => onMove(item.id, 1, e.currentTarget)}>
        <ChevronDown size={20} strokeWidth={1.75} aria-hidden />
      </Button>
      {item.trailing}
    </Reorder.Item>
  );
}
