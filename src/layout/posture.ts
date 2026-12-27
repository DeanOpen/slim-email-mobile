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
  if (next.bottom !== undefined) document.documentElement.style.setProperty("--system-bottom", `${next.bottom}px`);
  for (const notify of listeners) notify();
}

/** Runs whenever the fold, or what the system covers, has changed. */
export function onFold(notify: () => void): () => void {
  listeners.add(notify);
  return () => void listeners.delete(notify);
}

export function useFold(): Fold {
  return useSyncExternalStore(onFold, () => fold);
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

/** `?bars=right`: a folding iPhone, with the clock in the corner and its buttons down one edge. `?bars=left`: the left one of two apps. */
const barsAt = import.meta.env.DEV && typeof window !== "undefined" ? (new URLSearchParams(window.location.search).get("bars") as "left" | "right" | null) : null;
function withBars(facts: WindowFacts): WindowFacts {
  if (!barsAt) return facts;
  const outer = facts.folds.length === 0;
  document.documentElement.style.setProperty(outer ? `--safe-${barsAt}` : "--safe-top", outer ? "84px" : "89px");
  const { width } = facts.view;
  const taken = barsAt === "left" ? [] : [{ x: width - 84, y: 0, width: 84, height: outer ? 174 : 104 }];
  return { ...facts, bars: barsAt, taken };
}

function applySimulation() {
  setFold(decide(withBars(simulatedFacts(simulated, window.innerWidth, window.innerHeight))).fold);
}

/** Development only: pretend to be on one of a foldable's screens. */
export function simulateFold(kind: Simulation) {
  if (!import.meta.env.DEV) return;
  simulated = kind;
  window.removeEventListener("resize", applySimulation);
  if (kind !== "single" || barsAt) window.addEventListener("resize", applySimulation);
  applySimulation();
}

/** What the simulator would call the current state. */
export const simulationOf = ({ screen, posture }: Fold): Simulation => (posture === "flat" ? screen : posture);

if (import.meta.env.DEV && typeof window !== "undefined") {
  const asked = new URLSearchParams(window.location.search).get("fold") as Simulation;
  if (SIMULATIONS.includes(asked)) simulateFold(asked);
  else if (barsAt) simulateFold("single");
}
