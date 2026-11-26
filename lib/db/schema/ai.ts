// A clinic's own AI service keys (Settings › AI services). One row per clinic,
// created on first save. The keys are encrypted in the application
// (lib/encrypted-fields.ts), so the database and its backups hold only
// ciphertext; row-level security keeps each clinic to its own row.
import { check, uuid, varchar } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { appSchema, updatedAt } from "./_shared";
import { clinics } from "./platform";
import { encryptedText } from "./_encrypted";

export const aiConfig = appSchema.table(
  "ai_config",
  {
    clinicId: uuid("clinic_id")
      .primaryKey()
      .references(() => clinics.id, { onDelete: "restrict" }),
    openaiKey: encryptedText("ai_config", "openai_key"),
    /** The key's last characters, so an admin can tell which key is stored. */
    openaiKeyHint: varchar("openai_key_hint", { length: 8 }),
    openaiModel: varchar("openai_model", { length: 80 }),
    geminiKey: encryptedText("ai_config", "gemini_key"),
    geminiKeyHint: varchar("gemini_key_hint", { length: 8 }),
    geminiModel: varchar("gemini_model", { length: 80 }),
    /** Offered first; each person can choose the other, remembered in their browser. */
    defaultProvider: varchar("default_provider", { length: 10 }).notNull().default("openai"),
    updatedBy: uuid("updated_by"),
    updatedAt: updatedAt(),
  },
  (t) => [check("ai_config_default_provider_check", sql`${t.defaultProvider} IN ('openai', 'gemini')`)],
);
