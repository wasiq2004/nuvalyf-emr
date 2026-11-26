import "server-only";

// A clinic's own AI keys (Settings › AI services). Each clinic connects its own
// OpenAI and/or Gemini account and pays for its own use; nothing is shared
// between clinics. Keys are encrypted at rest (lib/db/schema/ai.ts), never
// sent back to the browser (only their last 4 characters), and decrypted only
// on the server, for the moment a request is made.
import { eq, sql } from "drizzle-orm";
import type { Tx } from "@/lib/db";
import { aiConfig } from "@/lib/db/schema";
import { AppError } from "@/lib/errors";
import { isEncryptionConfigured } from "@/lib/crypto";
import { AI_PROVIDERS, connectedProviders, keyHint, NO_AI, PROVIDER_NAME, type AiCredentials, type AiProvider } from "./ai-rules";

export type AiSettings = {
  hasKey: Record<AiProvider, boolean>;
  keyHint: Record<AiProvider, string | null>;
  model: Record<AiProvider, string | null>;
  defaultProvider: AiProvider;
  /** With a key, the default first. */
  connected: AiProvider[];
};

/** What the settings page and the screens that use AI may know: no keys. */
export async function getAiSettings(tx: Tx, clinicId: string): Promise<AiSettings> {
  const [row] = await tx
    .select({
      hasOpenai: sql<boolean>`${aiConfig.openaiKey} is not null`,
      hasGemini: sql<boolean>`${aiConfig.geminiKey} is not null`,
      openaiKeyHint: aiConfig.openaiKeyHint,
      geminiKeyHint: aiConfig.geminiKeyHint,
      openaiModel: aiConfig.openaiModel,
      geminiModel: aiConfig.geminiModel,
      defaultProvider: aiConfig.defaultProvider,
    })
    .from(aiConfig)
    .where(eq(aiConfig.clinicId, clinicId))
    .limit(1);
  const hasKey = { openai: Boolean(row?.hasOpenai), gemini: Boolean(row?.hasGemini) };
  const defaultProvider = (row?.defaultProvider as AiProvider | undefined) ?? "openai";
  return {
    hasKey,
    keyHint: { openai: row?.openaiKeyHint ?? null, gemini: row?.geminiKeyHint ?? null },
    model: { openai: row?.openaiModel ?? null, gemini: row?.geminiModel ?? null },
    defaultProvider,
    connected: connectedProviders(hasKey, defaultProvider),
  };
}

/** The clinic's keys, decrypted, for a request made now. */
export async function aiCredentials(tx: Tx, clinicId: string): Promise<AiCredentials> {
  const [row] = await tx.select().from(aiConfig).where(eq(aiConfig.clinicId, clinicId)).limit(1);
  if (!row) return NO_AI;
  const keys: AiCredentials["keys"] = {};
  if (row.openaiKey) keys.openai = row.openaiKey;
  if (row.geminiKey) keys.gemini = row.geminiKey;
  return {
    keys,
    models: { openai: row.openaiModel ?? undefined, gemini: row.geminiModel ?? undefined },
    defaultProvider: row.defaultProvider as AiProvider,
  };
}

export type AiSettingsInput = {
  /** Blank keeps the stored key. */
  openaiKey?: string;
  geminiKey?: string;
  removeOpenaiKey: boolean;
  removeGeminiKey: boolean;
  openaiModel?: string;
  geminiModel?: string;
  defaultProvider: AiProvider;
};

/** Saves the settings; says which keys were added, replaced or removed (for the audit). */
export async function saveAiSettings(tx: Tx, clinicId: string, input: AiSettingsInput, actorId: string) {
  if ((input.openaiKey || input.geminiKey) && !isEncryptionConfigured()) {
    throw new AppError("Keys cannot be stored: DATA_ENCRYPTION_KEY is not set on the server.");
  }
  const changes: Partial<Record<AiProvider, "set" | "removed">> = {};
  const values: Partial<typeof aiConfig.$inferInsert> = {
    openaiModel: input.openaiModel || null,
    geminiModel: input.geminiModel || null,
    defaultProvider: input.defaultProvider,
    updatedBy: actorId,
    updatedAt: new Date(),
  };
  const fields = { openai: ["openaiKey", "openaiKeyHint"], gemini: ["geminiKey", "geminiKeyHint"] } as const;
  for (const provider of AI_PROVIDERS) {
    const typed = provider === "openai" ? input.openaiKey : input.geminiKey;
    const remove = provider === "openai" ? input.removeOpenaiKey : input.removeGeminiKey;
    const [keyField, hintField] = fields[provider];
    if (typed) {
      values[keyField] = typed;
      values[hintField] = keyHint(typed);
      changes[provider] = "set";
    } else if (remove) {
      values[keyField] = null;
      values[hintField] = null;
      changes[provider] = "removed";
    }
  }
  await tx
    .insert(aiConfig)
    .values({ clinicId, ...values })
    .onConflictDoUpdate({ target: aiConfig.clinicId, set: values });
  return changes;
}

// ---------------------------------------------------------------------------
// Checking a stored key: lists the account's models, which costs nothing.
// ---------------------------------------------------------------------------

export type KeyCheck = { ok: boolean; detail: string };

export async function checkAiKey(provider: AiProvider, key: string): Promise<KeyCheck> {
  const name = PROVIDER_NAME[provider];
  const request: { url: string; headers: Record<string, string> } =
    provider === "openai"
      ? { url: "https://api.openai.com/v1/models", headers: { Authorization: `Bearer ${key}` } }
      : { url: "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", headers: { "x-goog-api-key": key } };
  let response: Response;
  try {
    response = await fetch(request.url, { headers: request.headers, signal: AbortSignal.timeout(15_000) });
  } catch {
    return { ok: false, detail: `Could not reach ${name}. Check the server's internet connection and try again.` };
  }
  if (response.ok) return { ok: true, detail: `${name} accepted the key.` };
  const body = (await response.json().catch(() => ({}))) as { error?: { message?: string; status?: string } };
  // Gemini answers a wrong key with 400 API_KEY_INVALID.
  const refused = response.status === 401 || response.status === 403 || (response.status === 400 && /api.?key/i.test(`${body.error?.status ?? ""} ${body.error?.message ?? ""}`));
  if (refused) return { ok: false, detail: `${name} refused the key. Copy it again from your ${name} account.` };
  if (response.status === 429) return { ok: false, detail: `${name} accepted the key but the account is rate limited or out of credit.` };
  return { ok: false, detail: `${name} answered with an error (${response.status}). Try again in a minute.` };
}
