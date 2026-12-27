import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { outsideHost, providerName } from "../src/ai/providers";

const sent = vi.hoisted(() => vi.fn());
const answer = vi.hoisted(() => ({ yes: false, asked: [] as string[], agreed: [] as string[] }));
vi.mock("@core/ipc/commands", () => ({ call: sent }));
vi.mock("../src/ai/consent", async () => {
  const { outsideHost: host } = await import("../src/ai/providers");
  type S = { aiBaseUrl: string };
  const recipients = (s: S) => [host(s.aiBaseUrl)].filter((x) => x != null);
  const missing = (hosts: string[]) => hosts.filter((h) => !answer.agreed.includes(h));
  return {
    recipients, missing,
    active: (s: S, status: { configured: boolean }) => (status.configured ? recipients(s) : []),
    askConsent: async (hosts: string[]) => {
      const open = missing(hosts);
      answer.asked.push(...open);
      return open.length === 0 || answer.yes;
    },
  };
});
const { call } = await import("../src/ai/gate");

let settings: { aiBaseUrl: string; translateEngine: string };
let configured: boolean;
const went = (cmd: string) => sent.mock.calls.some(([c]) => c === cmd);

beforeEach(() => {
  sent.mockReset();
  Object.assign(answer, { yes: false, asked: [], agreed: [] });
  settings = { aiBaseUrl: "https://openrouter.ai/api/v1", translateEngine: "llm" };
  configured = true;
  sent.mockImplementation(async (cmd: string) => (cmd === "get_settings" ? settings : cmd === "ai_status" ? { configured, decisionConfigured: false } : cmd));
});

describe("mail goes to an AI provider only after a yes", () => {
  it("sends nothing after a no", async () => {
    await expect(call("ai_summarize", { threadId: 1 })).rejects.toThrow();
    expect(answer.asked).toEqual(["openrouter.ai"]);
    expect(went("ai_summarize")).toBe(false);
  });

  it("sends after a yes", async () => {
    answer.yes = true;
    await call("ai_summarize", { threadId: 1 });
    expect(went("ai_summarize")).toBe(true);
  });

  it("holds quick replies back without asking", async () => {
    expect(await call("ai_quick_replies", { threadId: 1 })).toEqual([]);
    expect(answer.asked).toEqual([]);
    expect(went("ai_quick_replies")).toBe(false);
    answer.agreed = ["openrouter.ai"];
    await call("ai_quick_replies", { threadId: 1 });
    expect(went("ai_quick_replies")).toBe(true);
  });

  it("asks nothing for a model on the device", async () => {
    for (const url of ["apple://intelligence", "http://localhost:11434/v1", "http://192.168.1.5:1234/v1"]) {
      settings.aiBaseUrl = url;
      await call("ai_summarize", { threadId: 1 });
    }
    expect(answer.asked).toEqual([]);
  });

  it("keeps no key and changes no provider without a yes: the backend would use them by itself", async () => {
    await expect(call("set_ai_key", { apiKey: "k" })).rejects.toThrow();
    expect(went("set_ai_key")).toBe(false);
    await call("set_ai_key", { apiKey: "" });
    expect(went("set_ai_key")).toBe(true);
    await expect(call("set_settings", { settings: { ...settings, aiBaseUrl: "https://api.mistral.ai/v1" } as never })).rejects.toThrow();
    expect(went("set_settings")).toBe(false);
  });

  it("drops keys that came with a settings file after a no", async () => {
    await call("import_settings", {} as never);
    expect(sent).toHaveBeenCalledWith("set_ai_key", { apiKey: "" });
  });

  it("covers every AI command of the shared code", () => {
    const types = readFileSync("vendor/comail/src/ipc/types.ts", "utf8");
    const gate = readFileSync("src/ai/gate.ts", "utf8");
    // These carry no mail, only a key, a count or a chat that is already here.
    const harmless = ["ai_status", "ai_list_models", "ai_usage_stats", "assistant_stop", "assistant_list", "assistant_get", "assistant_rename", "assistant_delete"];
    const all = [...types.matchAll(/^ {2}((?:ai|assistant)_\w+)\(/gm)].map((m) => m[1]);
    expect(all.length).toBeGreaterThan(15);
    expect(all.filter((c) => !harmless.includes(c) && !gate.includes(`"${c}"`))).toEqual([]);
  });

  it("is the only way to the backend for an AI command", () => {
    const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
    expect(files.filter((f) => /invoke\w*(?:<[^>]*>)?\("(?:ai|assistant)_/.test(readFileSync(`src/${f}`, "utf8")))).toEqual([]);
  });
});

describe("who gets the text", () => {
  it("knows its own network from someone else's", () => {
    expect(["http://[::1]:1/v1", "http://127.0.0.1", "http://nas.local", "http://10.0.0.2", "https://", "nonsense"].map(outsideHost)).toEqual([null, null, null, null, null, null]);
    expect(outsideHost("https://10.example.com/v1")).toBe("10.example.com");
    expect(outsideHost("https://api.openai.com/v1")).toBe("api.openai.com");
  });
  it("calls it by its name", () => {
    expect(providerName("api.openai.com")).toBe("OpenAI");
    expect(providerName("ai.example.com")).toBe("ai.example.com");
  });
});
