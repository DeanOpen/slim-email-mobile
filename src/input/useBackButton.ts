import { isTauri } from "@tauri-apps/api/core";
import { useEffect, useRef } from "react";

/**
 * The system back gesture closes the top layer (sheet, composer, email, a page
 * inside a tab) before it leaves the app. Any component may call this: they
 * share one history entry, which stands guard while anything is open, and back
 * goes to whichever opened last.
 *
 * In the apps the system asks `slimBack` instead: Back on Android (MainActivity.kt),
 * a swipe from the left edge on iPhone (BackSwipe.swift). A web view skips history
 * entries that no tap made, and would leave with things open.
 */
type Layer = { current: { depth: number; closeTop: () => void } };
const layers: Layer[] = [];
let up = false;
let leaving = false;
let listening = false;
const asked = typeof window !== "undefined" && isTauri();

/** Closes what is on top. False when nothing is open. */
export function closeTopLayer(): boolean {
  const top = layers[layers.length - 1];
  top?.current.closeTop();
  return !!top;
}
/** What a back arrow on the screen does: the same as the system's back. The apps keep no history to go back in. */
export function goBack() {
  if (asked) closeTopLayer();
  else history.back();
}
if (asked || import.meta.env.DEV) (globalThis as unknown as { slimBack: () => boolean }).slimBack = closeTopLayer;

function raise() {
  history.pushState({ guard: true }, "");
  up = true;
}

function settle() {
  if (asked || leaving) return;
  if (layers.length > 0 && !up) raise();
  else if (layers.length === 0 && up) {
    leaving = true;
    history.back();
  }
}

function onPop() {
  up = false;
  if (leaving) {
    leaving = false;
    settle();
    return;
  }
  const top = layers[layers.length - 1];
  if (!top) return;
  const open = layers.reduce((n, layer) => n + layer.current.depth, 0);
  top.current.closeTop();
  if (open > 1) raise();
}

export function useBackButton(depth: number, closeTop: () => void) {
  const now = useRef({ depth, closeTop });
  now.current = { depth, closeTop };
  const open = depth > 0;
  useEffect(() => {
    if (!open) return;
    if (!listening) window.addEventListener("popstate", onPop);
    listening = true;
    layers.push(now);
    // Later, so one layer closing as another opens leaves the entry alone.
    queueMicrotask(settle);
    return () => {
      layers.splice(layers.indexOf(now), 1);
      queueMicrotask(settle);
    };
  }, [open]);
}
