import OpenAI from "openai";
import { env } from "../../config/env.js";
import { ApiError } from "../../utils/ApiError.js";

// The only module that talks to the LLM provider. Everything above it (prompting,
// validation, normalisation) lives in ai.service.ts, and tests mock this file so
// the suite never makes a real (paid) request.
//
// Both providers are reached through the OpenAI SDK on Chat Completions: Gemini
// exposes an OpenAI-compatible endpoint (it does not support the Responses API).

interface ProviderConfig {
  apiKey: string | undefined;
  keyName: string;
  model: string;
  baseURL?: string;
  // Gemini's compatibility layer takes `max_tokens`; OpenAI prefers the newer name
  tokenParam: "max_tokens" | "max_completion_tokens";
}

const PROVIDERS: Record<typeof env.AI_PROVIDER, ProviderConfig> = {
  openai: {
    apiKey: env.OPENAI_API_KEY,
    keyName: "OPENAI_API_KEY",
    model: env.OPENAI_MODEL,
    tokenParam: "max_completion_tokens",
  },
  gemini: {
    apiKey: env.GEMINI_API_KEY,
    keyName: "GEMINI_API_KEY",
    model: env.GEMINI_MODEL,
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
    tokenParam: "max_tokens",
  },
};

const provider = PROVIDERS[env.AI_PROVIDER];

const MAX_OUTPUT_TOKENS = 16000;

export const AI_UNAVAILABLE_MESSAGE =
  "The AI service is busy or unavailable right now. Please try again in a moment.";
export const AI_NOT_CONFIGURED_MESSAGE = `AI task generation isn't configured on this server. Ask an administrator to set ${provider.keyName}.`;
const AI_QUOTA_MESSAGE =
  "The AI service has reached its usage limit. Ask an administrator to check the provider's billing or quota.";

// provider error codes that mean "out of credit", not "slow down"
const QUOTA_CODES = new Set(["insufficient_quota", "credit_balance_exhausted"]);

let client: OpenAI | null = null;

function getClient(): OpenAI {
  if (!provider.apiKey) {
    throw new ApiError(503, AI_NOT_CONFIGURED_MESSAGE);
  }
  client ??= new OpenAI({
    apiKey: provider.apiKey,
    baseURL: provider.baseURL,
    timeout: env.AI_REQUEST_TIMEOUT_MS,
    // one retry on 429/5xx/connection errors; a second would blow the request budget
    maxRetries: 1,
  });
  return client;
}

export const isAiConfigured = () => Boolean(provider.apiKey);

export interface StructuredRequest {
  // stable across calls so the prefix can be cached by the provider
  system: string;
  user: string;
  // JSON Schema the model's output is constrained to (strict structured outputs)
  schema: Record<string, unknown>;
  // schema name sent to the API, and used in logs
  operation: string;
}

// technical details for the server log; never the prompt text or the key
function logFailure(operation: string, detail: Record<string, unknown>) {
  if (env.NODE_ENV === "test") return;
  console.error(`[ai] ${operation} failed`, {
    provider: env.AI_PROVIDER,
    model: provider.model,
    ...detail,
  });
}

// SDK errors → ApiError with a message that is safe to show to the user.
// Most specific first: the timeout class extends the connection class.
function toApiError(error: unknown, operation: string): ApiError {
  if (error instanceof ApiError) return error;

  if (error instanceof OpenAI.APIConnectionTimeoutError) {
    logFailure(operation, { reason: "timeout" });
    return new ApiError(
      504,
      "The AI took too long to respond. Try again, or shorten the requirement."
    );
  }
  if (error instanceof OpenAI.APIConnectionError) {
    logFailure(operation, { reason: "connection", message: error.message });
    return new ApiError(503, AI_UNAVAILABLE_MESSAGE);
  }
  if (
    error instanceof OpenAI.AuthenticationError ||
    error instanceof OpenAI.PermissionDeniedError
  ) {
    logFailure(operation, {
      reason: "credentials",
      status: error.status,
      requestId: error.requestID,
    });
    return new ApiError(503, AI_NOT_CONFIGURED_MESSAGE);
  }
  if (error instanceof OpenAI.RateLimitError) {
    const quota = QUOTA_CODES.has(String(error.code));
    logFailure(operation, {
      reason: quota ? "quota_exhausted" : "rate_limited",
      code: error.code,
      requestId: error.requestID,
    });
    return new ApiError(503, quota ? AI_QUOTA_MESSAGE : AI_UNAVAILABLE_MESSAGE);
  }
  if (
    error instanceof OpenAI.BadRequestError ||
    error instanceof OpenAI.NotFoundError
  ) {
    // our request was rejected (schema, unknown model, invalid Gemini key, …):
    // an upstream/config problem
    logFailure(operation, {
      reason: "bad_request",
      status: error.status,
      requestId: error.requestID,
      message: error.message,
    });
    return new ApiError(
      502,
      "The AI service rejected the request. Please try again later."
    );
  }
  if (error instanceof OpenAI.APIError) {
    // 5xx and anything else the API returns
    logFailure(operation, {
      reason: "api_error",
      status: error.status,
      requestId: error.requestID,
    });
    return new ApiError(503, AI_UNAVAILABLE_MESSAGE);
  }

  logFailure(operation, {
    reason: "unexpected",
    message: error instanceof Error ? error.message : String(error),
  });
  return new ApiError(502, "Something went wrong while generating tasks.");
}

const DECLINED_MESSAGE =
  "The AI declined to break down this requirement. Try rephrasing it.";

// One request whose output is constrained to `schema`. Returns the raw JSON text;
// the caller parses and validates it (never trust the model's output shape).
export async function generateStructured(
  request: StructuredRequest
): Promise<string> {
  const ai = getClient();

  let completion: OpenAI.Chat.Completions.ChatCompletion;
  try {
    completion = await ai.chat.completions.create({
      model: provider.model,
      messages: [
        { role: "system", content: request.system },
        { role: "user", content: request.user },
      ],
      [provider.tokenParam]: MAX_OUTPUT_TOKENS,
      response_format: {
        type: "json_schema",
        json_schema: {
          name: request.operation.replace(/[^a-zA-Z0-9_-]/g, "_"),
          schema: request.schema,
          strict: true,
        },
      },
    });
  } catch (error) {
    throw toApiError(error, request.operation);
  }

  const choice = completion.choices[0];

  // a safety refusal comes back in `refusal` instead of the content
  if (choice?.message.refusal) {
    logFailure(request.operation, { reason: "refusal" });
    throw new ApiError(422, DECLINED_MESSAGE);
  }
  if (choice?.finish_reason === "content_filter") {
    logFailure(request.operation, { reason: "content_filter" });
    throw new ApiError(422, DECLINED_MESSAGE);
  }
  if (choice?.finish_reason === "length") {
    logFailure(request.operation, { reason: "truncated" });
    throw new ApiError(
      502,
      "The AI response was cut off. Try a smaller or more focused requirement."
    );
  }

  const text = choice?.message.content;
  if (!text?.trim()) {
    logFailure(request.operation, {
      reason: "empty_output",
      finishReason: choice?.finish_reason,
    });
    throw new ApiError(
      502,
      "The AI returned an empty response. Please try again."
    );
  }
  return text;
}
