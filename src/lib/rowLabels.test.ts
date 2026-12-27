import { describe, expect, it } from "vitest";
import { rowLabels, type RowLabel } from "./rowLabels";

const known = new Map<number, RowLabel>([[1, "Work"], [2, "Travel"], [3, "Bills"]].map(([id, name]) => [id as number, { id: id as number, name: name as string, color: "#6b7280" }]));

describe("labels on a row", () => {
  it("shows two at most, in the order the email has them", () => {
    expect(rowLabels([3, 1, 2], known).map((l) => l.name)).toEqual(["Bills", "Work"]);
  });

  it("passes over a label that was deleted", () => {
    expect(rowLabels([9, 2, 1], known).map((l) => l.name)).toEqual(["Travel", "Work"]);
  });

  it("shows none when they are switched off or there are none", () => {
    expect(rowLabels([1], null)).toEqual([]);
    expect(rowLabels([], known)).toEqual([]);
  });
});
