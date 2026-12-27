import { call } from "@core/ipc/commands";
import type { MessageDetail } from "@core/ipc/types";
import { atLocalMinute, startOfDayMs } from "@core/lib/calendarGrid";
import { demoState, refresh } from "./useOutbox";

/**
 * The sample data only (also the demo in the stores): an outbox with one of everything. The emails are saved and
 * queued through the real commands; only the states the mock can't produce
 * (failed, sending, the due time) are laid over them.
 */
let filled = false;
export async function fillDemoOutbox() {
  if (filled) return;
  filled = true;
  const day = (offset: number, hour: number) => atLocalMinute(startOfDayMs(Date.now(), offset), hour * 60);
  const mails: [string, string, string, string, number, Partial<MessageDetail>][] = [
    ["Elena Marsh", "elena@quietloop.example", "Notes before the walkthrough", "Here is the short version of what we want to cover, so nobody has to read the whole doc first.", day(1, 8), {}],
    ["Sofia Lindqvist", "sofia@birkeskog.example", "Contract, second round", "Thanks for the quick turnaround. Two small changes and we can sign on Monday.", day(2, 9.5), {}],
    ["Tom Okafor", "tom@norrwick.example", "Reconnect gate numbers", "The numbers from the beta look good. I put the chart in the usual folder.", day(1, 7), { sendState: "failed", sendError: "auth failed: smtp auth: permanent error (535): 5.7.8 Authentication failed" }],
    ["Priya Nair", "priya@norrwick.example", "Interview slots for next week", "Tuesday and Thursday afternoon both work for me.", day(1, 6), { sendState: "sending" }],
  ];
  for (const [name, email, subject, bodyText, sendAt, state] of mails) {
    // The one that failed comes from an account that signs in through its provider.
    const accountId = state.sendState === "failed" ? 2 : 1;
    const { draftId } = await call("save_draft", {
      args: { draftId: null, accountId, to: [{ name, email }], cc: [], bcc: [], subject, bodyText, mode: "new", inReplyToMessageId: null, attachments: [] },
    });
    await call("queue_send", { args: { draftId, sendAt } });
    demoState.set(draftId, { sendAt, ...state });
  }
  refresh();
}
