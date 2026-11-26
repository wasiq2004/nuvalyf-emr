import "server-only";

// Reads medicine rows from a photo or screenshot (a supplier bill, a stock
// list, a screen of the old software) with an AI vision model: OpenAI or
// Google Gemini, using the clinic's own keys (Settings › AI services). With
// both, the person picks one (remembered in their browser; the clinic's
// default comes first), and if it fails (down, out of credit, rate limited)
// the other reads the photo.
//
// The result is only a draft: it goes to the review table, where the person
// checks every cell before anything is saved. Medicine lists and supplier bills
// carry no patient data; the page asks people not to upload anything that
// does. OpenAI requests are sent with store: false.
import { AppError } from "@/lib/errors";
import { connectedProviders, DEFAULT_MODEL, PROVIDER_NAME, providerOrder, type AiCredentials, type AiProvider } from "@/features/ai/ai-rules";
import { PHOTO_FIELDS, rowsFromPhoto, type ReviewRow } from "./medicine-upload-rules";

export const PHOTO_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 60_000;


const INSTRUCTIONS = `You read pharmacy documents from India: supplier invoices (purchase bills), stock lists and screenshots of pharmacy software.
Return one row per medicine line in the image, in the order shown. Copy values exactly as printed. Never guess or invent a value: use null when a column is missing, cut off or unreadable.
- name: the product name as printed, with its strength if printed together (e.g. "DOLO 650 TAB").
- generic_name: the composition or salt, only if printed.
- strength, form (tablet, capsule, syrup, injection, cream, drops...), manufacturer: only if printed.
- units_per_pack: units in one pack or strip, from the pack column (e.g. "10's" or "1x15" gives 10 or 15).
- mrp_per_pack: the MRP of one pack. cost_per_pack: the rate (PTR / purchase rate) of one pack.
- gst_percent: the GST rate as a number (e.g. 12). hsn: the HSN code.
- batch_no: exactly as printed, keeping leading zeros. expiry: as printed (e.g. 05/27 or 05/2027).
- quantity: on a bill, packs billed plus free packs; on a stock list, the stock shown.
Ignore totals, taxes summaries, headers and footers. In notes, say in one or two short sentences anything the reader must check (unclear digits, free quantities added, rows cut off). If the image has no medicine lines, return no rows and say so in notes.`;

const FIELDS = Object.keys(PHOTO_FIELDS);

/** A provider failure worth trying the other provider for, with what to tell the person. */
class ProviderError extends Error {
  constructor(public provider: AiProvider, message: string) {
    super(message);
  }
}

type Image = { mime: string; base64: string };
/** One provider's key and model, for one request. */
type Connection = { key: string; model: string };

async function post(provider: AiProvider, url: string, headers: Record<string, string>, body: unknown): Promise<unknown> {
  const name = PROVIDER_NAME[provider];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(url, { method: "POST", signal: controller.signal, headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw new ProviderError(provider, `${name} took too long to read the photo.`);
    throw new ProviderError(provider, `Could not reach ${name}.`);
  } finally {
    clearTimeout(timer);
  }
  const json = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
  if (!response.ok) {
    console.error(`[medicine-photo] ${name} error`, response.status, json.error?.message ?? "");
    if (response.status === 401 || response.status === 403) throw new ProviderError(provider, `${name} refused the clinic's API key. Ask your Clinic Admin to check it in Settings › AI services.`);
    if (response.status === 429) throw new ProviderError(provider, `${name} is busy or out of credit.`);
    throw new ProviderError(provider, `${name} could not read the photo.`);
  }
  return json;
}

// --- OpenAI (Responses API, strict JSON schema) ---------------------------------

const OPENAI_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["rows", "notes"],
  properties: {
    rows: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: FIELDS,
        properties: Object.fromEntries(FIELDS.map((f) => [f, f === "name" ? { type: "string" } : { type: ["string", "null"] }])),
      },
    },
    notes: { type: "string" },
  },
};

