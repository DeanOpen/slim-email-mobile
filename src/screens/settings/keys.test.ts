import { describe, expect, it } from "vitest";
import { registerCommands, type Command } from "@core/keyboard/registry";
import { bind, conflictsOf, keyCommands } from "./keys";

const cmd = (id: string, section: string, keys: string[], more: Partial<Command> = {}): Command => ({ id, section, keys, titleKey: id, aliases: [], run: () => {}, ...more });
registerCommands([
  // None can run while Settings is open: that must not hide a clash.
  cmd("done", "Triage", ["e"], { when: () => false }),
  cmd("undone", "Triage", ["e"], { when: () => false }),
  cmd("star", "Triage", ["s"], { when: () => false }),
  cmd("today", "Calendar", ["t"]),
  cmd("tab-1", "Inbox", ["1"]),
  cmd("palette", "Meta", ["mod+k"], { fixedKeys: true }),
]);

describe("changing shortcuts", () => {
  it("lists what can be changed", () => expect(keyCommands().map((c) => c.id)).toEqual(["done", "undone", "star", "today"]));

  it("finds a key that is taken", () => {
    expect(conflictsOf(["star"], "e", {}).map((c) => c.id)).toEqual(["done", "undone"]);
    expect(conflictsOf(["star"], "mod+k", {}).map((c) => c.id)).toEqual(["palette"]);
  });

  it("leaves commands alone that never run together", () => {
    expect(conflictsOf(["done"], "e", {})).toEqual([]);
    expect(conflictsOf(["star"], "t", {})).toEqual([]);
  });

  it("takes the key from the other command when asked to", () => {
    const next = bind({}, ["star"], 0, "e", conflictsOf(["star"], "e", {}));
    expect(next).toEqual({ star: ["e"], done: [], undone: [] });
  });
});
