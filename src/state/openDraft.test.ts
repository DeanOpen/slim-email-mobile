import { beforeEach, expect, test, vi } from "vitest";
import { useUi } from "@core/stores/ui";
import { forgetDraft, noteDraft, reopenDraft } from "./openDraft";

const call = vi.hoisted(() => vi.fn());
vi.mock("@core/ipc/commands", () => ({ call }));

let outbox: number[] = [];
const kept = new Map<string, string>();
beforeEach(() => {
  outbox = [];
  kept.clear();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
  useUi.getState().set({ composer: null });
  call.mockReset().mockImplementation(async (command: string, args: { threadId?: number; draftId?: number }) => {
    if (command === "list_threads") return { threads: outbox.map((id) => ({ id })) };
    if (command === "get_thread") return { messages: args.threadId === 9 ? [{ id: 90, threadId: 9 }] : [{ id: args.threadId! * 10 }] };
    if (command === "get_draft") return { draftId: args.draftId, accountId: 1, mode: "reply", to: [], cc: [], bcc: [], subject: "Half", bodyText: "half a senten", attachments: [] };
    throw new Error(command);
  });
});

test("a half-written answer is open again, with what it answers", async () => {
  noteDraft(5, { id: 90, threadId: 9 });
  await reopenDraft();
  const composer = useUi.getState().composer;
  expect(composer).toMatchObject({ draftId: 5, mode: "reply", replyTo: { id: 90 }, initial: { body: "half a senten" } });
  useUi.getState().set({ composer: null });
  await reopenDraft();
  expect(useUi.getState().composer).toBeNull();
});

test("a sent email is never taken back", async () => {
  noteDraft(50);
  outbox = [5];
  await reopenDraft();
  expect(useUi.getState().composer).toBeNull();
  expect(call.mock.calls.some(([command]) => command === "reopen_draft")).toBe(false);
});

test("nothing opens once the composer was closed", async () => {
  noteDraft(5);
  forgetDraft();
  await reopenDraft();
  expect(call).not.toHaveBeenCalled();
});
