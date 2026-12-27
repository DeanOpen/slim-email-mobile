import { expect, it } from "vitest";
import { between } from "./dragSelect";

it("takes the rows from one end to the other, in either direction", () => {
  expect(between([5, 3, 9, 1], 3, 1)).toEqual([3, 9, 1]);
  expect(between([5, 3, 9, 1], 9, 5)).toEqual([5, 3, 9]);
  expect(between([5, 3], 5, 5)).toEqual([5]);
  expect(between([5, 3], 5, 8)).toEqual([]);
});
