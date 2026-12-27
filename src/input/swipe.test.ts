import { describe, expect, it } from "vitest";
import { commitDistance, lockAxis, swipeOutcome } from "./swipe";

describe("axis lock", () => {
  it("waits for real movement", () => expect(lockAxis(8, 3)).toBe("pending"));
  it("prefers scrolling on a diagonal", () => {
    expect(lockAxis(14, 14)).toBe("vertical");
    expect(lockAxis(14, 11)).toBe("pending");
  });
  it("takes a clear sideways drag", () => expect(lockAxis(-20, 5)).toBe("horizontal"));
});

describe("swipe outcome", () => {
  it("commits past a third of the row, within limits", () => {
    expect(commitDistance(360)).toBe(126);
    expect(commitDistance(200)).toBe(88);
    expect(commitDistance(1000)).toBe(180);
    expect(swipeOutcome(126, 360, 0)).toBe("right");
    expect(swipeOutcome(-126, 360, 0)).toBe("left");
    expect(swipeOutcome(125, 360, 0)).toBeNull();
  });
  it("commits a short flick but not a twitch", () => {
    expect(swipeOutcome(-60, 360, -0.9)).toBe("left");
    expect(swipeOutcome(-30, 360, -2)).toBeNull();
  });
  it("cancels when flicked back", () => {
    expect(swipeOutcome(150, 360, -0.9)).toBeNull();
    expect(swipeOutcome(60, 360, -0.9)).toBeNull();
  });
});
