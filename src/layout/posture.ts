import { useSyncExternalStore } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { windowFold } from "../native/fold";
import { decide, followFold, NO_FOLD, type Fold, type WindowFacts } from "./screen";

/**
 * Which screen of a foldable the app is on and how it is folded. In the app that
 * comes from the native plugin, in development from the simulator below.
 */
let fold = NO_FOLD;
const listeners = new Set<() => void>();

function setFold(next: Fold) {
  if (JSON.stringify(next) === JSON.stringify(fold)) return;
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

if (typeof window !== "undefined" && isTauri()) {
  // Without the plugin the window size still gives a good layout.
  followFold(windowFold, setFold).catch(() => setFold(NO_FOLD));
}

export const SIMULATIONS = ["single", "outer", "inner", "book", "tabletop"] as const;
export type Simulation = (typeof SIMULATIONS)[number];
const SIM_HINGE = 20;
let simulated: Simulation = "single";

/** The facts a device would send for a window of this size, so the simulator goes through the same decision. */
export function simulatedFacts(kind: Simulation, width: number, height: number): WindowFacts {
  const size = { width, height };
  const facts: WindowFacts = { seq: 0, ready: true, folds: [], hinge: kind !== "single", closed: null, builtIn: true, view: size, window: size, screen: size };
  if (kind === "single" || kind === "outer") return facts;
  const half = kind !== "inner";
  const thick = half ? SIM_HINGE : 0;
  const state = { half, separating: half, covers: half };
  const band = kind === "tabletop"
    ? { vertical: false, x: 0, y: Math.round((height - thick) / 2), width, height: thick }
    : { vertical: true, x: Math.round((width - thick) / 2), y: 0, width: thick, height };
  return { ...facts, folds: [{ ...state, ...band }] };
}

function applySimulation() {
  setFold(decide(simulatedFacts(simulated, window.innerWidth, window.innerHeight)).fold);
}

/** Development only: pretend to be on one of a foldable's screens. */
export function simulateFold(kind: Simulation) {
  if (!import.meta.env.DEV) return;
  simulated = kind;
  window.removeEventListener("resize", applySimulation);
  if (kind !== "single") window.addEventListener("resize", applySimulation);
  applySimulation();
}

/** What the simulator would call the current state. */
export const simulationOf = ({ screen, posture }: Fold): Simulation => (posture === "flat" ? screen : posture);

if (import.meta.env.DEV && typeof window !== "undefined") {
  const asked = new URLSearchParams(window.location.search).get("fold") as Simulation;
  if (SIMULATIONS.includes(asked)) simulateFold(asked);
}
