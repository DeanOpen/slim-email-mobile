import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { allCommands, paletteIds, reachedCommands } from "./reach";

type Status = "works" | "missing" | "in Settings" | "not on a phone";
const doc = readFileSync(resolve(import.meta.dirname, "../docs/parity.md"), "utf8");
const table = (title: string) => new Map(
  [...doc.split(`\n## ${title}\n`)[1].split("\n## ")[0].matchAll(/^\| `(.+?)` \| (.+?) \| (.*?) ?\|$/gm)].map((m) => [m[1], { status: m[2] as Status, note: m[3] }]),
);
const commands = table("Backend commands");
const entries = table("Command menu entries");

describe("parity with the desktop", () => {
  const reached = reachedCommands();

  it("accounts for every backend command and command menu entry", () => {
    expect(allCommands().filter((c) => !commands.has(c))).toEqual([]);
    expect([...commands.keys()].filter((c) => !allCommands().includes(c))).toEqual([]);
    expect(paletteIds().filter((id) => !entries.has(id))).toEqual([]);
  });

  it("only says a command works when the app reaches it", () => {
    expect([...commands].filter(([c, r]) => r.status === "works" && !reached.has(c)).map(([c]) => c)).toEqual([]);
  });

  it("doesn't call a command missing once it is built", () => {
    expect([...commands].filter(([c, r]) => (r.status === "missing" || r.status === "in Settings") && reached.has(c)).map(([c]) => c)).toEqual([]);
  });

  it("gives a reason for everything a phone can't do", () => {
    expect([...commands, ...entries].filter(([, r]) => r.status === "not on a phone" && !r.note).map(([c]) => c)).toEqual([]);
  });
});
