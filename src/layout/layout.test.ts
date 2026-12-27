import { describe, expect, it } from "vitest";
import { layoutFor, paneRects, sizeClass, type Open, type Rect } from "./layout";

const idle: Open = { thread: false, composer: "none" };

describe("size class", () => {
  it("follows the window width at each boundary", () => {
    expect([360, 599].map(sizeClass)).toEqual(["compact", "compact"]);
    expect([600, 673, 839].map(sizeClass)).toEqual(["medium", "medium", "medium"]);
    expect([840, 1280].map(sizeClass)).toEqual(["expanded", "expanded"]);
  });

  it("uses a bottom bar only below 600", () => {
    expect(layoutFor(599, 900).nav).toBe("bottom");
    expect(layoutFor(600, 900).nav).toBe("rail");
  });

  it("marks a phone on its side as short", () => {
    expect(layoutFor(844, 390)).toMatchObject({ short: true, panes: 2 });
    expect(layoutFor(844, 900).short).toBe(false);
  });

  it("shows more panes only when they fit", () => {
    expect([600, 739, 740, 840, 1199, 1200].map((w) => layoutFor(w, 900).panes)).toEqual([1, 1, 2, 2, 2, 3]);
  });
});

describe("panes", () => {
  const overlaps = (a: Rect, b: Rect) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

  it("splits exactly around a vertical hinge", () => {
    const hinge = { x: 330, y: 0, width: 14, height: 841 };
    const layout = layoutFor(673, 841, "book");
    for (const open of [idle, { thread: true, composer: "reply" }, { thread: false, composer: "new" }] as Open[]) {
      const p = paneRects(layout, 673, 841, open, { hinge });
      const shown = [p.nav, p.list, p.reader, p.composer].filter((r): r is Rect => r != null);
      expect(shown.length).toBe(3);
      for (const r of shown) expect(overlaps(r, hinge)).toBe(false);
    }
  });

  it("keeps content above a horizontal hinge and controls below it", () => {
    const hinge = { x: 0, y: 410, width: 673, height: 20 };
    const p = paneRects(layoutFor(673, 841, "tabletop"), 673, 841, { thread: true, composer: "none" }, { hinge });
    expect(p.reader).toMatchObject({ y: 0, height: 410 });
    expect(p.deck!.y).toBe(430);
    expect(p.deck!.y + p.deck!.height).toBe(p.nav.y);
  });

  it("keeps the email in view while answering it", () => {
    const at = (w: number, open: Open) => {
      const p = paneRects(layoutFor(w, 900), w, 900, open);
      return { list: !!p.list, reader: !!p.reader, composer: !!p.composer };
    };
    expect(at(840, { thread: true, composer: "reply" })).toEqual({ list: false, reader: true, composer: true });
    expect(at(840, { thread: true, composer: "new" })).toEqual({ list: true, reader: false, composer: true });
    expect(at(1280, { thread: true, composer: "reply" })).toEqual({ list: true, reader: true, composer: true });
  });

  it("never lets panes overlap side by side", () => {
    for (const w of [740, 840, 1024, 1200, 1280, 1600]) {
      const p = paneRects(layoutFor(w, 900), w, 900, { thread: true, composer: "reply" });
      const shown = [p.nav, p.list, p.reader, p.composer].filter((r): r is Rect => r != null);
      for (const a of shown) for (const b of shown) if (a !== b) expect(overlaps(a, b)).toBe(false);
      expect(Math.max(...shown.map((r) => r.x + r.width))).toBe(w);
    }
  });
});
