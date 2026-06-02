import type { ApiProvider } from "./types";

export function normalizeProvider(value: unknown): ApiProvider {
  return value === "anthropic" ? "anthropic" : "openai";
}

export function providerStatus(provider: ApiProvider) {
  return {
    provider,
    hasOpenAiKey: Boolean(process.env.OPENAI_API_KEY),
    hasAnthropicKey: Boolean(process.env.ANTHROPIC_API_KEY)
  };
}

export async function runJarvisAi({
  provider,
  system,
  prompt
}: {
  provider: ApiProvider;
  system: string;
  prompt: string;
}): Promise<string | null> {
  if (provider === "anthropic") {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) return null;
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01"
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 2200,
        system,
        messages: [{ role: "user", content: prompt }]
      })
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data.content?.map((part: { type: string; text?: string }) => (part.type === "text" ? part.text ?? "" : "")).join("").trim() ?? null;
  }

  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${key}`
    },
    body: JSON.stringify({
      model: "gpt-4.1-mini",
      input: [
        { role: "system", content: system },
        { role: "user", content: prompt }
      ],
      temperature: 0.25
    })
  });
  if (!response.ok) return null;
  const data = await response.json();
  return typeof data.output_text === "string" ? data.output_text.trim() : null;
}
