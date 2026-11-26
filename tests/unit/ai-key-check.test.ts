// "Check key" on Settings › AI services, against a mocked network: it lists the
// account's models (free), and turns each answer into what the admin should do.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkAiKey } from "@/features/ai/ai-config.service";

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const answer = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

describe("checking a clinic's key", () => {
  it("asks OpenAI with the key as a bearer token", async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { data: [] }));
    expect(await checkAiKey("openai", "sk-test")).toEqual({ ok: true, detail: "OpenAI accepted the key." });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.openai.com/v1/models");
    expect(init.headers).toEqual({ Authorization: "Bearer sk-test" });
  });

  it("asks Gemini with the key in its header, never in the address", async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { models: [] }));
    expect((await checkAiKey("gemini", "AIza-test")).ok).toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).not.toContain("AIza-test");
    expect(init.headers).toEqual({ "x-goog-api-key": "AIza-test" });
  });

  it("says a key was refused: OpenAI 401, Gemini 400 API_KEY_INVALID", async () => {
    fetchMock.mockResolvedValueOnce(answer(401));
    expect(await checkAiKey("openai", "bad")).toMatchObject({ ok: false, detail: expect.stringMatching(/OpenAI refused the key/) });
    fetchMock.mockResolvedValueOnce(answer(400, { error: { status: "INVALID_ARGUMENT", message: "API key not valid. Please pass a valid API key." } }));
    expect(await checkAiKey("gemini", "bad")).toMatchObject({ ok: false, detail: expect.stringMatching(/Gemini refused the key/) });
  });

  it("tells a rate-limited account and an unreachable provider apart from a bad key", async () => {
    fetchMock.mockResolvedValueOnce(answer(429));
    expect((await checkAiKey("openai", "k")).detail).toMatch(/rate limited or out of credit/);
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect((await checkAiKey("gemini", "k")).detail).toMatch(/Could not reach Gemini/);
    fetchMock.mockResolvedValueOnce(answer(503));
    expect((await checkAiKey("gemini", "k")).detail).toMatch(/error \(503\)/);
  });
});
