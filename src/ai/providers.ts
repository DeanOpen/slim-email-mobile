export const APPLE = "apple://intelligence";

/** Address and first model of each known provider. */
export const PROVIDERS: { url: string; name: string; model?: string }[] = [
  { url: APPLE, name: "Apple Intelligence", model: "apple-intelligence" },
  { url: "https://openrouter.ai/api/v1", name: "OpenRouter", model: "openai/gpt-6-luna" },
  { url: "https://api.anthropic.com/v1", name: "Anthropic", model: "claude-sonnet-5-5" },
  { url: "https://api.openai.com/v1", name: "OpenAI", model: "gpt-6-luna" },
  { url: "https://generativelanguage.googleapis.com/v1beta/openai", name: "Google Gemini", model: "gemini-flash-latest" },
  { url: "https://api.mistral.ai/v1", name: "Mistral", model: "mistral-large-latest" },
  { url: "https://api.groq.com/openai/v1", name: "Groq", model: "openai/gpt-oss-120b" },
  { url: "https://api.deepseek.com/v1", name: "DeepSeek", model: "deepseek-v4.1-flash" },
  { url: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1", name: "Alibaba Qwen", model: "qwen-plus" },
  { url: "https://api.moonshot.ai/v1", name: "Kimi", model: "kimi-k3" },
  { url: "https://api.minimax.io/v1", name: "MiniMax", model: "MiniMax-M3" },
  { url: "https://api.z.ai/api/paas/v4", name: "Z.ai", model: "glm-5.3" },
  { url: "http://localhost:11434/v1", name: "Ollama" },
  { url: "http://localhost:1234/v1", name: "LM Studio" },
];

/** The host mail would go to, or null when the model runs on this device or in the person's own network. */
export function outsideHost(url: string): string | null {
  let host: string;
  try {
    const parsed = new URL(url);
    if (!/^https?:$/.test(parsed.protocol)) return null;
    host = parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
  const own = /^(localhost|\[?::1\]?)$|^(127|10)(\.\d+){3}$|^192\.168(\.\d+){2}$|^172\.(1[6-9]|2\d|3[01])(\.\d+){2}$|\.(local|lan|home|internal)$|^[a-z0-9-]+$/.test(host);
  return own ? null : host;
}

/** The name people know it by; a custom one is named by its address. */
export function providerName(host: string): string {
  return PROVIDERS.find((p) => outsideHost(p.url) === host)?.name ?? host;
}
