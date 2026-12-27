import { call } from "@core/ipc/commands";
import type { MessageDetail } from "@core/ipc/types";
import { savedComposer, useUi } from "@core/stores/ui";

/**
 * Which draft is being written, so it is open again when Android ended the app
 * or made its page anew. The text itself is in the mail engine; this is only
 * the way back to it.
 */
const KEY = "slimemail.openDraft";
interface Note {
  draftId: number;
  threadId?: number;
  sourceId?: number;
}

export function noteDraft(draftId: number, source?: Pick<MessageDetail, "id" | "threadId">) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ draftId, threadId: source?.threadId, sourceId: source?.id } satisfies Note));
  } catch {
    /* it is still in Drafts */
  }
}

export function forgetDraft() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* checked again before it is opened */
  }
}

function noted(): Note | null {
  try {
    const note = JSON.parse(localStorage.getItem(KEY) ?? "null") as Note | null;
    return typeof note?.draftId === "number" ? note : null;
  } catch {
    return null;
  }
}

/** Once per page. Never takes back a send: a draft that waits in the outbox stays there. */
export async function reopenDraft(): Promise<void> {
  const note = noted();
  if (!note) return;
  forgetDraft();
  try {
    // The system may have ended the app right after Send, before the note was gone from the disk.
    const { threads } = await call("list_threads", { view: "outbox", limit: 100 });
    for (const { id } of threads) {
      const { messages } = await call("get_thread", { threadId: id });
      if (messages.some((m) => m.id === note.draftId)) return;
    }
    const draft = await call("get_draft", { draftId: note.draftId });
    const source = note.threadId == null ? undefined
      : (await call("get_thread", { threadId: note.threadId })).messages.find((m) => m.id === note.sourceId);
    // Something else was opened meanwhile, by a widget or a tap.
    if (useUi.getState().composer) return;
    useUi.getState().openComposer(savedComposer({ ...draft, draftId: note.draftId }, source));
  } catch {
    // Sent or deleted since. Whatever is left of it is in Drafts.
  }
}

/** Runs `flush` when the app leaves the screen: from then on the system may end it without a word. */
export function onLeaving(flush: () => void): () => void {
  const hidden = () => {
    if (document.visibilityState === "hidden") flush();
  };
  document.addEventListener("visibilitychange", hidden);
  window.addEventListener("pagehide", flush);
  return () => {
    document.removeEventListener("visibilitychange", hidden);
    window.removeEventListener("pagehide", flush);
  };
}
