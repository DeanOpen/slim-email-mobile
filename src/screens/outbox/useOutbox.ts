import { useEffect, useMemo } from "react";
import { useQueries } from "@tanstack/react-query";
import { call } from "@core/ipc/commands";
import { errorMessage } from "@core/ipc/errors";
import { MOCK_MODE } from "@core/ipc/mock";
import type { MessageDetail, ThreadDetail } from "@core/ipc/types";
import i18n from "@core/i18n";
import { queryClient } from "@core/queries/client";
import { flattenThreads, useThreads } from "@core/queries/hooks";
import { useUi } from "@core/stores/ui";
import { haptic } from "../../native/haptic";

/** Queued mail due within this is in its undo window, not scheduled. */
const SOON = 60_000;

export type Group = "failed" | "waiting" | "sending" | "scheduled";
export interface Waiting {
  message: MessageDetail;
  threadId: number;
  group: Group;
}

export function groupOf(m: MessageDetail): Group {
  if (m.sendState === "failed" || m.sendState === "not_sent" || m.sendState === "may_still_send" || m.sendState === "unconfirmed" || m.sendState === "accepted") return "failed";
  // Only here so far. Whatever its time says, nobody sends it before the server has it.
  if (m.sendFrom === "waiting") return "waiting";
  if (m.sendState === "sending" || (m.sendAt != null && m.sendAt < Date.now() + SOON)) return "sending";
  return "scheduled";
}

export function useOutbox() {
  const account = useUi((s) => s.accountFilter);
  const list = useThreads("outbox", null, account);
  const threads = flattenThreads(list.data);
  // The list only names conversations; delivery state sits on their messages.
  const details = useQueries({
    queries: threads.map((thread) => ({
      queryKey: ["thread", thread.id],
      queryFn: () => call("get_thread", { threadId: thread.id }),
      staleTime: 5_000,
    })),
    combine: joined,
  });

  const items = useMemo(() => {
    const demo = MOCK_MODE ? demoState : null;
    return details.loaded
      .flatMap((d) => d.messages.filter((m) => m.isDraft && m.sendState).map((m) => ({ ...m, ...demo?.get(m.id) })))
      .map((message): Waiting => ({ message, threadId: message.threadId, group: groupOf(message) }))
      .sort((a, b) => (a.message.sendAt ?? 0) - (b.message.sendAt ?? 0));
  }, [details]);

  // Look again when the next one is due, and now and then while any wait.
  const next = Math.min(...items.map((i) => (i.message.sendAt ?? 0) > Date.now() ? i.message.sendAt! : Infinity));
  const some = items.length > 0;
  useEffect(() => {
    if (!some) return;
    const timer = setTimeout(refresh, Math.min(20_000, Math.max(1_000, next - Date.now() + 700)));
    return () => clearTimeout(timer);
  }, [some, next, items]);

  return { items, isLoading: list.isLoading || details.waiting, isError: list.isError, refetch: list.refetch };
}

const joined = (results: { data?: ThreadDetail; isLoading: boolean }[]) => ({
  loaded: results.flatMap((r) => r.data ?? []),
  waiting: results.some((r) => r.isLoading),
});

/** Demo only: the mock backend has no send times or failures to report. */
export const demoState = new Map<number, Partial<MessageDetail>>();

export function refresh() {
  void queryClient.invalidateQueries({ queryKey: ["threads"] });
  void queryClient.invalidateQueries({ queryKey: ["thread"] });
}

const t = (key: string) => i18n.t(`mobile:outboxScreen.${key}`);
const say = (message: string, kind: "info" | "error" = "info") => useUi.getState().pushToast({ kind, message });

/** Withdraw the send and keep the email as a draft. False when it already left. */
async function withdraw(draftId: number): Promise<boolean> {
  try {
    await call("reopen_draft", { draftId });
    return true;
  } catch (err) {
    say(errorMessage(err) || t("gone"), "error");
    return false;
  } finally {
    refresh();
  }
}

/** Put it back on its old time; if that has passed, it goes out now. */
async function requeue(draftId: number, at: number | null | undefined) {
  try {
    await call("queue_send", { args: { draftId, sendAt: at && at > Date.now() ? at : undefined } });
    say(t("restored"));
  } catch (err) {
    say(errorMessage(err), "error");
  }
  refresh();
}

export async function cancelSend(m: MessageDetail) {
  if (!(await withdraw(m.id))) return;
  haptic();
  useUi.getState().pushToast({
    kind: "info",
    message: t("cancelled"),
    actionLabel: i18n.t("mobile:undo"),
    durationMs: 6000,
    onAction: () => void requeue(m.id, m.sendAt),
  });
}

/** Sending can't be taken back, so a scheduled email first gets the usual undo time. */
export async function sendNow(m: MessageDetail) {
  if (!(await withdraw(m.id))) return;
  try {
    const { dispatchAt } = await call("queue_send", { args: { draftId: m.id } });
    demoState.delete(m.id);
    if (MOCK_MODE) demoState.set(m.id, { sendAt: dispatchAt });
    const left = dispatchAt - Date.now();
    if (left > 500) {
      useUi.getState().pushToast({
        kind: "info",
        message: t("sendingIn"),
        countdown: true,
        durationMs: left,
        actionLabel: i18n.t("mobile:undo"),
        onAction: () => void withdraw(m.id).then((back) => {
          if (!back) return;
          demoState.set(m.id, { sendAt: m.sendAt });
          return requeue(m.id, m.sendAt);
        }),
      });
    }
  } catch (err) {
    say(errorMessage(err), "error");
  }
  refresh();
}

/** The server refused the password or token: renew it, then send. */
export async function signInAgain(m: MessageDetail, email: string) {
  try {
    await call("reauth_account", { accountId: m.accountId });
    void queryClient.invalidateQueries({ queryKey: ["accounts"] });
  } catch (err) {
    const detail = errorMessage(err);
    if (!detail.includes("sign-in cancelled")) say(i18n.t("settings:sync.reauthFailed", { email, detail }), "error");
    return;
  }
  await retryNow(m);
}

/** A failed email was meant to be gone already: try again without waiting. */
export async function retryNow(m: MessageDetail) {
  try {
    // Queueing what is already queued just hands back its action.
    const { actionId } = await call("queue_send", { args: { draftId: m.id, sendAt: Date.now() } });
    demoState.delete(m.id);
    const { sent } = await call("send_now", { actionId });
    say(sent ? t("trying") : t("gone"));
  } catch (err) {
    say(errorMessage(err), "error");
  }
  refresh();
}
