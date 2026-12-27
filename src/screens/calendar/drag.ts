/** Minutes from midnight. */
export interface Span { from: number; to: number }

const DAY = 24 * 60, STEP = 15;
const snap = (m: number) => Math.round(m / STEP) * STEP;
const within = (m: number) => Math.min(DAY, Math.max(0, m));

/** Where a new event starts out: the half hour under the finger, an hour long. */
export function firstSpan(at: number): Span {
  const from = Math.min(DAY - 60, Math.floor(within(at) / 30) * 30);
  return { from, to: from + 60 };
}

/** Dragged down it ends at the finger, dragged up it starts there. Never shorter than a quarter of an hour. */
export function stretched(start: number, at: number): Span {
  const to = within(snap(at));
  if (to < start) return { from: to, to: start };
  const from = Math.min(start, DAY - STEP);
  return { from, to: Math.max(to, from + STEP) };
}

/** An event picked up `grip` minutes below its start. */
export function moved(length: number, grip: number, at: number): Span {
  const from = Math.max(0, Math.min(DAY - Math.min(length, DAY), snap(at - grip)));
  return { from, to: from + length };
}

/** On the clock of that day, also on the days that are an hour short or long. */
export const minuteOf = (day: number, minutes: number) => new Date(day).setHours(0, minutes, 0, 0);
