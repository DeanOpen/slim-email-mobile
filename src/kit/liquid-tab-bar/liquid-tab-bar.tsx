/* Contains Arc Pro source, https://uiarc.dev/license. Not covered by the open source licence of this project. */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { AnimatePresence, animate, motion, motionValue, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import type { MotionValue, Transition } from "motion/react";
import { motionTokens } from "@kit/lib/motion-tokens";
import styles from "./liquid-tab-bar.module.css";

export interface LiquidTab {
  value: string;
  label: string;
  icon: ReactNode;
  /** A count on the icon, such as unread messages. It leaves at 0. */
  badge?: number;
  /** Spoken with the tab, such as "3 unread". Defaults to the number. */
  badgeLabel?: string;
  /** Opens something when tapped while selected. Its mark follows the label. */
  more?: { mark: ReactNode; spoken: string; open: (tab: HTMLElement) => void };
}

/**
 * The main areas of the app along the bottom edge. The selection is a lens that slides to the new tab, taking its width as it goes; the label it
 * leaves fades out at once and the new one fades in as the lens arrives. Grab the lens and throw it, or use the arrow keys.
 */
export interface LiquidTabBarProps {
  tabs: LiquidTab[];
  /** May name a screen that has no tab here: then nothing is selected. */
  value: string;
  onValueChange: (value: string) => void;
  /** Width of a tab without its label. At least 48; the track's own padding makes up the height. */
  slot?: number;
  /** No label on the selected tab, for bars too narrow to open one. */
  bare?: boolean;
  label: string;
}

/** Geometry in px. Keep in step with the stylesheet. */
const PAD = 4, GAP = 2, HEIGHT = 40, ICON = 22, LABEL_GAP = 8, BADGE_ROOM = 16;
/** How far the lens leans toward a pressed tab, in tabs. */
const LEAN = .14;
/** A label shows only once its tab is this far open: by then the lens already covers the whole word. */
const LABEL_FROM = .9, LABEL_SPAN = .1;

const { spring } = motionTokens;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round = (value: number) => Math.round(value * 100) / 100;
/** Shared spring characters restated as stiffness and damping, so a new target keeps the current velocity. */
const physical = (visualDuration: number, bounce: number): Transition => {
  const root = 2 * Math.PI / (visualDuration * 1.2);
  return { type: "spring", stiffness: root * root, damping: 2 * (1 - bounce) * root, mass: 1, restDelta: .0005, restSpeed: .02 };
};
const glide = physical(spring.morph.visualDuration, spring.morph.bounce);
const leave: Transition = { duration: motionTokens.duration.instant, ease: "easeOut" };
/** While held, the edges chase the finger: the one in front almost rigidly, the one behind with a short drag. */
const heldLead = physical(.07, 0), heldTrail = physical(spring.snappy.visualDuration, 0);
const quick = physical(spring.snappy.visualDuration, 0);
/** Resistance past the first or last tab, in tabs. */
const rubber = (overshoot: number, limit = .45, constant = .55) => overshoot * limit * constant / (limit + constant * Math.abs(overshoot));

interface Geometry { lefts: number[]; widths: number[]; total: number }
function measure(widths: number[]): Geometry {
  const lefts: number[] = [];
  let x = PAD;
  for (const width of widths) { lefts.push(x); x += width + GAP; }
  return { lefts, widths, total: x - GAP + PAD };
}
/** Left edge and width at a fractional tab position, extrapolated past either end. */
function at({ lefts, widths }: Geometry, p: number) {
  const last = lefts.length - 1;
  if (p <= 0) return { left: lefts[0] + p * (widths[0] + GAP), width: widths[0] };
  if (p >= last) return { left: lefts[last] + (p - last) * (widths[last] + GAP), width: widths[last] };
  const i = Math.floor(p), f = p - i;
  return { left: lefts[i] + f * (lefts[i + 1] - lefts[i]), width: widths[i] + f * (widths[i + 1] - widths[i]) };
}
/** The fractional tab position whose center sits at x. */
function positionAt(layout: Geometry, x: number) {
  const centers = layout.lefts.map((left, i) => left + layout.widths[i] / 2), last = centers.length - 1;
  if (last <= 0) return 0;
  if (x <= centers[0]) return (x - centers[0]) / (centers[1] - centers[0]);
  if (x >= centers[last]) return last + (x - centers[last]) / (centers[last] - centers[last - 1]);
  for (let i = 0; i < last; i++) if (x <= centers[i + 1]) return i + (x - centers[i]) / (centers[i + 1] - centers[i]);
  return last;
}

interface Gesture { pointer: number; x: number; grab: number; last: number; dragging: boolean; direction: number; history: { t: number; p: number }[] }

export function LiquidTabBar({ tabs, value, onValueChange, slot = 64, bare = false, label }: LiquidTabBarProps) {
  const reduced = !!useReducedMotion();
  const count = tabs.length;
  const found = tabs.findIndex(tab => tab.value === value);
  const activeIndex = Math.max(0, found);
  const rowRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const measureRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const gesture = useRef<Gesture | null>(null);
  const suppressClick = useRef(false);
  const [labelWidths, setLabelWidths] = useState<number[]>([]);
  const [held, setHeld] = useState(false);

  // One open amount per tab, kept by value so a tab keeps its state when the list changes around it.
  const [opens] = useState(() => new Map<string, MotionValue<number>>());
  // Whether a tab may show its label at all: it drops at once when the tab is left, so the old label never trails the lens.
  const [shows] = useState(() => new Map<string, MotionValue<number>>());
  const valueIn = (map: Map<string, MotionValue<number>>, tab: LiquidTab, index: number) => {
    let mv = map.get(tab.value);
    if (!mv) { mv = motionValue(index === found ? 1 : 0); map.set(tab.value, mv); }
    return mv;
  };
  const openValues = tabs.map((tab, i) => valueIn(opens, tab, i));
  const showValues = tabs.map((tab, i) => valueIn(shows, tab, i));

  const left = useMotionValue(activeIndex), right = useMotionValue(activeIndex);
  const lean = useMotionValue(0), pressed = useMotionValue(0);
  // A count on the icon pushes the label along, so the two never touch.
  const roomFor = (i: number) => bare ? 0 : LABEL_GAP + (tabs[i]?.badge ? BADGE_ROOM : 0) + (labelWidths[i] ?? 0);
  const widthOf = (i: number, amount: number) => slot + roomFor(i) * clamp(amount, 0, 1);
  const layoutNow = () => measure(openValues.map((mv, i) => widthOf(i, mv.get())));

  const clipPath = useTransform(() => {
    const layout = layoutNow();
    const l = left.get(), r = right.get(), leaning = lean.get(), inset = pressed.get() * 2;
    const start = at(layout, Math.min(l, r) + Math.min(leaning, 0)), end = at(layout, Math.max(l, r) + Math.max(leaning, 0));
    return `inset(${round(PAD + inset)}px ${round(layout.total - end.left - end.width + inset)}px ${round(PAD + inset)}px ${round(start.left + inset)}px round ${round(HEIGHT / 2 - inset)}px)`;
  });
  const total = useTransform(() => layoutNow().total);

  // Labels are measured once they render, so a tab opens to exactly the width of its words.
  useLayoutEffect(() => {
    const next = measureRefs.current.slice(0, count).map(node => Math.ceil(node?.offsetWidth ?? 0));
    setLabelWidths(current => current.length === next.length && current.every((w, i) => w === next[i]) ? current : next);
  }, [count, tabs]);

  // A new value opens its label and sends the lens there.
  const order = tabs.map(tab => tab.value).join("\n");
  useEffect(() => {
    order.split("\n").forEach((name, i) => {
      const to = i === found ? 1 : 0, open = opens.get(name), shown = shows.get(name);
      if (!open || !shown) return;
      if (reduced) open.jump(to); else animate(open, to, glide);
      if (reduced || to === 1) shown.jump(to); else animate(shown, 0, leave);
    });
    if (reduced) { lean.jump(0); left.jump(activeIndex); right.jump(activeIndex); return; }
    animate(lean, 0, quick);
    if (gesture.current?.dragging) return;
    animate(left, activeIndex, glide);
    animate(right, activeIndex, glide);
  }, [activeIndex, found, lean, left, opens, order, reduced, right, shows]);

  function select(index: number, focus = false) {
    const tab = tabs[index];
    if (!tab) return;
    if (focus) tabRefs.current[index]?.focus({ preventScroll: true });
    if (tab.value !== value) onValueChange(tab.value);
    else if (!focus && tabRefs.current[index]) tab.more?.open(tabRefs.current[index]);
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const next = { ArrowRight: (activeIndex + 1) % count, ArrowLeft: (activeIndex - 1 + count) % count, Home: 0, End: count - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(next, true);
  }

  function leanToward(index: number | null) {
    if (reduced || gesture.current?.dragging) return;
    animate(lean, index === null ? 0 : clamp(index - activeIndex, -1, 1) * LEAN, quick);
  }

  const rowX = (clientX: number) => clientX - (rowRef.current?.getBoundingClientRect().left ?? 0);

  function onPointerDown(event: ReactPointerEvent<HTMLElement>, index: number) {
    if (event.button !== 0 || !event.isPrimary) return;
    suppressClick.current = false;
    // A press on another tab answers at once: the lens leans toward it before the tap lands.
    if (index !== found) { leanToward(index); return; }
    if (reduced) return;
    const p = positionAt(layoutNow(), rowX(event.clientX));
    gesture.current = { pointer: event.pointerId, x: event.clientX, grab: p - (left.get() + right.get()) / 2, last: p, dragging: false, direction: 0, history: [{ t: event.timeStamp, p }] };
    animate(pressed, 1, quick);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.pointer !== event.pointerId) return;
    if (!g.dragging) {
      if (Math.abs(event.clientX - g.x) < 5) return;
      g.dragging = true;
      setHeld(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    const raw = positionAt(layoutNow(), rowX(event.clientX)) - g.grab;
    const p = raw < 0 ? rubber(raw) : raw > count - 1 ? count - 1 + rubber(raw - count + 1) : raw;
    if (Math.abs(p - g.last) > .002) g.direction = Math.sign(p - g.last);
    g.last = p;
    g.history.push({ t: event.timeStamp, p });
    if (g.history.length > 8) g.history.shift();
    animate(left, p, g.direction < 0 ? heldLead : heldTrail);
    animate(right, p, g.direction > 0 ? heldLead : heldTrail);
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.pointer !== event.pointerId) return;
    gesture.current = null;
    animate(pressed, 0, physical(spring.smooth.visualDuration, 0));
    if (!g.dragging) return;
    setHeld(false);
    suppressClick.current = true;
    // Project the throw with its release speed and land on the nearest tab to that point. A clear flick always moves on at least one tab.
    const recent = g.history.filter(sample => event.timeStamp - sample.t < 90);
    const first = recent[0], last = recent[recent.length - 1];
    const velocity = first && last && last.t > first.t && event.timeStamp - last.t < 60 ? (last.p - first.p) / (last.t - first.t) * 1000 : 0;
    let target = clamp(Math.round(g.last + velocity / 1000 * .993 / (1 - .993)), 0, count - 1);
    if (target === activeIndex && Math.abs(velocity) > 4) target = clamp(activeIndex + Math.sign(velocity), 0, count - 1);
    animate(left, target, { ...glide, velocity: left.getVelocity() });
    animate(right, target, { ...glide, velocity: right.getVelocity() });
    // Letting go where it was isn't a tap.
    if (target !== activeIndex) select(target);
  }

  const style = { "--liquid-pad": `${PAD}px`, "--liquid-gap": `${GAP}px`, "--liquid-height": `${HEIGHT}px`, "--liquid-slot": `${slot}px`, "--liquid-inset": `${(slot - ICON) / 2}px` } as CSSProperties;
  const row = (inverted: boolean) => tabs.map((tab, i) => <Tab key={tab.value} tab={tab} slot={slot} open={openValues[i]} show={showValues[i]} room={roomFor(i)} inverted={inverted} reduced={reduced}
    selected={i === found} focusable={i === activeIndex} setRef={node => { if (!inverted) tabRefs.current[i] = node; }}
    onClick={() => { if (suppressClick.current) { suppressClick.current = false; return; } select(i); }}
    onPointerDown={event => onPointerDown(event, i)} onHover={() => leanToward(i)} />);

  return <motion.div ref={rowRef} role="tablist" aria-label={label} aria-orientation="horizontal" className={styles.bar} style={{ ...style, width: total }}
    data-held={held || undefined} onKeyDown={onKeyDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onPointerLeave={() => leanToward(null)}>
    <div className={styles.row}>{row(false)}</div>
    {found >= 0 && <motion.div className={styles.lens} style={{ clipPath }} aria-hidden="true"><div className={styles.row}>{row(true)}</div></motion.div>}
    <div className={styles.measure} aria-hidden="true">{tabs.map((tab, i) => <span key={tab.value} ref={node => { measureRefs.current[i] = node; }} className={styles.label}>{tab.label}{tab.more?.mark}</span>)}</div>
  </motion.div>;
}

interface TabProps {
  tab: LiquidTab; slot: number; open: MotionValue<number>; show: MotionValue<number>; room: number; inverted: boolean; reduced: boolean; selected: boolean; focusable: boolean;
  setRef: (node: HTMLButtonElement | null) => void; onClick: () => void; onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void; onHover: () => void;
}

/** A tab, drawn twice: once on the track, and once inside the lens, which is clipped to the selection. */
function Tab({ tab, slot, open, show, room, inverted, reduced, selected, focusable, setRef, onClick, onPointerDown, onHover }: TabProps) {
  const width = useTransform(() => slot + room * clamp(open.get(), 0, 1));
  const labelOpacity = useTransform(() => clamp((open.get() - LABEL_FROM) / LABEL_SPAN, 0, 1) * show.get());
  const labelX = useTransform(open, amount => reduced ? 0 : (1 - clamp(amount, 0, 1)) * -4);
  const content = <>
    <span className={styles.clip}>
      <span className={styles.icon}>{tab.icon}</span>
      {inverted && room > 0 && <motion.span className={styles.label} data-badged={!!tab.badge || undefined} style={{ opacity: labelOpacity, x: labelX }}>{tab.label}{tab.more?.mark}</motion.span>}
    </span>
    {/* Drawn once, above the lens, so neither the pill nor the lens edge can cut it. */}
    {!inverted && <span className={styles.badgeAnchor} aria-hidden="true"><AnimatePresence initial={false}>
      {!!tab.badge && <motion.span key="badge" className={styles.badge} data-inverted={selected || undefined} initial={{ opacity: 0, scale: reduced ? 1 : .7 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: reduced ? 1 : .7 }} transition={reduced ? { duration: 0 } : spring.snappy}>{tab.badge > 99 ? "99+" : tab.badge}</motion.span>}
    </AnimatePresence></span>}
  </>;
  if (inverted) return <motion.span className={styles.tab} style={{ width }}>{content}</motion.span>;
  return <motion.button ref={setRef} type="button" role="tab" aria-selected={selected} aria-haspopup={tab.more && selected ? "menu" : undefined} aria-label={tab.more?.spoken ?? (tab.badge ? `${tab.label}, ${tab.badgeLabel ?? tab.badge}` : tab.label)} tabIndex={focusable ? 0 : -1}
    className={styles.tab} data-selected={selected || undefined} style={{ width }} onClick={onClick} onPointerDown={onPointerDown} onPointerEnter={event => { if (event.pointerType === "mouse") onHover(); }}>
    {content}
  </motion.button>;
}
