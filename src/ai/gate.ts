import { call as send } from "@core/ipc/commands";
import type { AiStatus, Commands, Settings } from "@core/ipc/types";

/**
 * Every command of the app passes here: `build/redirects.ts` puts this file in
 * front of the shared one. Text from an email only goes to an AI provider the
 * person agreed to (`consent.tsx`). Models on the device or in the person's own
 * network need no agreement.
 *
 * The backend also uses AI by itself, for sorting and rules, as soon as it has a
 * key. So saving a key or changing the provider needs the same agreement, and a
 * key that arrives any other way is only kept once there is one.
 */
type Name = keyof Commands;
type Args<K extends Name> = Parameters<Commands[K]>[0];
type Result<K extends Name> = Awaited<ReturnType<Commands[K]>>;

/** A person asked for these, so it may ask back. */
const ASKED: ReadonlySet<Name> = new Set<Name>([
  "ai_command", "ai_search_filter", "ai_summarize", "ai_draft", "ai_translate", "ai_proofread", "ai_signature", "ai_learn_voice", "ai_plan_automation",
  "assistant_send", "assistant_decide", "test_decision_provider",
]);
/** These run on their own: without an agreement they stay silent and find nothing. */
const QUIET: ReadonlySet<Name> = new Set<Name>(["ai_quick_replies", "ai_draft_actions"]);

const now = async (): Promise<[Settings, AiStatus]> => Promise.all([send("get_settings", {}), send("ai_status", {})]);

async function refuse(): Promise<never> {
  const { default: i18n } = await import("@core/i18n");
  throw new Error(i18n.t("mobile:aiConsent.needed"));
}

/** Forgets every key that would let the backend reach someone the person didn't agree to. */
export async function forgetKeys() {
  await send("set_ai_key", { apiKey: "" });
  for (const provider of ["openrouter", "openai", "custom"] as const) await send("set_decision_key", { provider, apiKey: "" });
}

export async function call<K extends Name>(cmd: K, args: Args<K>): Promise<Result<K>> {
  const guarded = ASKED.has(cmd) || QUIET.has(cmd) || cmd === "set_ai_key" || cmd === "set_decision_key" || cmd === "set_settings" || cmd === "import_settings";
  if (!guarded) return send(cmd, args);
  // Loaded here and not above: the shared stores it needs import this file themselves.
  const { active, askConsent, missing, recipients } = await import("./consent");

  if (cmd === "set_settings") {
    const next = (args as Args<"set_settings">).settings;
    const [before, status] = await now();
    const had = new Set(recipients(before));
    const added = status.configured || status.decisionConfigured ? recipients(next).filter((h) => !had.has(h)) : [];
    if (!(await askConsent(added))) return refuse();
    return send(cmd, args);
  }
  if (cmd === "set_ai_key" || cmd === "set_decision_key") {
    const { apiKey } = args as { apiKey: string };
    // Taking a key away sends nothing.
    if (apiKey.trim() && !(await askConsent(recipients(await send("get_settings", {}))))) return refuse();
    return send(cmd, args);
  }
  if (cmd === "import_settings") {
    const result = await send(cmd, args);
    if (!(await askConsent(active(...(await now()))))) await forgetKeys();
    return result;
  }
  const [settings, status] = await now();
  const hosts = missing(active(settings, status));
  if (hosts.length === 0) return send(cmd, args);
  if (QUIET.has(cmd)) return [] as unknown as Result<K>;
  return (await askConsent(hosts)) ? send(cmd, args) : refuse();
}
