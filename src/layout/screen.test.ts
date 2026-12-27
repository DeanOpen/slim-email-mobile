import { describe, expect, it } from "vitest";
import { layoutFor, paneRects, type Open } from "./layout";
import { simulatedFacts, type Simulation } from "./posture";
import { decide, followFold, NO_FOLD, type Fold, type FoldFact, type WindowFacts } from "./screen";

const px = (width: number, height: number) => ({ width, height });
const crease: FoldFact = { vertical: true, half: false, separating: false, covers: false, x: 336.5, y: 0, width: 0, height: 841 };
/** A book-style foldable, seen from Android: view in CSS pixels, window and screen in the display's own. */
const inner: WindowFacts = {
  seq: 1, ready: true, folds: [crease], hinge: true, closed: null, builtIn: true, view: px(673, 841), window: px(1768, 2208), screen: px(1768, 2208),
};
const outer: WindowFacts = { ...inner, folds: [], view: px(344, 882), window: px(904, 2316), screen: px(904, 2316) };
const INNER = inner.screen;
const screenOf = (facts: WindowFacts, seen: typeof INNER | null = null) => decide(facts, seen).fold.screen;

const place = (facts: WindowFacts, open: Open, fold: Fold = decide(facts).fold) => {
  const { width, height } = facts.view;
  const layout = layoutFor(width, height, fold.posture, fold);
  return { layout, ...paneRects(layout, width, height, open, fold) };
};
const reading: Open = { thread: true, composer: "none" };
const writing: Open = { thread: false, composer: "new" };
const replying: Open = { thread: true, composer: "reply" };

describe("which screen", () => {
  it("is the inner one when a fold is in the window", () => {
    expect(decide(inner)).toEqual({ fold: { screen: "inner", posture: "flat", hinge: null, crease: 337 }, inner: INNER });
  });

  it("is the outer one when a device with a hinge fills a screen without a fold", () => {
    expect(screenOf(outer)).toBe("outer");
    expect(screenOf(outer, INNER)).toBe("outer");
  });

  it("isn't guessed before the system has answered", () => {
    expect(screenOf({ ...outer, ready: false })).toBe("single");
  });

  it("is the only one without a hinge, however wide", () => {
    for (const view of [px(360, 800), px(673, 841), px(1280, 800)]) expect(screenOf({ ...outer, hinge: false, view })).toBe("single");
  });

  it("isn't known in split screen until the fold has been seen once", () => {
    const beside = { ...inner, folds: [], view: px(330, 841), window: px(870, 2208) };
    expect(screenOf(beside)).toBe("single");
    expect(screenOf(beside, INNER)).toBe("inner");
    expect(place(beside, reading, decide(beside, INNER).fold).layout).toMatchObject({ panes: 1, nav: "bottom" });
  });

  it("is neither on a monitor or in desktop mode", () => {
    const monitor = { ...outer, builtIn: false, view: px(1920, 1080), window: px(1920, 1080), screen: px(1920, 1080) };
    expect(screenOf(monitor)).toBe("single");
    expect(screenOf(monitor, INNER)).toBe("single");
    expect(place(monitor, reading).layout.panes).toBe(3);
  });

  it("stays the same when density, resolution or rotation change", () => {
    const denser = { ...inner, view: px(589, 736), folds: [{ ...crease, x: 294.5, height: 736 }] };
    expect(screenOf(denser)).toBe("inner");
    const unseen = { ...inner, folds: [] };
    expect(screenOf({ ...unseen, screen: px(1326, 1656), window: px(1326, 1656) }, INNER)).toBe("inner");
    expect(screenOf({ ...unseen, screen: px(2208, 1768), window: px(2208, 1768) }, INNER)).toBe("inner");
  });

  it("follows the hinge where it says open or closed", () => {
    expect(screenOf({ ...outer, closed: true })).toBe("outer");
    expect(screenOf({ ...outer, closed: false })).toBe("inner");
  });
});

describe("how it is folded", () => {
  it("knows both ways of half open", () => {
    const book = decide({ ...inner, folds: [{ ...crease, half: true, separating: true }] }).fold;
    expect(book).toMatchObject({ screen: "inner", posture: "book", crease: null, hinge: { x: 336.5, width: 0 } });
    const across: FoldFact = { vertical: false, half: true, separating: true, covers: false, x: 0, y: 420, width: 673, height: 0 };
    expect(decide({ ...inner, folds: [across] }).fold).toMatchObject({ screen: "inner", posture: "tabletop", hinge: { y: 420 } });
  });

  it("keeps two panels apart even when they lie flat", () => {
    expect(decide({ ...inner, folds: [{ ...crease, width: 28, separating: true, covers: true }] }).fold).toMatchObject({ posture: "book", hinge: { width: 28 } });
  });

  it("ignores a fold too close to the edge of the window to split at", () => {
    const fold = decide({ ...inner, view: px(500, 841), folds: [{ ...crease, x: 420, half: true, separating: true }] }).fold;
    expect(fold).toEqual({ ...NO_FOLD, screen: "inner" });
  });

  it("takes the bent fold of a device that has two, else the one nearest the middle", () => {
    const wide = { ...inner, view: px(1000, 720) };
    const [a, b] = [{ ...crease, x: 330 }, { ...crease, x: 680 }];
    expect(decide({ ...wide, folds: [a, { ...b, half: true }] }).fold).toMatchObject({ posture: "book", hinge: { x: 680 } });
    expect(decide({ ...wide, folds: [b, a] }).fold.crease).toBe(330);
  });
});

