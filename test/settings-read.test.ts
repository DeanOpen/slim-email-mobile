import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { ENTRIES } from "../src/screens/settings/catalog";

const root = resolve(import.meta.dirname, "..");
const files = (dir: string, wanted: RegExp): string[] => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? (/^(target|node_modules|tests|locales)$/.test(e.name) ? [] : files(join(dir, e.name), wanted))
    : wanted.test(e.name) && !/\.test\./.test(e.name) ? [join(dir, e.name)] : []);
const text = (list: string[]) => list.map((f) => readFileSync(join(root, f), "utf8")).join("\n");

/** This app outside its Settings pages, and the shared code it runs on. The desktop's own screens don't count. */
const app = text([
  ...files("src", /\.tsx?$/).filter((f) => !f.startsWith("src/screens/settings/")), "src/screens/settings/apply.ts",
  ...["lib", "queries", "keyboard"].flatMap((d) => files(`vendor/comail/src/${d}`, /\.tsx?$/)),
]);
/** The backend, without the files that only store, move or define settings. */
const backend = text(files("vendor/comail/src-tauri", /\.rs$/).filter((f) => !/\/(models|settings|settings_transfer)\.rs$/.test(f)));
const snake = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

it("reads every setting it lets people change", () => {
  const keys = ENTRIES.flatMap((e) => e.keys ?? []) as string[];
  expect(keys.length).toBeGreaterThan(70);
  expect(keys.filter((k) => !new RegExp(`\\b${k}\\b`).test(app) && !new RegExp(`\\b${snake(k)}\\b`).test(backend))).toEqual([]);
});
