// Each clinic's own AI keys: stored encrypted, never handed back, kept when the
// field is left blank, removable, and invisible to every other clinic.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerSql } from "./test-db";
import { createTestClinic } from "./fixtures";
import { withClinic } from "@/lib/db";
import { aiConfig } from "@/lib/db/schema";
import { isEncryptedText } from "@/lib/crypto-core";
import { aiCredentials, getAiSettings, saveAiSettings } from "@/features/ai/ai-config.service";

const owner = ownerSql();
type Clinic = Awaited<ReturnType<typeof createTestClinic>> & { adminId: string };
let a: Clinic;
let b: Clinic;

async function clinicWithAdmin(label: string): Promise<Clinic> {
  const clinic = await createTestClinic(label);
  const [admin] = await owner`select id from app.users where clinic_id = ${clinic.clinicId}`;
  return { ...clinic, adminId: admin.id };
}
const as = <T,>(c: Clinic, fn: Parameters<typeof withClinic<T>>[1]) => withClinic({ clinicId: c.clinicId, userId: c.adminId }, fn);
const base = { removeOpenaiKey: false, removeGeminiKey: false, defaultProvider: "openai" as const };

const OPENAI_A = "sk-proj-clinicA-0000000000000000AAAA";
const GEMINI_A = "AIzaSy-clinicA-000000000000000GGGG";
const GEMINI_B = "AIzaSy-clinicB-000000000000000BBBB";

beforeAll(async () => {
  a = await clinicWithAdmin("ai-a");
  b = await clinicWithAdmin("ai-b");
});
afterAll(() => owner.end());

describe("a clinic's own AI keys", () => {
  it("starts with nothing connected", async () => {
    const settings = await as(a, (tx) => getAiSettings(tx, a.clinicId));
    expect(settings).toMatchObject({ hasKey: { openai: false, gemini: false }, connected: [], defaultProvider: "openai" });
  });

  it("stores the keys encrypted, shows only their last 4 characters, and decrypts them for a request", async () => {
    const changes = await as(a, (tx) => saveAiSettings(tx, a.clinicId, { ...base, openaiKey: OPENAI_A, geminiKey: GEMINI_A, geminiModel: "gemini-2.5-pro", defaultProvider: "gemini" }, a.adminId));
    expect(changes).toEqual({ openai: "set", gemini: "set" });

    const [raw] = await owner`select openai_key, gemini_key, openai_key_hint, gemini_key_hint from app.ai_config where clinic_id = ${a.clinicId}`;
    expect(isEncryptedText(raw.openai_key)).toBe(true);
    expect(isEncryptedText(raw.gemini_key)).toBe(true);
    expect(JSON.stringify(raw)).not.toContain("clinicA");
    expect(raw).toMatchObject({ openai_key_hint: "…AAAA", gemini_key_hint: "…GGGG" });

    const settings = await as(a, (tx) => getAiSettings(tx, a.clinicId));
    expect(settings).toMatchObject({ hasKey: { openai: true, gemini: true }, keyHint: { openai: "…AAAA", gemini: "…GGGG" }, connected: ["gemini", "openai"] });
    expect(JSON.stringify(settings)).not.toContain("clinicA");

    expect(await as(a, (tx) => aiCredentials(tx, a.clinicId))).toEqual({
      keys: { openai: OPENAI_A, gemini: GEMINI_A },
      models: { openai: undefined, gemini: "gemini-2.5-pro" },
      defaultProvider: "gemini",
    });
  });

  it("keeps a stored key when the field is left blank, and removes one only when asked", async () => {
    expect(await as(a, (tx) => saveAiSettings(tx, a.clinicId, base, a.adminId))).toEqual({});
    expect((await as(a, (tx) => aiCredentials(tx, a.clinicId))).keys).toEqual({ openai: OPENAI_A, gemini: GEMINI_A });

    expect(await as(a, (tx) => saveAiSettings(tx, a.clinicId, { ...base, removeOpenaiKey: true }, a.adminId))).toEqual({ openai: "removed" });
    const settings = await as(a, (tx) => getAiSettings(tx, a.clinicId));
    expect(settings).toMatchObject({ hasKey: { openai: false, gemini: true }, keyHint: { openai: null }, connected: ["gemini"] });
  });

  it("is invisible to another clinic, which uses only its own key", async () => {
    await as(b, (tx) => saveAiSettings(tx, b.clinicId, { ...base, geminiKey: GEMINI_B }, b.adminId));

    // Clinic B asking for clinic A's row gets nothing (row-level security).
    const peek = await as(b, (tx) => tx.select().from(aiConfig));
    expect(peek.map((r) => r.clinicId)).toEqual([b.clinicId]);
    expect((await as(b, (tx) => aiCredentials(tx, a.clinicId))).keys).toEqual({});
    expect((await as(b, (tx) => aiCredentials(tx, b.clinicId))).keys).toEqual({ gemini: GEMINI_B });
    expect((await as(a, (tx) => aiCredentials(tx, a.clinicId))).keys).toEqual({ gemini: GEMINI_A });

    // Nor can it write clinic A's settings.
    await expect(as(b, (tx) => saveAiSettings(tx, a.clinicId, { ...base, geminiKey: GEMINI_B }, b.adminId))).rejects.toThrow();
    expect((await as(a, (tx) => aiCredentials(tx, a.clinicId))).keys).toEqual({ gemini: GEMINI_A });
  });
});
