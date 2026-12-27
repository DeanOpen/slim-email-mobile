import { describe, expect, it } from "vitest";
import { firstSpan, minuteOf, moved, stretched } from "./drag";

describe("dragging on the calendar", () => {
  it("starts with an hour at the half hour under the finger", () => {
    expect(firstSpan(10 * 60 + 50)).toEqual({ from: 630, to: 690 });
    expect(firstSpan(24 * 60)).toEqual({ from: 23 * 60, to: 24 * 60 });
    expect(firstSpan(-20)).toEqual({ from: 0, to: 60 });
  });
  it("stretches both ways in quarters of an hour", () => {
    expect(stretched(600, 697)).toEqual({ from: 600, to: 690 });
    expect(stretched(600, 520)).toEqual({ from: 525, to: 600 });
    expect(stretched(600, 601)).toEqual({ from: 600, to: 615 });
    expect(stretched(0, -40)).toEqual({ from: 0, to: 15 });
    expect(stretched(600, 5000)).toEqual({ from: 600, to: 1440 });
  });
  it("keeps the length of an event that is moved, inside its day", () => {
    expect(moved(45, 20, 640)).toEqual({ from: 615, to: 660 });
    expect(moved(60, 10, 1439)).toEqual({ from: 1380, to: 1440 });
    expect(moved(60, 30, 5)).toEqual({ from: 0, to: 60 });
  });
  it("counts on the clock of the day", () => {
    const day = new Date(2026, 11, 27).getTime();
    expect(new Date(minuteOf(day, 1440)).getDate()).toBe(28);
    expect(new Date(minuteOf(day, 615)).getMinutes()).toBe(15);
  });
});
