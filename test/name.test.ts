import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import i18n from "@core/i18n";
import "../src/i18n/mobile";

const root = resolve(import.meta.dirname, "..");
const OLD = /comail|slim ?mail/i;
const read = (file: string) => readFileSync(join(root, file), "utf8");

function texts(value: unknown, path = ""): [string, string][] {
  if (typeof value === "string") return [[path, value]];
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([k, v]) => texts(v, path ? `${path}.${k}` : k));
}

function sources(dir: string): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !e.name.includes(".test.") ? [join(dir, e.name)] : []);
}

describe("the name people see is Slim Email", () => {
  const code = sources("src");

  it("in the app's own words", async () => {
    // Screens bring their own strings along.
    const own = code.filter((f) => /strings[^/]*\.ts$|i18n\/mobile\.ts$/.test(f)).map((f) => read(f)).join("\n");
    expect(own.length).toBeGreaterThan(1000);
    expect(own.split("\n").filter((line) => OLD.test(line))).toEqual([]);
    expect(texts(i18n.getResourceBundle("en", "mobile")).filter(([, text]) => OLD.test(text))).toEqual([]);
  });

  it("in every shared text this app uses, in every language", () => {
    const all = code.map(read).join("\n");
    const folder = join(root, "vendor/comail/src/i18n/locales");
    const found = readdirSync(folder).filter((l) => existsSync(join(folder, l, "settings.json"))).flatMap((lang) =>
      readdirSync(join(folder, lang)).filter((f) => f.endsWith(".json")).flatMap((file) =>
        texts(JSON.parse(readFileSync(join(folder, lang, file), "utf8")))
          .filter(([key, text]) => OLD.test(text) && all.includes(key))
          .map(([key]) => `${lang}/${file}: ${key}`)));
    expect(found).toEqual([]);
  });

  it("in the browser tab and on the home screen", () => {
    expect(read("index.html")).toContain("<title>Slim Email</title>");
    const manifest = JSON.parse(read("public/manifest.webmanifest"));
    expect([manifest.name, manifest.short_name]).toEqual(["Slim Email", "Slim Email"]);
    for (const icon of manifest.icons) expect(existsSync(join(root, "public", icon.src))).toBe(true);
  });
});