describe("folding and unfolding", () => {
  it("shows the open email on its own outside, and beside the list inside", () => {
    for (const facts of [outer, inner, outer]) {
      const p = place(facts, reading);
      if (facts === outer) {
        expect(p.layout).toMatchObject({ panes: 1, nav: "bottom", screen: "outer" });
        expect(p.reader).toMatchObject({ x: 0, y: 0, width: 344, height: 882 });
      } else {
        expect(p.layout).toMatchObject({ panes: 2, nav: "bottom", screen: "inner" });
        expect(p.reader!.x).toBe(337);
        expect(p.list!.x + p.list!.width).toBe(337);
      }
    }
  });

  it("keeps the composer on screen on both", () => {
    for (const open of [writing, replying]) {
      expect(place(outer, open).composer).toMatchObject({ x: 0, width: 344 });
      expect(place(inner, open).composer).toMatchObject({ x: 337, width: 336 });
      expect(place(outer, open).composer).toMatchObject({ x: 0, width: 344 });
    }
    expect(place(inner, replying).reader).toMatchObject({ x: 0, width: 337 });
  });

  it("survives a window that shrinks before the fold is reported, and the other way round", () => {
    const stale = decide({ ...inner, folds: [{ ...crease, half: true, separating: true }] }).fold;
    expect(place(outer, reading, stale)).toMatchObject({ layout: { panes: 1, nav: "bottom", posture: "flat" }, reader: { width: 344 } });
    expect(place(inner, reading, decide(outer).fold).reader).toMatchObject({ x: 0, width: 673 });
  });

  it("works the same in the simulator", () => {
    const at = (kind: Simulation, w: number, h: number) => decide(simulatedFacts(kind, w, h)).fold;
    expect(at("single", 673, 841)).toEqual(NO_FOLD);
    expect(at("outer", 344, 882).screen).toBe("outer");
    expect(at("inner", 673, 841)).toMatchObject({ screen: "inner", posture: "flat", crease: 337 });
    expect(at("book", 673, 841)).toMatchObject({ screen: "inner", posture: "book" });
    expect(at("tabletop", 412, 960)).toMatchObject({ screen: "inner", posture: "tabletop" });
  });
});

describe("hearing about it", () => {
  /** A device whose answers and events come when the test says so. */
  function device() {
    let hear: (facts: WindowFacts) => void = () => {};
    let answer: (facts: WindowFacts) => void = () => {};
    const steps: string[] = [];
    const folds: Fold[] = [];
    const done = followFold({
      listen: async (onFacts) => { steps.push("listen"); hear = onFacts; },
      read: () => { steps.push("read"); return new Promise((resolve) => { answer = resolve; }); },
    }, (fold) => folds.push(fold));
    return { steps, folds, done, hear: (f: WindowFacts) => hear(f), answer: (f: WindowFacts) => answer(f), last: () => folds[folds.length - 1]?.screen };
  }
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it("listens before it reads, so a fold during start isn't missed", async () => {
    const d = device();
    await settle();
    expect(d.steps).toEqual(["listen", "read"]);
    d.hear({ ...outer, seq: 2 });
    d.answer({ ...inner, seq: 1 });
    await d.done;
    expect(d.folds).toHaveLength(1);
    expect(d.last()).toBe("outer");
  });

  it("waits for a first event that comes late", async () => {
    const d = device();
    await settle();
    d.answer({ ...inner, folds: [], ready: false, seq: 1 });
    await d.done;
    expect(d.last()).toBe("single");
    d.hear({ ...inner, seq: 2 });
    expect(d.last()).toBe("inner");
  });

  it("remembers the inner screen for a window beside the fold", async () => {
    const d = device();
    await settle();
    d.answer({ ...inner, seq: 1 });
    await d.done;
    d.hear({ ...inner, folds: [], view: px(330, 841), window: px(870, 2208), seq: 2 });
    expect(d.last()).toBe("inner");
  });
});

it("the height of Android's own bottom bar reaches the layout, and nothing is made up elsewhere", () => {
  const size = { width: 412, height: 915 };
  const phone: WindowFacts = { seq: 1, ready: true, folds: [], hinge: false, closed: null, builtIn: true, view: size, window: size, screen: size };
  expect(decide({ ...phone, bottom: 24 }).fold.bottom).toBe(24);
  expect(decide({ ...phone, bottom: 0 }).fold.bottom).toBe(0);
  expect(decide(phone).fold).not.toHaveProperty("bottom");
});
