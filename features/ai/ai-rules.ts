// The AI services a clinic can connect with its own API keys (Settings › AI
// services), and the rules for choosing between them. No secrets here: this
// file is shared with the browser.

export const AI_PROVIDERS = ["openai", "gemini"] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];
export const PROVIDER_NAME: Record<AiProvider, string> = { openai: "OpenAI", gemini: "Gemini" };

/** Used when the clinic leaves the model blank. */
export const DEFAULT_MODEL: Record<AiProvider, string> = { openai: "gpt-5-mini", gemini: "gemini-2.5-flash" };

/** A clinic's AI connection, keys decrypted. Lives only in server memory. */
export type AiCredentials = {
  keys: Partial<Record<AiProvider, string>>;
  models: Partial<Record<AiProvider, string>>;
  defaultProvider: AiProvider;
};

export const NO_AI: AiCredentials = { keys: {}, models: {}, defaultProvider: "openai" };

/** The providers the clinic has a key for, its default first. */
export function connectedProviders(has: Partial<Record<AiProvider, boolean | string | undefined | null>>, defaultProvider: AiProvider): AiProvider[] {
  const available = AI_PROVIDERS.filter((p) => Boolean(has[p]));
  return available.includes(defaultProvider) ? [defaultProvider, ...available.filter((p) => p !== defaultProvider)] : available;
}

/** The order to try: the person's choice first, then the others as a fallback. */
export function providerOrder(available: readonly AiProvider[], chosen?: AiProvider): AiProvider[] {
  if (!chosen || !available.includes(chosen)) return [...available];
  return [chosen, ...available.filter((p) => p !== chosen)];
}

/** The last 4 characters, shown so an admin can tell which key is stored. */
export function keyHint(key: string): string {
  return `…${key.trim().slice(-4)}`;
}
