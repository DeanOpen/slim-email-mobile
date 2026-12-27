import { describe, expect, it } from "vitest";
import { scrollFor } from "./reveal";

describe("keeping the line being written in view", () => {
  it("leaves a visible line alone", () => expect(scrollFor({ top: 60, bottom: 88 }, 40, 200)).toBe(0));
  it("brings the start of the text to the top when the keyboard hid it", () => expect(scrollFor({ top: 240, bottom: 268 }, 224, 148)).toBe(224));
  it("follows the caret once the text is longer than the space", () => expect(scrollFor({ top: 400, bottom: 428 }, 0, 148)).toBe(292));
  it("goes back up to a line above", () => expect(scrollFor({ top: -300, bottom: -272 }, -900, 148)).toBe(-312));
});
