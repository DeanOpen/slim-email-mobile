import { expect, it } from "vitest";
import { withoutSignoff } from "./signoff";

it("drops one trailing closing and the blank lines around it", () => {
  expect(withoutSignoff("Hi Ana,\n\nTuesday works.\n\nBest regards,\n")).toBe("Hi Ana,\n\nTuesday works.");
});
it("keeps thanks that is the whole message or part of a sentence", () => {
  expect(withoutSignoff("Thanks!")).toBe("Thanks!");
  expect(withoutSignoff("Done.\nThanks for the help")).toBe("Done.\nThanks for the help");
});
