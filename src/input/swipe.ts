/** Swipe decisions, kept free of the DOM so they can be tested. */

/** Travel before a touch counts as a swipe and not a tap or a scroll. */
export const SWIPE_SLOP = 12;
/** Fraction of the row's width that commits on release. */
export const COMMIT_FRACTION = 0.35;
export const COMMIT_MIN = 88;
export const COMMIT_MAX = 180;
/** A quick flick commits earlier, but never from a twitch. */
export const FLICK_VELOCITY = 0.6; // px per ms
export const FLICK_MIN = 48;

export type Axis = "pending" | "horizontal" | "vertical";

/** Horizontal only when clearly sideways, so scrolling always wins a tie. */
export function lockAxis(dx: number, dy: number): Axis {
  if (Math.abs(dy) >= SWIPE_SLOP && Math.abs(dy) >= Math.abs(dx)) return "vertical";
  if (Math.abs(dx) >= SWIPE_SLOP && Math.abs(dx) > Math.abs(dy) * 1.4) return "horizontal";
  return "pending";
}

export function commitDistance(width: number): number {
  return Math.min(COMMIT_MAX, Math.max(COMMIT_MIN, Math.round(width * COMMIT_FRACTION)));
}

/** Direction a release commits to, or null to spring back. `velocity` is
 *  signed, in px per ms at the moment of release. */
export function swipeOutcome(dx: number, width: number, velocity: number): "left" | "right" | null {
  const dir = dx > 0 ? "right" : "left";
  if (Math.abs(dx) >= commitDistance(width)) {
    // Flicking back the other way is a change of mind.
    return Math.sign(velocity) === -Math.sign(dx) && Math.abs(velocity) > FLICK_VELOCITY ? null : dir;
  }
  const flick = Math.abs(velocity) >= FLICK_VELOCITY && Math.sign(velocity) === Math.sign(dx);
  return flick && Math.abs(dx) >= FLICK_MIN ? dir : null;
}

/** Holding still this long selects instead of tapping. */
export const LONG_PRESS_MS = 420;
