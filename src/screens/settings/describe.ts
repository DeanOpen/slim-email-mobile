import type { RuleCondition } from "@core/ipc/types";
import { isGroup } from "@core/lib/ruleCondition";
import "./strings-more";

/** The group or test itself, and whether it is turned around. */
export const unwrap = (c: RuleCondition): [Exclude<RuleCondition, { kind: "not" }>, boolean] => {
  let node = c;
  let not = false;
  while (node.kind === "not") {
    node = node.cond;
    not = !not;
  }
  return [node, not];
};
export const wrap = (c: RuleCondition, not: boolean): RuleCondition => (not ? { kind: "not", cond: c } : c);

/** Says a condition in words: "Sender ends with @x.com and has label Work". */
export function describeCondition(c: RuleCondition, t: (key: never, values?: Record<string, unknown>) => string, labels: { id: number; name: string }[]): string {
  const say = (key: string, values?: Record<string, unknown>) => t(key as never, values);
  const describe = (c: RuleCondition, inner = false): string => {
    const [node, not] = unwrap(c);
    if (isGroup(node)) {
      const text = node.of.map((x) => describe(x, true)).join(` ${say(node.kind === "all" ? "settings:splits.cond.and" : "settings:splits.cond.or")} `);
      if (not) return say(node.kind === "all" ? "mobile:set.cond.notAll" : "mobile:set.cond.notGroup", { text });
      return inner && node.of.length > 1 ? `(${text})` : text;
    }
    if (node.kind === "label") return say(not ? "mobile:set.cond.notLabel" : "mobile:set.cond.label", { name: labels.find((l) => l.id === node.id)?.name ?? "?" });
    if (node.kind === "isAutomated") return say(node.value !== not ? "settings:splits.describe.automatedOnly" : "settings:splits.describe.humanOnly");
    if (node.kind === "hasAttachment") return say(node.value !== not ? "settings:splits.describe.hasAttachment" : "mobile:set.cond.noAttachment");
    const field = say(`settings:splits.cond.fields.${node.kind}`);
    return `${field} ${not ? `${say("settings:splits.cond.not")} ` : ""}${say(`settings:splits.cond.ops.${node.op}`)} ${node.value.trim() || "…"}`;
  };
  return describe(c).replace(/^./, (x) => x.toLocaleUpperCase());
}
