import type { CommandCtx } from "@core/keyboard/context";
import { getCommands, type Command, type KeyOverrides } from "@core/keyboard/registry";
import { bindKey, findConflicts, keysClash, type Conflict } from "@core/keyboard/shortcuts";

/** The commands whose keys can be changed. Those for the first, second, third
 *  tab or account all work alike, so they stay out. */
export const keyCommands = () => getCommands().filter((c) => !c.fixedKeys && !c.keysFrom && !/-\d+$/.test(c.id));

/** Two commands that can't both be waiting for a key: the calendar covers the
 *  mail, and commands that share a key from the start never run together. */
function apart(a: Command, b: Command) {
  const calendar = (c: Command) => c.section === "Calendar";
  const always = (c: Command) => c.section === "Meta" || c.section === "Go to";
  if (calendar(a) !== calendar(b) && !always(a) && !always(b)) return true;
  return a.keys.some((x) => b.keys.some((y) => keysClash(x, y)));
}

/** Other commands already using a key. `when` asks about the screen that is
 *  open, which is this one, so it is left out. */
export function conflictsOf(ids: string[], key: string, map: KeyOverrides): Conflict[] {
  const all = getCommands();
  const plain = all.map((c) => ({ ...c, when: undefined }));
  return ids.flatMap((id) => {
    const self = all.find((c) => c.id === id);
    return findConflicts(id, key, plain, map, () => [{} as CommandCtx]).filter((x) => {
      const other = all.find((c) => c.id === x.id);
      return !!self && !!other && !ids.includes(x.id) && !apart(self, other);
    });
  }).filter((x, i, list) => list.findIndex((y) => y.id === x.id && y.key === x.key) === i);
}

export const bind = (map: KeyOverrides, ids: string[], slot: number | null, key: string, unbind: Conflict[]) =>
  ids.reduce((next, id) => bindKey(next, getCommands(), id, slot, key, unbind), map);
