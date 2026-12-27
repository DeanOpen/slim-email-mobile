/* Contains Arc Pro source, https://uiarc.dev/license. Not covered by the open source licence of this project. */
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion } from "motion/react";
import { CircleAlert, Info } from "lucide-react";
import { Button } from "@kit/button/button";
import { motionTokens } from "@kit/lib/motion-tokens";
import styles from "./undo-toast.module.css";

export interface UndoToastItem {
  id: number;
  title?: string;
  message: string;
  kind: "info" | "error";
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  expiresAt: number;
  durationMs?: number;
}

/**
 * The toast half of the kit's undo list. Here the mail list belongs to the
 * server, so rows leave and return with its data, and this shows the message,
 * a ring that drains with the time left, and the way back.
 */
export function UndoToast({ toast, onDismiss }: { toast: UndoToastItem | undefined; onDismiss: (id: number) => void }) {
  const reduced = useReducedMotion() ?? false;
  return (
    <div role="status" aria-live="polite" className={styles.toastLayer}>
      <AnimatePresence mode="popLayout">
        {toast && (
          <motion.div
            key="toast"
            className={styles.toastShell}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: reduced ? 0 : 12, transition: { duration: motionTokens.duration.exit } }}
            transition={reduced ? { duration: motionTokens.duration.fast } : motionTokens.spring.morph}
          >
            <div className={styles.toast}>
              <span className={styles.lead} data-tone={toast.kind} aria-hidden="true">
                {toast.kind === "error" ? <CircleAlert size={20} strokeWidth={1.75} />
                  : toast.onAction ? <Countdown key={toast.id} expiresAt={toast.expiresAt} total={toast.durationMs ?? 5000} />
                    : <Info size={20} strokeWidth={1.75} />}
              </span>
              <span className={styles.message}>
                <AnimatePresence initial={false} mode="popLayout">
                  <motion.span
                    key={toast.id}
                    className={styles.messageFace}
                    initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: reduced ? 0 : -8 }}
                    transition={reduced ? { duration: 0 } : motionTokens.spring.snappy}
                  >
                    {toast.title && <span className="block">{toast.title}</span>}
                    {toast.message}
                  </motion.span>
                </AnimatePresence>
              </span>
              {toast.secondaryLabel && (
                <Button variant="ghost" size="sm" onClick={() => { onDismiss(toast.id); toast.onSecondary?.(); }}>{toast.secondaryLabel}</Button>
              )}
              {toast.actionLabel && (
                <Button variant="secondary" size="sm" onClick={() => { onDismiss(toast.id); toast.onAction?.(); }}>{toast.actionLabel}</Button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** A ring that drains with the undo window, with the whole seconds left inside it. */
function Countdown({ expiresAt, total }: { expiresAt: number; total: number }) {
  const left = () => Math.max(0, expiresAt - Date.now());
  const progress = useMotionValue(left() / total);
  const [seconds, setSeconds] = useState(() => Math.ceil(left() / 1000));
  const read = useRef(left);
  read.current = left;
  useEffect(() => {
    progress.set(read.current() / total);
    const run = animate(progress, 0, { duration: read.current() / 1000, ease: "linear" });
    const timer = setInterval(() => setSeconds(Math.ceil(read.current() / 1000)), 250);
    return () => {
      run.stop();
      clearInterval(timer);
    };
  }, [expiresAt, total, progress]);
  return (
    <span className={styles.countdown}>
      <svg viewBox="0 0 24 24" className={styles.ring}>
        <circle cx="12" cy="12" r="10" className={styles.ringTrack} />
        <motion.circle cx="12" cy="12" r="10" className={styles.ringFill} style={{ pathLength: progress }} />
      </svg>
      <span className={styles.seconds}>{seconds}</span>
    </span>
  );
}
