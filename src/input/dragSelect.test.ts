import { expect, it } from "vitest";
import { between, edgeSpeed } from "./dragSelect";

it("takes the rows from one end to the other, in either direction", () => {
  expect(between([5, 3, 9, 1], 3, 1)).toEqual([3, 9, 1]);
  expect(between([5, 3, 9, 1], 9, 5)).toEqual([5, 3, 9]);
  expect(between([5, 3], 5, 5)).toEqual([5]);
  expect(between([5, 3], 5, 8)).toEqual([]);
});

it("scrolls only near an end, faster the closer", () => {
  expect(edgeSpeed(400, 100, 800)).toBe(0);
  expect(edgeSpeed(790, 100, 800)).toBeGreaterThan(edgeSpeed(750, 100, 800));
  expect(edgeSpeed(110, 100, 800)).toBeLessThan(0);
  expect(edgeSpeed(2000, 100, 800)).toBe(14);
});
