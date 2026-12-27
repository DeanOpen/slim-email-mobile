import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import desktop from "@core/i18n/locales/en/settings.json";
import { ENTRIES, FROM_DESKTOP, LEFT_OUT, PAGES } from "../src/screens/settings/catalog";

const root = resolve(import.meta.dirname, "..");
const types = readFileSync(resolve(root, "vendor/comail/src/ipc/types.ts"), "utf8");
const body = /^export interface Settings \{\n([\s\S]*?)^\}/m.exec(types)![1];
const all = [...body.matchAll(/^ {2}(\w+)\??:/gm)].map((m) => m[1]);
const covered = ENTRIES.flatMap((x) => x.keys ?? []) as string[];
const folder = resolve(root, "src/screens/settings");
const pages = Object.values(PAGES).flat() as string[];
const source = readdirSync(folder).filter((f) => f.endsWith(".tsx")).map((f) => readFileSync(resolve(folder, f), "utf8")).join("\n");
const at = (o: unknown, path: string) => path.split(".").reduce<unknown>((x, k) => (x as Record<string, unknown> | undefined)?.[k], o);

describe("settings are complete", () => {
  it("reads the desktop's settings", () => expect(all.length).toBeGreaterThan(90));

  it("has every setting of the desktop on a page, or a reason why not", () => {
    expect(all.filter((k) => !covered.includes(k) && !(k in LEFT_OUT))).toEqual([]);
    expect([...covered, ...Object.keys(LEFT_OUT)].filter((k) => !all.includes(k))).toEqual([]);
    expect(covered.filter((k) => k in LEFT_OUT)).toEqual([]);
  });

  it("really has a control for each one it lists", () => {
    expect(covered.filter((k) => !new RegExp(`\\b${k}\\b`).test(source))).toEqual([]);
  });

  it("finds things on pages that exist, by text that exists", () => {
    expect(ENTRIES.filter((x) => !pages.includes(x.page))).toEqual([]);
    expect(pages.filter((p) => !ENTRIES.some((x) => x.page === p))).toEqual([]);
    expect(Object.values(FROM_DESKTOP).filter((p) => !pages.includes(p))).toEqual([]);
    expect(ENTRIES.filter((x) => x.label.startsWith("settings:") && typeof at(desktop, x.label.slice(9)) !== "string")).toEqual([]);
  });
});
