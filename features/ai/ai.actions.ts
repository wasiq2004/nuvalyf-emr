"use server";

import { z } from "zod";
import { clinicAction } from "@/lib/auth/actions";
import { checkbox } from "@/lib/validation";
import { AppError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { AI_PROVIDERS, PROVIDER_NAME } from "./ai-rules";
import { aiCredentials, checkAiKey, saveAiSettings } from "./ai-config.service";

// Pasted keys often carry a stray space or line break; anything else inside is a mistake.
const apiKey = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((v) => (v ? v : undefined))
  .refine((v) => v === undefined || /^[\x21-\x7e]{20,500}$/.test(v), "That does not look like an API key. Copy it again, without spaces.");

const modelName = z
  .string()
  .trim()
  .max(80)
  .optional()
  .transform((v) => (v ? v : undefined))
  .refine((v) => v === undefined || /^[A-Za-z0-9._:\-/]+$/.test(v), "Use the model name exactly as the provider writes it, e.g. gpt-5-mini");

export const saveAiSettingsAction = clinicAction(
  {
    name: "ai.saveSettings",
    permission: "settings:manage",
    module: "pharmacy",
    schema: z.object({
      openaiKey: apiKey,
      geminiKey: apiKey,
      removeOpenaiKey: checkbox,
      removeGeminiKey: checkbox,
      openaiModel: modelName,
      geminiModel: modelName,
      defaultProvider: z.enum(AI_PROVIDERS, { message: "Choose OpenAI or Gemini" }),
    }),
  },
  async ({ session, db, audit }, input) =>
    db(async (tx) => {
      const changes = await saveAiSettings(tx, session.clinicId, input, session.userId);
      // Never the key itself: only that it changed.
      await audit(tx, {
        action: "AI_SETTINGS_UPDATED",
        targetType: "ai_config",
        targetId: session.clinicId,
        details: { openaiKey: changes.openai ?? "unchanged", geminiKey: changes.gemini ?? "unchanged", defaultProvider: input.defaultProvider },
      });
    }),
);

/** Tries the stored key against the provider. Changes nothing. */
export const checkAiKeyAction = clinicAction(
  { name: "ai.checkKey", permission: "settings:manage", module: "pharmacy", schema: z.object({ provider: z.enum(AI_PROVIDERS) }) },
  async ({ session, db }, input) => {
    const key = await db(async (tx) => {
      const { allowed } = await rateLimit(tx, `ai-key-check:${session.clinicId}`, { limit: 30, windowMs: 60 * 60_000 });
      if (!allowed) throw new AppError("Too many checks in an hour. Try again later.");
      return (await aiCredentials(tx, session.clinicId)).keys[input.provider];
    });
    if (!key) throw new AppError(`Save a ${PROVIDER_NAME[input.provider]} key first.`);
    return checkAiKey(input.provider, key);
  },
);
