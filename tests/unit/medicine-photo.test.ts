// The photo reader with a clinic's own OpenAI and Gemini keys, against a mocked
// network: what each API is sent, how its answer is read, and falling back to
// the other one.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { geminiText, readMedicinePhoto } from "@/features/pharmacy/medicine-photo.service";
import { connectedProviders, keyHint, NO_AI, providerOrder, type AiCredentials } from "@/features/ai/ai-rules";

const IMAGE = { mime: "image/jpeg", base64: "QUJD" };
const ANSWER = JSON.stringify({
  rows: [{ name: "DOLO 650 TAB", generic_name: "Paracetamol", strength: null, form: "tablet", manufacturer: null, units_per_pack: "15's", mrp_per_pack: "33.60", cost_per_pack: "24.10", gst_percent: "12", hsn: null, batch_no: "DL0091", expiry: "05/27", quantity: "10" }],
  notes: "Quantity includes 1 free strip.",
});

const openaiOk = () => new Response(JSON.stringify({ output: [{ type: "message", content: [{ type: "output_text", text: ANSWER }] }] }), { status: 200 });
const geminiOk = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: ANSWER }] } }] }), { status: 200 });
const failing = (status: number) => new Response(JSON.stringify({ error: { message: "nope" } }), { status });

const clinic = (keys: AiCredentials["keys"], extra: Partial<AiCredentials> = {}): AiCredentials => ({ keys, models: {}, defaultProvider: "openai", ...extra });
const BOTH = clinic({ openai: "o", gemini: "g" });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const calledUrls = () => fetchMock.mock.calls.map((c) => String(c[0]));

describe("which AI reads the photo", () => {
  it("offers the providers the clinic has a key for, its default first", () => {
    expect(connectedProviders({}, "openai")).toEqual([]);
    expect(connectedProviders({ gemini: "g" }, "openai")).toEqual(["gemini"]);
    expect(connectedProviders({ openai: "o", gemini: "g" }, "openai")).toEqual(["openai", "gemini"]);
    expect(connectedProviders({ openai: true, gemini: true }, "gemini")).toEqual(["gemini", "openai"]);
    expect(connectedProviders({ openai: false, gemini: true }, "openai")).toEqual(["gemini"]);
  });

  it("tries the person's choice first, then the other one; ignores a choice without a key", () => {
    expect(providerOrder(["openai", "gemini"], "gemini")).toEqual(["gemini", "openai"]);
    expect(providerOrder(["openai", "gemini"])).toEqual(["openai", "gemini"]);
    expect(providerOrder(["gemini"], "openai")).toEqual(["gemini"]);
  });

  it("shows only the last 4 characters of a key", () => {
    expect(keyHint(" sk-proj-abcdefghijklmnop1234 ")).toBe("…1234");
  });
});

describe("Gemini", () => {
  it("is sent the image inline with a JSON schema, using the clinic's key, and its answer becomes rows", async () => {
    fetchMock.mockResolvedValueOnce(geminiOk());
    const reading = await readMedicinePhoto(clinic({ gemini: "clinic-gemini-key" }), IMAGE, "gemini");

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent");
    expect(init.headers["x-goog-api-key"]).toBe("clinic-gemini-key");
    const body = JSON.parse(init.body);
    expect(body.contents[0].parts[1]).toEqual({ inline_data: { mime_type: "image/jpeg", data: "QUJD" } });
    expect(body.generationConfig).toMatchObject({ responseMimeType: "application/json", temperature: 0 });
    expect(body.generationConfig.responseSchema.properties.rows.items.required).toContain("batch_no");

    expect(reading).toMatchObject({ provider: "gemini", fellBackFrom: null, notes: "Quantity includes 1 free strip." });
    expect(reading.rows[0]).toMatchObject({ name: "DOLO 650 TAB", packSize: "15", packPrice: "33.60", packCost: "24.10", batchNo: "DL0091", quantity: "10" });
  });

  it("uses the clinic's model when it set one", async () => {
    fetchMock.mockResolvedValueOnce(geminiOk());
    await readMedicinePhoto(clinic({ gemini: "k" }, { models: { gemini: "gemini-2.5-pro" } }), IMAGE);
    expect(calledUrls()[0]).toContain("/models/gemini-2.5-pro:generateContent");
  });

  it("reads the text of the first candidate, and nothing from a blocked answer", () => {
    expect(geminiText({ candidates: [{ content: { parts: [{ text: '{"rows":' }, { text: "[]}" }] } }] })).toBe('{"rows":[]}');
    expect(geminiText({ promptFeedback: { blockReason: "SAFETY" } })).toBeNull();
    expect(geminiText(null)).toBeNull();
  });
});

describe("OpenAI", () => {
  it("is sent the image with a strict schema and store: false, using the clinic's key and model", async () => {
    fetchMock.mockResolvedValueOnce(openaiOk());
    const reading = await readMedicinePhoto(clinic({ openai: "clinic-openai-key" }, { models: { openai: "gpt-5" } }), IMAGE, "openai");
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://api.openai.com/v1/responses");
    expect(init.headers.Authorization).toBe("Bearer clinic-openai-key");
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ model: "gpt-5", store: false, text: { format: { type: "json_schema", strict: true } } });
    expect(body.input[0].content[1].image_url).toBe("data:image/jpeg;base64,QUJD");
    expect(reading).toMatchObject({ provider: "openai", fellBackFrom: null });
  });

  it("starts with the clinic's default when the person has not chosen", async () => {
    fetchMock.mockResolvedValueOnce(geminiOk());
    await readMedicinePhoto({ ...BOTH, defaultProvider: "gemini" }, IMAGE);
    expect(calledUrls()[0]).toContain("generativelanguage.googleapis.com");
  });
});

describe("falling back", () => {
  it("reads with the other AI when the chosen one is busy, and says so", async () => {
    fetchMock.mockResolvedValueOnce(failing(429)).mockResolvedValueOnce(geminiOk());
    const reading = await readMedicinePhoto(BOTH, IMAGE, "openai");
    expect(calledUrls()).toEqual(["https://api.openai.com/v1/responses", expect.stringContaining("generativelanguage.googleapis.com")]);
    expect(reading).toMatchObject({ provider: "gemini", fellBackFrom: "openai" });
    expect(reading.rows).toHaveLength(1);
  });

  it("falls back on a network error or an unreadable answer too", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValueOnce(openaiOk());
    expect(await readMedicinePhoto(BOTH, IMAGE, "gemini")).toMatchObject({ provider: "openai", fellBackFrom: "gemini" });

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "not json" }] } }] }))).mockResolvedValueOnce(openaiOk());
    expect(await readMedicinePhoto(BOTH, IMAGE, "gemini")).toMatchObject({ provider: "openai", fellBackFrom: "gemini" });
  });

  it("explains each failure when both fail, and tells the person what to do", async () => {
    fetchMock.mockResolvedValueOnce(failing(401)).mockResolvedValueOnce(failing(500));
    await expect(readMedicinePhoto(BOTH, IMAGE, "openai")).rejects.toThrow(/OpenAI refused the clinic's API key.*Settings › AI services.*Gemini could not read the photo.*use a CSV file/);
  });

  it("refuses when the clinic has connected no AI", async () => {
    await expect(readMedicinePhoto(NO_AI, IMAGE)).rejects.toThrow(/not set up for this clinic/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
