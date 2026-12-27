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

  it("gives every menu entry it says works something to do, and only those", () => {
    const wired = readFileSync(resolve(import.meta.dirname, "../src/input/commands.ts"), "utf8");
    // Labels, tabs, accounts and zoom run the shared version: SHARED in commands.ts.
    const shared = /^(go-label|move-to-tab|split-tab|account-filter)-|^zoom-/;
    const has = (id: string) => shared.test(id) || new RegExp(`^  "?${id.replace(/[$.{}]/g, "\\$&")}"?: `, "m").test(wired);
    expect([...entries].filter(([id, r]) => (r.status === "works") !== has(id)).map(([id]) => id)).toEqual([]);
  });

  it("counts what the tables say", () => {
    const count = (rows: typeof commands) => {
      const of = (...s: Status[]) => [...rows.values()].filter((r) => s.includes(r.status)).length;
      return `${rows.size} | ${of("works")} | ${of("missing", "in Settings")} | ${of("not on a phone")} |`;
    };
    const now = doc.split("## Counts now")[1].split("\n## ")[0];
    expect(now).toContain(`| Backend commands | ${count(commands)}`);
    expect(now).toContain(`| Command menu entries | ${count(entries)}`);
  });
});
