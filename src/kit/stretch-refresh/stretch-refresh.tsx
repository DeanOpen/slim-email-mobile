/* Contains Arc Pro source, https://uiarc.dev/license. Not covered by the open source licence of this project. */
import { useEffect, useEffectEvent, useRef, useState, type ReactNode, type Ref } from "react";
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion, useTransform, type MotionStyle } from "motion/react";
import { Check, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { motionTokens } from "@kit/lib/motion-tokens";
import styles from "./stretch-refresh.module.css";
import { haptic } from "../../native/haptic";

/**
 * Pull a list down past its top edge to refresh it. The sheet rubber-bands with growing resistance, a line in the gap stretches to full length
 * exactly where letting go will refresh, runs while the work happens, and gives way to a short result.
 * It wraps the screen's own scroller, so scroll position and long lists stay with the screen. Touch only: the screen's refresh button is the
 * same path for a mouse, keyboard or switch.
 */
export interface StretchRefreshProps {
  viewportRef: Ref<HTMLDivElement> & { current: HTMLDivElement | null };
  onRefresh: () => Promise<unknown>;
  /** A refresh is already running, so a pull must not start another. */
  busy?: boolean;
  /** Pull distance in pixels, after resistance, that arms a refresh. */
  threshold?: number;
  children: ReactNode;
}

type Phase = "idle" | "pulling" | "armed" | "refreshing" | "done";
const { spring, duration } = motionTokens;
const HOLD = 60;
const LIMIT = 280;
const INDICATOR = 40;
const GIVE = 0.7;
const SLOP = 6;
/** Early pixels follow the finger at about 0.7 to 1; each further pixel moves the sheet less. */
const resist = (raw: number) => (LIMIT * GIVE * raw) / (GIVE * raw + LIMIT);

export function StretchRefresh({ viewportRef, onRefresh, busy, threshold = 72, children }: StretchRefreshProps) {
  const { t } = useTranslation("mobile");
  const reduced = useReducedMotion() ?? false;
  const [phase, setPhase] = useState<Phase>("idle");
  const [ok, setOk] = useState(true);
  const live = useRef({ phase: "idle" as Phase, start: null as { x: number; y: number } | null, own: false, timer: 0 });
  const pull = useMotionValue(0);
  const turn = useMotionValue(0);
  const fill = useTransform(pull, (v) => Math.min(1, v / threshold));
  const runX = useTransform(turn, (v) => `${v * 150}%`);
  const anchorY = useTransform(pull, (v) => (v - INDICATOR) / 2);
  const anchorOpacity = useTransform(pull, [4, 28], [0, 1]);
  const peel = useTransform(pull, [0, 40], [0, 1]);

  const go = (next: Phase) => {
    if (live.current.phase === next) return;
    live.current.phase = next;
    setPhase(next);
  };
  const settle = (to: number) => animate(pull, to, reduced ? { duration: 0 } : { ...spring.smooth, velocity: pull.getVelocity() });

  async function refresh() {
    go("refreshing");
    settle(HOLD);
    turn.set(0);
    const run = reduced ? null : animate(turn, 1, { duration: 0.7, ease: [...motionTokens.ease.inOut], repeat: Infinity, repeatType: "mirror" });
    const [result] = await Promise.allSettled([onRefresh(), new Promise((r) => setTimeout(r, 600))]);
    run?.stop();
    setOk(result.status === "fulfilled");
    go("done");
    live.current.timer = window.setTimeout(() => {
      settle(0);
      go("idle");
    }, 900);
  }

  const onStart = useEffectEvent((e: TouchEvent) => {
    const s = live.current;
    const free = !busy && s.phase === "idle" && e.touches.length === 1 && (viewportRef.current?.scrollTop ?? 0) <= 0;
    s.own = false;
    s.start = free ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  });
  const onMove = useEffectEvent((e: TouchEvent) => {
    const s = live.current;
    if (!s.start) return;
    const dx = e.touches[0].clientX - s.start.x;
    const dy = e.touches[0].clientY - s.start.y;
    if (!s.own) {
      if (Math.hypot(dx, dy) < SLOP) return;
      // Sideways belongs to the row, upwards to the scroller.
      if (dy <= Math.abs(dx)) {
        s.start = null;
        return;
      }
      s.own = true;
      s.start.y += SLOP;
    }
    if (e.cancelable) e.preventDefault();
    const value = resist(Math.max(0, dy - SLOP));
    pull.set(value);
    const armed = value >= threshold;
    if (armed && s.phase !== "armed") haptic();
    go(armed ? "armed" : "pulling");
  });
  const onEnd = useEffectEvent((e: TouchEvent) => {
    const s = live.current;
    if (!s.start) return;
    s.start = null;
    if (!s.own) return;
    if (s.phase === "armed" && e.type === "touchend") void refresh();
    else {
      go("idle");
      settle(0);
    }
  });

  useEffect(() => {
    const node = viewportRef.current!;
    const state = live.current;
    const start = (e: TouchEvent) => onStart(e);
    const move = (e: TouchEvent) => onMove(e);
    const end = (e: TouchEvent) => onEnd(e);
    node.addEventListener("touchstart", start, { passive: true });
    node.addEventListener("touchmove", move, { passive: false });
    node.addEventListener("touchend", end);
    node.addEventListener("touchcancel", end);
    return () => {
      window.clearTimeout(state.timer);
      node.removeEventListener("touchstart", start);
      node.removeEventListener("touchmove", move);
      node.removeEventListener("touchend", end);
      node.removeEventListener("touchcancel", end);
    };
  }, [viewportRef]);

  const done = phase === "done";
  const running = phase === "refreshing";
  const label = t(done ? (ok ? "refreshed" : "refreshFailed") : running ? "refreshing" : phase === "armed" ? "releaseHint" : "pullHint");
  return (
    <div className={styles.stage} data-state={phase}>
      <motion.div aria-hidden="true" className={styles.tray} style={{ y: anchorY, opacity: anchorOpacity }}>
        <span className={styles.meter} data-done={done || undefined}>
          <motion.span className={styles.meterFill} style={{ scaleX: fill, opacity: running ? 0 : 1 }} />
          {running && <motion.span className={styles.meterRun} style={{ x: runX }} />}
        </span>
        <span className={styles.status}>
          <AnimatePresence initial={false}>
            {done && (
              <motion.span key="mark" className={styles.mark} data-ok={ok} initial={{ opacity: 0, scale: reduced ? 1 : 0.5 }} animate={{ opacity: 1, scale: 1 }} transition={reduced ? { duration: duration.fast } : spring.snappy}>
                {ok ? <Check size={16} /> : <TriangleAlert size={16} />}
              </motion.span>
            )}
          </AnimatePresence>
          {label}
        </span>
      </motion.div>
      <motion.div ref={viewportRef} className={styles.viewport} style={{ y: pull, "--peel": peel } as MotionStyle} aria-busy={running || undefined}>
        {children}
      </motion.div>
      <p className="sr-only" role="status">{running || done ? label : ""}</p>
    </div>
  );
}
