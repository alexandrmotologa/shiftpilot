export type AiProviderName = "gemini" | "openai" | "anthropic" | "deterministic";

export interface ResolvedAiConfig {
  provider: AiProviderName;
  apiKey: string | null;
  source: "byok" | "server" | "fallback";
}

function normalizeProvider(raw?: string | null): AiProviderName | "auto" {
  const clean = (raw ?? "").trim().toLowerCase();
  if (clean === "gemini" || clean === "openai" || clean === "anthropic" || clean === "deterministic") {
    return clean;
  }
  return "auto";
}

export function resolveAiConfig(headers?: Headers): ResolvedAiConfig {
  const byokProvider = normalizeProvider(headers?.get("x-ai-provider"));
  const byokKey = headers?.get("x-ai-key")?.trim() || null;

  if (byokKey && byokKey.length >= 12 && byokProvider !== "deterministic") {
    const chosen: AiProviderName =
      byokProvider === "auto"
        ? byokKey.startsWith("sk-ant-")
          ? "anthropic"
          : byokKey.startsWith("AIza")
          ? "gemini"
          : "openai"
        : byokProvider;
    return {
      provider: chosen,
      apiKey: byokKey,
      source: "byok",
    };
  }

  const serverPreference = normalizeProvider(process.env.SHIFTPILOT_AI_PROVIDER);
  if (serverPreference === "deterministic") {
    return { provider: "deterministic", apiKey: null, source: "fallback" };
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim() || null;
  const openaiKey = process.env.OPENAI_API_KEY?.trim() || null;
  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim() || null;

  if (serverPreference === "gemini" && geminiKey) {
    return { provider: "gemini", apiKey: geminiKey, source: "server" };
  }
  if (serverPreference === "openai" && openaiKey) {
    return { provider: "openai", apiKey: openaiKey, source: "server" };
  }
  if (serverPreference === "anthropic" && anthropicKey) {
    return { provider: "anthropic", apiKey: anthropicKey, source: "server" };
  }

  if (geminiKey) return { provider: "gemini", apiKey: geminiKey, source: "server" };
  if (openaiKey) return { provider: "openai", apiKey: openaiKey, source: "server" };
  if (anthropicKey) return { provider: "anthropic", apiKey: anthropicKey, source: "server" };

  return { provider: "deterministic", apiKey: null, source: "fallback" };
}
