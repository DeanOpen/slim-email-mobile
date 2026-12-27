import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import i18n, { SUPPORTED_LANGUAGES, setLanguage } from "@core/i18n";
import "../src/i18n/mobile";

type Tree = { [key: string]: Tree | string };
const read = (lng: string) => JSON.parse(readFileSync(`src/i18n/locales/${lng}/mobile.json`, "utf8")) as Tree;
const flat = (tree: Tree, path = ""): [string, string][] =>
  Object.entries(tree).flatMap(([key, value]) => (typeof value === "string" ? [[path + key, value] as [string, string]] : flat(value, `${path}${key}.`)));
const placeholders = (text: string) => (text.match(/\{+\w+\}+/g) ?? []).sort();

const en = new Map(flat(read("en")));
const PLURAL = /_(one|other)$/;

/** The keys a language needs: languages without a singular have only `_other`. */
function needed(lng: string) {
  const forms = new Set(new Intl.PluralRules(lng).resolvedOptions().pluralCategories);
  return [...en.keys()].filter((key) => !PLURAL.test(key) || forms.has(key.match(PLURAL)![1] as Intl.LDMLPluralRule));
}

describe("the app's own words", () => {
  it("come in every language of the shared catalogs", () => {
    expect(readdirSync("src/i18n/locales").sort()).toEqual(SUPPORTED_LANGUAGES);
  });

  for (const lng of SUPPORTED_LANGUAGES) {
    it(`has every key in ${lng}, with the same placeholders`, () => {
      const words = new Map(flat(read(lng)));
      expect([...words.keys()].sort()).toEqual(needed(lng).sort());
      for (const [key, text] of words) {
        expect(text.trim(), key).not.toBe("");
        expect(placeholders(text), key).toEqual(placeholders(en.get(key)!));
        expect(text, key).not.toMatch(/[—–]/);
      }
    });
  }

  it("are ready before the language changes", async () => {
    const seen: string[] = [];
    const note = (lng: string) => void seen.push(`${lng}: ${i18n.t("mobile:send")}`);
    i18n.on("languageChanged", note);
    await setLanguage("vi");
    await setLanguage("en");
    i18n.off("languageChanged", note);
    expect(seen).toEqual(["vi: Gửi", "en: Send"]);
  });
});
