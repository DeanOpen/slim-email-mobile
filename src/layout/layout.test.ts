import { describe, expect, it } from "vitest";
import {
  COMPOSER_MIN, layoutFor, LIST_MIN, paneRects, READER_MIN, sizeClass, widthAt, type Open, type Rect,
} from "./layout";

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

describe("a foldable", () => {
  const inner = { screen: "inner", crease: 337 } as const;

  it("has one pane and the bottom bar outside, whatever its size", () => {
    for (const [w, h] of [[280, 653], [344, 882], [380, 900], [360, 380], [412, 412], [882, 344]]) {
      const layout = layoutFor(w, h, "flat", { screen: "outer" });
      expect(layout).toMatchObject({ panes: 1, nav: "bottom" });
      const p = paneRects(layout, w, h, { thread: true, composer: "none" });
      expect(p.reader).toEqual({ x: 0, y: 0, width: w, height: h });
      expect(p.list!.height + p.nav.height).toBe(h);
    }
  });

  it("shows two panes inside from 600, unless someone chose otherwise", () => {
    const panes = (w: number, sideBySide?: boolean) => layoutFor(w, 841, "flat", { screen: "inner", crease: w / 2, sideBySide }).panes;
    expect([599, 600, 673, 840].map((w) => panes(w))).toEqual([1, 2, 2, 2]);
    expect([600, 673, 840].map((w) => panes(w, false))).toEqual([1, 1, 1]);
  });

  it("stays one pane when the fold runs across", () => {
    expect(layoutFor(412, 960, "flat", { screen: "inner" })).toMatchObject({ panes: 1, nav: "bottom" });
    expect(layoutFor(673, 841, "flat", { screen: "inner" }).panes).toBe(1);
  });

  it("puts the divider on the fold until it is dragged away", () => {
    const layout = layoutFor(673, 841, "flat", inner);
    const at = (sizes = {}) => paneRects(layout, 673, 841, { thread: true, composer: "none" }, { crease: 337, sizes });
    expect(at().dividers[0].x).toBe(337);
    expect(at({ list: 300 }).dividers[0].x).toBe(300);
    for (const list of [1, 5000]) {
      const [d] = at({ list }).dividers;
      expect(d.x).toBeGreaterThanOrEqual(d.min);
      expect(d.x).toBeLessThanOrEqual(d.max);
    }
  });

  it("gives the list its whole half when a side bar would leave it under 300", () => {
    const half = (w: number, posture: "flat" | "book" = "flat") => {
      const hinge = { x: w / 2, y: 0, width: 0, height: 841 };
      const layout = layoutFor(w, 841, posture, posture === "book" ? { screen: "inner", hinge } : { screen: "inner", crease: w / 2 });
      return { ...paneRects(layout, w, 841, { thread: true, composer: "none" }, posture === "book" ? { hinge } : { crease: w / 2 }), bar: layout.nav };
    };
    for (const posture of ["flat", "book"] as const) {
      expect([600, 672, 758, 760, 768].map((w) => half(w, posture).bar)).toEqual(["bottom", "bottom", "bottom", "rail", "rail"]);
      for (const w of [600, 672, 758, 760, 768, 900]) expect(half(w, posture).list!.width).toBeGreaterThanOrEqual(300);
      expect(half(672, posture).list!.width).toBe(336);
    }
    const flat = half(672);
    expect(flat.reader!.y + flat.reader!.height).toBe(841 - 64);
  });

  it("keeps the bottom bar off the hinge", () => {
    const hinge = { x: 330, y: 0, width: 14, height: 841 };
    const layout = layoutFor(673, 841, "book", { screen: "inner", hinge });
    const p = paneRects(layout, 673, 841, { thread: true, composer: "none" }, { hinge });
    expect(p.nav).toEqual({ x: 0, y: 777, width: 330, height: 64 });
    expect(p.reader).toEqual({ x: 344, y: 0, width: 329, height: 841 });
  });

  it("remembers widths for each screen", () => {
    expect(layoutFor(673, 841).spot).toBe("medium");
    expect(layoutFor(673, 841, "flat", inner).spot).toBe("inner-medium");
    expect(layoutFor(344, 882, "flat", { screen: "outer" }).spot).toBe("outer-compact");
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

describe("dividers", () => {
  const rects = (w: number, open: Open, sizes = {}, posture: "flat" | "book" | "tabletop" = "flat") => {
    const layout = layoutFor(w, 900, posture);
    return paneRects(layout, w, 900, open, { sizes });
  };
  const reply: Open = { thread: true, composer: "reply" };

  it("sit on the edge between two panes and give back the size they stand for", () => {
    const r = rects(1280, { thread: true, composer: "none" }, { list: 420 });
    expect(r.list!.width).toBe(420);
    expect(r.dividers).toHaveLength(1);
    expect(r.dividers[0].x).toBe(r.reader!.x);
    expect(widthAt(r.dividers[0], r.dividers[0].x)).toBe(420);
  });

  it("never squeeze a pane below its minimum, whatever was saved", () => {
    for (const w of [740, 840, 1000, 1200, 1280, 1600]) {
      for (const size of [1, 5000]) {
        const open = w >= 1200 ? reply : { thread: true, composer: "none" } as Open;
        const r = rects(w, open, { list: size, composer: size });
        expect(r.list!.width).toBeGreaterThanOrEqual(LIST_MIN);
        expect(r.reader!.width).toBeGreaterThanOrEqual(READER_MIN);
        if (r.composer) expect(r.composer.width).toBeGreaterThanOrEqual(COMPOSER_MIN);
        for (const d of r.dividers) {
          expect(d.min).toBeLessThanOrEqual(d.x);
          expect(d.max).toBeGreaterThanOrEqual(d.x);
        }
      }
    }
  });

  it("have two with three panes, and one of its own for a reply beside its email", () => {
    expect(rects(1280, reply).dividers.map((d) => d.id)).toEqual(["list", "composer"]);
    const two = rects(900, reply, { answer: 400 });
    expect(two.dividers.map((d) => d.id)).toEqual(["answer"]);
    expect(two.composer!.width).toBe(400);
  });

  it("leave the hinge alone", () => {
    const plain = rects(840, { thread: true, composer: "none" }, {}, "book");
    const sized = rects(840, { thread: true, composer: "none" }, { list: 500 }, "book");
    expect(sized).toEqual(plain);
    expect(sized.dividers).toEqual([]);
    expect(rects(840, { thread: true, composer: "none" }, {}, "tabletop").dividers).toEqual([]);
    expect(rects(390, { thread: false, composer: "none" }).dividers).toEqual([]);
  });

  it("share out a very wide window instead of leaving it empty", () => {
    const usual = rects(1280, reply);
    expect(usual.list!.width).toBe(400);
    for (const w of [1920, 2560]) {
      const r = rects(w, reply);
      expect(r.list!.width).toBeGreaterThan(400);
      expect(r.list!.width).toBeLessThanOrEqual(480);
      expect(r.composer!.width).toBeGreaterThan(480);
      expect(r.composer!.width).toBeLessThanOrEqual(720);
      expect(r.reader!.width).toBeGreaterThanOrEqual(768);
      expect(r.list!.width + r.reader!.width + r.composer!.width + r.nav.width).toBe(w);
    }
  });
});
