import { beforeEach, describe, expect, it, vi } from "vitest";

// Unit tests for the LLM wrapper: the real SDK error classes, with the network
// call replaced by a mock so nothing leaves the machine.
const create = vi.hoisted(() => vi.fn());
const clientOptions = vi.hoisted(() => vi.fn());

vi.mock("openai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("openai")>();
  class FakeOpenAI extends actual.default {
    constructor(options: ConstructorParameters<typeof actual.default>[0]) {
      super(options);
      clientOptions(options);
      (this as unknown as { chat: unknown }).chat = { completions: { create } };
    }
  }
  return { ...actual, default: FakeOpenAI };
});

const { default: OpenAI } = await import("openai");
const { generateStructured } = await import("../src/services/ai/llm.client.js");

const REQUEST = {
  operation: "generate-tasks",
  system: "system prompt",
  user: "<requirement>x</requirement>",
  schema: { type: "object" },
};

const completion = (
  message: Record<string, unknown> = {},
  finish_reason = "stop"
) => ({
  id: "chatcmpl_1",
  object: "chat.completion",
  choices: [
    {
      index: 0,
      finish_reason,
      message: {
        role: "assistant",
        content: '{"ok":true}',
        refusal: null,
        ...message,
      },
    },
  ],
});

const apiError = (status: number, code?: string) =>
  OpenAI.APIError.generate(
    status,
    { error: { message: "upstream", code } },
    "upstream",
    new Headers()
  );

beforeEach(() => {
  create.mockReset();
  clientOptions.mockReset();
});

describe("generateStructured", () => {
  it("sends a strict JSON-schema request and returns the JSON text", async () => {
    create.mockResolvedValueOnce(completion());
    await expect(generateStructured(REQUEST)).resolves.toBe('{"ok":true}');

    expect(create.mock.calls[0][0]).toMatchObject({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: "system prompt" },
        { role: "user", content: REQUEST.user },
      ],
      max_completion_tokens: 16000,
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "generate-tasks",
          schema: REQUEST.schema,
          strict: true,
        },
      },
    });
  });

  it.each([
    ["a refusal", completion({ content: null, refusal: "I can't." }), 422],
    ["a content-filtered answer", completion({}, "content_filter"), 422],
    ["a truncated answer", completion({}, "length"), 502],
    ["an empty answer", completion({ content: "" }), 502],
    ["no choices", { id: "x", object: "chat.completion", choices: [] }, 502],
  ])("maps %s to an API error", async (_label, value, status) => {
    create.mockResolvedValueOnce(value);
    await expect(generateStructured(REQUEST)).rejects.toMatchObject({
      statusCode: status,
    });
  });

  it.each([
    ["a timeout", () => new OpenAI.APIConnectionTimeoutError(), 504],
    [
      "a network failure",
      () => new OpenAI.APIConnectionError({ message: "ECONNRESET" }),
      503,
    ],
    ["a bad API key", () => apiError(401), 503],
    ["rate limiting", () => apiError(429), 503],
    ["an API outage", () => apiError(500), 503],
    ["a rejected request", () => apiError(400), 502],
    ["an unknown model", () => apiError(404), 502],
  ])("maps %s to a safe status", async (_label, makeError, status) => {
    create.mockRejectedValueOnce(makeError());
    const error = await generateStructured(REQUEST).catch((e: unknown) => e);
    expect(error).toMatchObject({ statusCode: status });
    // the message shown to users never contains upstream details
    expect((error as Error).message).not.toMatch(/upstream|ECONNRESET/);
  });
});

describe("an exhausted quota", () => {
  it.each(["insufficient_quota", "credit_balance_exhausted"])(
    "%s answers 503 with a billing message",
    async (code) => {
      create.mockRejectedValueOnce(apiError(429, code));
      await expect(generateStructured(REQUEST)).rejects.toMatchObject({
        statusCode: 503,
        message: expect.stringMatching(/usage limit/),
      });
    }
  );
});

describe("with the Gemini provider", () => {
  it("uses the OpenAI-compatible endpoint with the Gemini key and model", async () => {
    vi.resetModules();
    vi.stubEnv("AI_PROVIDER", "gemini");
    vi.stubEnv("GEMINI_API_KEY", "gemini-test-key");
    vi.stubEnv("GEMINI_MODEL", "gemini-test-model");
    try {
      const fresh = await import("../src/services/ai/llm.client.js");
      create.mockResolvedValueOnce(completion());
      await expect(fresh.generateStructured(REQUEST)).resolves.toBe(
        '{"ok":true}'
      );
      expect(clientOptions).toHaveBeenCalledWith(
        expect.objectContaining({
          apiKey: "gemini-test-key",
          baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
        })
      );
      const body = create.mock.calls[0][0];
      expect(body).toMatchObject({
        model: "gemini-test-model",
        max_tokens: 16000,
      });
      expect(body).not.toHaveProperty("max_completion_tokens");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("is picked automatically when only GEMINI_API_KEY is set", async () => {
    vi.resetModules();
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("GEMINI_API_KEY", "gemini-test-key");
    try {
      const { env } = await import("../src/config/env.js");
      expect(env.AI_PROVIDER).toBe("gemini");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("answers 503 naming GEMINI_API_KEY when the key is missing", async () => {
    vi.resetModules();
    vi.stubEnv("AI_PROVIDER", "gemini");
    vi.stubEnv("GEMINI_API_KEY", "");
    try {
      const fresh = await import("../src/services/ai/llm.client.js");
      expect(fresh.isAiConfigured()).toBe(false);
      await expect(fresh.generateStructured(REQUEST)).rejects.toMatchObject({
        statusCode: 503,
        message: expect.stringMatching(/GEMINI_API_KEY/),
      });
      expect(create).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("without OPENAI_API_KEY", () => {
  it("answers 503 without calling the API", async () => {
    vi.resetModules();
    vi.stubEnv("OPENAI_API_KEY", "");
    try {
      const fresh = await import("../src/services/ai/llm.client.js");
      expect(fresh.isAiConfigured()).toBe(false);
      await expect(fresh.generateStructured(REQUEST)).rejects.toMatchObject({
        statusCode: 503,
        message: expect.stringMatching(/OPENAI_API_KEY/),
      });
      expect(create).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
