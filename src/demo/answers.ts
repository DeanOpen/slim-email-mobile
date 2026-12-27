import i18n from "@core/i18n";
import { emitMockEvent } from "@core/ipc/mockEvents";
import type { AiThreadSummary, Commands, ThreadDetail } from "@core/ipc/types";
import { DEMO } from "./mode";
import { summarizeThread } from "./summary";
import { translationOf } from "./translations";

/** What the sample data answers less well than the app deserves. */
type Run = (cmd: keyof Commands, args: unknown) => Promise<unknown>;
type Answer = (args: Record<string, unknown>, run: Run) => Promise<unknown>;

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

const translate: Answer = async (a) => {
  const text = translationOf(String(a.text ?? "").trim(), String(a.target ?? ""));
  await wait(400);
  if (text == null) throw new Error(i18n.t("mobile:demo.translate"));
  if (a.requestId) {
    for (const words of text.match(/(?:\S+\s*){1,4}/g) ?? []) {
      emitMockEvent("ai:translate:token", { requestId: String(a.requestId), delta: words });
      await wait(35);
    }
  }
  return { text, source: (a.source as string | null) ?? "fr", engine: "demo-model" };
};

const summarize: Answer = async (a, run): Promise<AiThreadSummary> => {
  const detail = (await run("get_thread", { threadId: a.threadId })) as ThreadDetail;
  await wait(700);
  return summarizeThread(detail.messages);
};

/** Nobody should type a real password into a demo. */
const refuse: Answer = async () => {
  throw new Error(i18n.t("mobile:demo.noAccounts"));
};

export const ANSWERS: Partial<Record<keyof Commands, Answer>> = {
  ai_translate: translate,
  ai_summarize: summarize,
  ...(DEMO && { start_oauth: refuse, reauth_account: refuse, test_connection: refuse, add_account_password: refuse }),
};
