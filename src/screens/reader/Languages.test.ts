import { describe, expect, it } from "vitest";
import { matches, recentLanguages } from "./Languages";

describe("choosing a language", () => {
  it("finds one by either name, by code and without accents", () => {
    expect(matches("de", "germ")).toBe(true);
    expect(matches("de", "deutsch")).toBe(true);
    expect(matches("es", "espanol")).toBe(true);
    expect(matches("de", "french")).toBe(false);
  });
  it("remembers only languages it knows, each once", () => {
    expect(recentLanguages('["fr","fr","xx","de"]', ["fr", "de"])).toEqual(["fr", "de"]);
    for (const raw of [null, "no", "{}"]) expect(recentLanguages(raw, ["fr"])).toEqual([]);
  });
});