async function readWithOpenAI(image: Image, { key, model }: Connection): Promise<string> {
  const body = (await post(
    "openai",
    "https://api.openai.com/v1/responses",
    { Authorization: `Bearer ${key}` },
    {
      model,
      store: false,
      instructions: INSTRUCTIONS,
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: "Read every medicine line in this image." },
            { type: "input_image", image_url: `data:${image.mime};base64,${image.base64}`, detail: "high" },
          ],
        },
      ],
      text: { format: { type: "json_schema", name: "medicine_rows", strict: true, schema: OPENAI_SCHEMA } },
    },
  )) as { output?: { content?: { type: string; text?: string }[] }[] };
  const text = body.output?.flatMap((item) => item.content ?? []).find((part) => part.type === "output_text")?.text;
  if (!text) throw new ProviderError("openai", "OpenAI returned no answer for the photo.");
  return text;
}

// --- Gemini (generateContent, JSON response schema) -----------------------------

const GEMINI_SCHEMA = {
  type: "OBJECT",
  required: ["rows", "notes"],
  properties: {
    rows: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        required: FIELDS,
        propertyOrdering: FIELDS,
        properties: Object.fromEntries(FIELDS.map((f) => [f, f === "name" ? { type: "STRING" } : { type: "STRING", nullable: true }])),
      },
    },
    notes: { type: "STRING" },
  },
};

/** The JSON text Gemini returned, or null (blocked, empty). */
export function geminiText(body: unknown): string | null {
  const candidates = (body as { candidates?: { content?: { parts?: { text?: string }[] } }[] })?.candidates;
  const text = candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("");
  return text ? text : null;
}

async function readWithGemini(image: Image, { key, model }: Connection): Promise<string> {
  const body = await post(
    "gemini",
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    { "x-goog-api-key": key },
    {
      systemInstruction: { parts: [{ text: INSTRUCTIONS }] },
      contents: [{ role: "user", parts: [{ text: "Read every medicine line in this image." }, { inline_data: { mime_type: image.mime, data: image.base64 } }] }],
      generationConfig: { responseMimeType: "application/json", responseSchema: GEMINI_SCHEMA, temperature: 0 },
    },
  );
  const text = geminiText(body);
  if (!text) throw new ProviderError("gemini", "Gemini returned no answer for the photo.");
  return text;
}

const READERS: Record<AiProvider, (image: Image, connection: Connection) => Promise<string>> = { openai: readWithOpenAI, gemini: readWithGemini };

export type PhotoReading = { rows: ReviewRow[]; notes: string; provider: AiProvider; fellBackFrom: AiProvider | null };

/** A draft of the rows in the image, for the person to review, read with the clinic's own keys. */
export async function readMedicinePhoto(credentials: AiCredentials, image: Image, chosen?: AiProvider): Promise<PhotoReading> {
  const order = providerOrder(connectedProviders(credentials.keys, credentials.defaultProvider), chosen);
  if (order.length === 0) throw new AppError("Reading photos is not set up for this clinic. A Clinic Admin can add an OpenAI or Gemini key in Settings › AI services.");

  const failures: ProviderError[] = [];
  for (const provider of order) {
    try {
      const text = await READERS[provider](image, { key: credentials.keys[provider]!, model: credentials.models[provider] || DEFAULT_MODEL[provider] });
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new ProviderError(provider, `${PROVIDER_NAME[provider]} returned an answer that could not be read.`);
      }
      const notes = parsed && typeof parsed === "object" && typeof (parsed as { notes?: unknown }).notes === "string" ? (parsed as { notes: string }).notes.slice(0, 500) : "";
      return { rows: rowsFromPhoto(parsed), notes, provider, fellBackFrom: failures[0]?.provider ?? null };
    } catch (error) {
      if (!(error instanceof ProviderError)) throw error;
      failures.push(error);
    }
  }
  // Every provider failed: say what each said.
  throw new AppError(`${failures.map((f) => f.message).join(" ")} Try again in a minute, or use a CSV file.`);
}
