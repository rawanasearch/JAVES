// One-key support: paste ANY single key and JARVIS works out which service it belongs to.
// - sk-ant-...        Claude (Anthropic)
// - AIza...           Gemini (Google)
// - sk-or-...         OpenRouter  => ONE key that reaches Claude + GPT + Gemini (+ DeepSeek) together
// - sk-proj-/sk-...   GPT (OpenAI)
// - sk-<32 hex>       DeepSeek
export type KeyProvider = "anthropic" | "gemini" | "openai" | "deepseek" | "openrouter";

export function detectProvider(raw: unknown): KeyProvider | null {
  const k = typeof raw === "string" ? raw.trim() : "";
  if (!/^[\x21-\x7e]{8,300}$/.test(k)) return null;
  if (/^sk-or-/i.test(k)) return "openrouter";
  if (/^sk-ant-/i.test(k)) return "anthropic";
  if (/^AIza[\w-]{20,}$/.test(k)) return "gemini";
  if (/^sk-(proj|svcacct|admin)-/i.test(k)) return "openai";
  if (/^sk-[a-f0-9]{32}$/i.test(k)) return "deepseek";
  if (/^sk-/i.test(k)) return "openai";
  return null;
}

// Server-side env names for each service.
export const ENV_NAME: Record<KeyProvider, string> = {
  anthropic: "ANTHROPIC_API_KEY", gemini: "GEMINI_API_KEY", openai: "OPENAI_API_KEY", deepseek: "DEEPSEEK_API_KEY", openrouter: "OPENROUTER_API_KEY",
};

// Key from the server's environment: the per-service variable, or the single JARVIS_KEY (auto-detected).
export function envKey(p: KeyProvider): string {
  const direct = process.env[ENV_NAME[p]];
  if (direct) return direct;
  const one = process.env.JARVIS_KEY || "";
  return detectProvider(one) === p ? one : "";
}

// Models used when ONE gateway key (OpenRouter) has to stand in for Claude / GPT / Gemini / DeepSeek.
export const GATEWAY_MODEL: Partial<Record<KeyProvider, () => string>> = {
  anthropic: () => process.env.OPENROUTER_CLAUDE_MODEL || "anthropic/claude-sonnet-4.5",
  openai: () => process.env.OPENROUTER_GPT_MODEL || "openai/gpt-4o",
  gemini: () => process.env.OPENROUTER_GEMINI_MODEL || "google/gemini-2.5-flash",
  deepseek: () => process.env.OPENROUTER_DEEPSEEK_MODEL || "deepseek/deepseek-chat",
};
