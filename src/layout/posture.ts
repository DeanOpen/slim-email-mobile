import { useSyncExternalStore } from "react";
import type { Posture, Rect } from "./layout";

/**
 * How the device is folded. The only place that knows where that comes from:
 * today a simulator for development, later the native window plugin calling
 * `setFold` with what the system reports.
 */
export interface Fold {
  posture: Posture;
  /** Band the fold covers, in window pixels. Null when nothing separates. */
  hinge: Rect | null;
}

const FLAT: Fold = { posture: "flat", hinge: null };
let fold = FLAT;
const listeners = new Set<() => void>();

export function setFold(next: Fold) {
  fold = next;
  for (const notify of listeners) notify();
}

export function useFold(): Fold {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => fold,
  );
}

const SIM_HINGE = 20;
let simulated: Posture = "flat";

function applySimulation() {
  const { innerWidth: w, innerHeight: h } = window;
  if (simulated === "flat") return setFold(FLAT);
  setFold({
    posture: simulated,
    hinge:
      simulated === "book"
        ? { x: Math.round((w - SIM_HINGE) / 2), y: 0, width: SIM_HINGE, height: h }
        : { x: 0, y: Math.round((h - SIM_HINGE) / 2), width: w, height: SIM_HINGE },
  });
}

/** Development only: pretend the window is a half-open foldable. */
export function simulateFold(posture: Posture) {
  if (!import.meta.env.DEV) return;
  simulated = posture;
  window.removeEventListener("resize", applySimulation);
  if (posture !== "flat") window.addEventListener("resize", applySimulation);
  applySimulation();
}

if (import.meta.env.DEV && typeof window !== "undefined") {
  const asked = new URLSearchParams(window.location.search).get("fold");
  if (asked === "book" || asked === "tabletop") simulateFold(asked);
}
