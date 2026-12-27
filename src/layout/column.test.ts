import { describe, expect, it } from "vitest";
import { sideFit } from "../ui/side";
import { layoutFor, paneEdges, paneRects } from "./layout";
import { columnOf, cornerOf, decide, type WindowFacts } from "./screen";

// As a folding iPhone reports it: closed, on its side, open.
const closed = { view: { width: 466, height: 678 }, taken: [{ x: 399.7, y: 29.3, width: 37, height: 37 }, { x: 382, y: 0, width: 84, height: 174 }] };
const open = { view: { width: 951, height: 669 }, taken: [{ x: 867, y: 0, width: 84, height: 104 }] };

describe("buttons down one edge", () => {
  it("go under the clock, above the camera, or use the whole edge", () => {
    expect(columnOf({ ...closed, bars: "right" })).toEqual({ edge: "right", x: 382, y: 174, width: 84, height: 504 });
    const camera = [{ x: 610, y: 390, width: 37, height: 37 }];
    expect(columnOf({ view: { width: 678, height: 466 }, taken: camera, bars: "right" })).toEqual({ edge: "right", x: 594, y: 0, width: 84, height: 390 });
    expect(columnOf({ view: { width: 466, height: 669 }, taken: [], bars: "left" })).toEqual({ edge: "left", x: 0, y: 0, width: 84, height: 669 });
  });
  it("only when the system asks for it", () => {
    expect(columnOf(closed)).toBeNull();
    expect(columnOf({ ...closed, bars: null })).toBeNull();
    expect(decide({ ...facts(closed), bars: undefined, taken: undefined }).fold).not.toHaveProperty("column");
  });
  it("leave one pane the full height beside them", () => {
    const side = columnOf({ ...closed, bars: "right" })!;
    const layout = layoutFor(466, 678, "flat", { screen: "outer", side: true });
    const r = paneRects(layout, 466, 678, { thread: true, composer: "none" }, { side });
    expect(r.list).toEqual({ x: 0, y: 0, width: 382, height: 678 });
    expect(r.reader).toEqual(r.list);
    expect(r.nav).toEqual(side);
  });
  it("keep the panes meeting at the fold", () => {
    for (const bars of ["left", "right"] as const) {
      const side = columnOf({ view: open.view, taken: bars === "right" ? open.taken : [], bars })!;
      const layout = layoutFor(951, 669, "flat", { screen: "inner", crease: 475, side: true });
      expect(layout.panes).toBe(2);
      const r = paneRects(layout, 951, 669, { thread: true, composer: "none" }, { side, crease: 475 });
      expect(r.list!.x + r.list!.width).toBe(475);
      expect(r.reader!.x).toBe(475);
      expect(r.reader!.x + r.reader!.width).toBe(bars === "right" ? 867 : 951);
      expect(r.dividers[0].x).toBe(475);
    }
  });
});

describe("the clock in a corner", () => {
  it("is a corner, not a status bar", () => {
    expect(cornerOf(closed)).toEqual({ x: 382, y: 0, width: 84, height: 174 });
    expect(cornerOf({ view: { width: 402, height: 874 }, taken: [{ x: 0, y: 0, width: 402, height: 62 }] })).toBeNull();
    expect(cornerOf({ view: { width: 402, height: 874 }, taken: [{ x: 140, y: 14, width: 122, height: 37 }] })).toBeNull();
  });
  it("costs only the pane it is in its place", () => {
    const corner = cornerOf(open)!;
    expect(paneEdges({ x: 0, y: 0, width: 475, height: 669 }, 951, 0, corner)).toEqual({ top: 0, right: 0, beside: 0, under: 0 });
    expect(paneEdges({ x: 475, y: 0, width: 476, height: 669 }, 951, 0, corner)).toEqual({ top: 0, right: 0, beside: 84, under: 44 });
    expect(paneEdges({ x: 700, y: 0, width: 251, height: 669 }, 951, 0, corner).top).toBeNull();
    expect(paneEdges({ x: 0, y: 0, width: 382, height: 678 }, 466, 84, undefined)).toEqual({ top: null, right: 0, beside: 0, under: 0 });
    expect(paneEdges({ x: 84, y: 0, width: 391, height: 669 }, 951, 0, undefined, true).top).toBe(0);
  });
});

describe("as many buttons as there is height for", () => {
  it("drops actions from the end, then what is at the top", () => {
    expect(sideFit(476, [1, 2], 5, true, true)).toEqual({ top: true, actions: 4 });
    expect(sideFit(476, [1, 2], 2, true, true)).toEqual({ top: true, actions: 2 });
    expect(sideFit(230, [1, 2], 5, true, true)).toEqual({ top: false, actions: 1 });
    expect(sideFit(200, [], 4, true, true)).toEqual({ top: false, actions: 1 });
  });
});

function facts(part: Pick<WindowFacts, "view" | "taken">): WindowFacts {
  return { seq: 0, ready: true, folds: [], hinge: true, closed: true, builtIn: true, window: part.view, screen: part.view, ...part };
}
