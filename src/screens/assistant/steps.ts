import type { TFunction } from "i18next";
import type { ToolCallData } from "@kit/tool-call/tool-call";
import type { ActionKind, AssistantStep, AssistantTurn } from "@core/ipc/types";

/** A step's words while it runs and once it is done. Names the shared catalog
 *  doesn't know read "Used <tool>". */
export function stepTitles(step: AssistantStep, t: TFunction) {
  const tool = step.tool.replace(/_/g, " ");
  const words = (state: "running" | "done") => {
    const base = `common:assistant.tool.${step.tool}.${state}`;
    const keys = [...(step.target ? [] : [`${base}Plain`]), base, `common:assistant.tool.generic.${state}`];
    return t(keys, { target: step.target ?? "", tool });
  };
  return { running: words("running"), done: words("done") };
}

const STATUS: Record<AssistantStep["status"], ToolCallData["status"]> = {
  running: "running", done: "success", error: "error", waiting: "approval", rejected: "denied", stopped: "denied",
};

export function toCall(step: AssistantStep, t: TFunction): ToolCallData {
  const titles = stepTitles(step, t);
  const note = step.approval?.note;
  return {
    id: step.id,
    tool: step.tool,
    title: titles.done,
    titles: { running: titles.running, approval: titles.running },
    status: STATUS[step.status],
    input: step.args as ToolCallData["input"],
    output: step.output ? { type: "text", text: step.output } : undefined,
    summary:
      step.status === "done" && step.count != null ? t("common:assistant.results", { count: step.count })
      : step.status === "rejected" ? (note ? t("common:assistant.sentBackNote", { note }) : t("common:assistant.sentBack"))
      : step.status === "stopped" ? t("common:assistant.status.stopped")
      : undefined,
    message: step.status === "error" ? (step.error ?? undefined) : undefined,
    durationMs: step.endedAt != null ? Math.max(0, step.endedAt - step.startedAt) : undefined,
  };
}

/** "Searched once, read 2 emails": one line for a finished turn's steps. */
export function summary(turn: AssistantTurn, t: TFunction): string {
  const n = { searched: 0, read: 0, actions: 0, other: 0 };
  for (const s of turn.steps) {
    if (s.approval) n.actions++;
    else if (s.tool === "read_email") n.read++;
    else if (/^(search_|list_threads)/.test(s.tool)) n.searched++;
    else n.other++;
  }
  return Object.entries(n).filter(([, count]) => count).map(([k, count]) => t(`common:assistant.summary.${k}`, { count })).join(", ");
}

const PUT_BACK: Record<string, ActionKind> = { archive: "unarchive", trash: "unarchive", spam: "not_spam", snooze: "unsnooze" };

/** How to take back mail an approved step moved away, if it can be. */
export function undoOf(step: AssistantStep): { kind: ActionKind; ids: number[] } | null {
  const kind = PUT_BACK[String(step.args.action)];
  const ids = step.args.thread_ids;
  if (step.tool !== "modify_threads" || step.status !== "done" || !kind || !Array.isArray(ids)) return null;
  const moved = ids.filter((id): id is number => typeof id === "number");
  return moved.length > 0 ? { kind, ids: moved } : null;
}

/** Numbers of the emails an answer cites, in the order it first uses them. */
export const cited = (answer: string) => [...new Set([...answer.matchAll(/\[(\d{1,3})\]/g)].map((m) => Number(m[1])))];
