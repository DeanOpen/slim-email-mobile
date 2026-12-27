import type { AiAutomationRule } from "@core/ipc/types";

/** An empty rule, or one with some parts filled in. No screen code here, so
 *  the mail screens can start one too. */
export const newRule = (part: Partial<AiAutomationRule> = {}): AiAutomationRule => ({
  id: `automation-${Date.now().toString(36)}`, name: "", sourcePrompt: "", instruction: "", enabled: true, actions: [], condition: null, ...part,
});
