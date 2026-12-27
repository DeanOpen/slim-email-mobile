import { call } from "@core/ipc/commands";
import type { Settings } from "@core/ipc/types";
import { forgetKeys } from "../../ai/gate";
import { DEMO, leaveDemo } from "../../demo/mode";
import { notify } from "../../native/notifications";
import { serverClient } from "../../state/server";
import { unsubscribe } from "../../state/subscription";

/** What a person wrote or entered in Settings. Plain on and off choices say nothing about them. */
const PERSONAL: Partial<Settings> = {
  signatures: {}, signatureList: [], signatureDefaults: {}, accountThemes: {}, accountColors: {}, accountShortNames: {},
  aiAutomationRules: [], aiCategoryPrompt: "", aiCategoryDescriptions: {}, voiceProfile: "", voiceDrafting: false, mcpInstructions: "",
  googleClientId: "", googleClientSecret: "", msClientId: "", msClientSecret: "", decisionBackups: [], decisionBaseUrl: "", notificationTabs: [], hideEmptyTabs: [], translateNever: [],
};

/**
 * Removes everything this app keeps on the device and starts it again as new.
 * Accounts go first, each with its mail, files and sign-in: if a later step
 * fails, the part that matters most is gone, and doing it again finishes it.
 */
export async function eraseEverything() {
  if (DEMO) return leaveDemo();
  await unsubscribe(serverClient());
  await notify.removeServer();
  await notify.setReminders([]);
  for (const { id } of await call("list_accounts", {})) await call("remove_account", { accountId: id });
  await forgetKeys();
  const settings = await call("get_settings", {});
  for (const rule of settings.aiAutomationRules) await call("set_rule_webhook_token", { ruleId: rule.id, token: "" });
  for (const { id } of await call("assistant_list", {})) await call("assistant_delete", { chatId: id });
  for (const { id } of await call("list_snippets", {})) await call("delete_snippet", { snippetId: id });
  for (const { id } of await call("list_splits", {})) await call("delete_split", { splitId: id });
  // The four built-in categories hold nothing of the person's.
  for (const { id, isAuto } of await call("list_labels", {})) if (!isAuto) await call("delete_label", { labelId: id });
  await call("clear_search_history", {});
  await call("set_settings", { settings: { ...settings, ...PERSONAL } });
  localStorage.clear();
  sessionStorage.clear();
  location.reload();
}
