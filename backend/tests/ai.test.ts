import { beforeEach, describe, expect, it, vi } from "vitest";
import { TaskBreakdownModel } from "../src/models/taskBreakdown.model.js";
import { ApiError } from "../src/utils/ApiError.js";
import { createClient, VALID_USER } from "./helpers/client.js";
import { useTestDatabase } from "./helpers/db.js";

// The LLM client is the only module that reaches the network; it's mocked so
// the suite never makes a real (paid) request.
const generateStructured = vi.hoisted(() => vi.fn());
vi.mock("../src/services/ai/llm.client.js", () => ({
  generateStructured,
  isAiConfigured: () => true,
}));

useTestDatabase();

const REQUIREMENT =
  "Build a user authentication system with signup, login, JWT authentication, password hashing, and protected routes.";

const aiTask = (overrides: Record<string, unknown> = {}) => ({
  title: "Create user model",
  description: "Create a Mongoose schema to store user information.",
  priority: "high",
  estimatedHours: 2,
  acceptanceCriteria: ["Email must be unique", "Password is stored as a hash"],
  ...overrides,
});

const aiReply = (body: unknown) => JSON.stringify(body);

async function signedIn(email = "ada@example.com") {
  const client = createClient();
  const res = await client.post("/auth/signup", { ...VALID_USER, email });
  expect(res.status).toBe(201);
  return client;
}

beforeEach(() => {
  generateStructured.mockReset();
});

describe("POST /ai/generate-tasks", () => {
  it("returns a validated, normalised breakdown without saving anything", async () => {
    generateStructured.mockResolvedValueOnce(
      aiReply({
        title: "  User Authentication System ",
        tasks: [
          aiTask({
            estimatedHours: 2.1,
            acceptanceCriteria: [
              " Email must be unique ",
              "",
              "email must be unique",
              "Hash passwords",
            ],
          }),
          aiTask({
            title: "Implement signup API",
            priority: "medium",
            estimatedHours: 3,
          }),
        ],
      })
    );
    const client = await signedIn();

    const res = await client.post("/ai/generate-tasks", {
      requirement: REQUIREMENT,
    });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      message: "Tasks generated successfully",
      data: { title: "User Authentication System" },
    });
    const [first, second] = res.body.data.tasks;
    expect(first).toEqual({
      title: "Create user model",
      description: "Create a Mongoose schema to store user information.",
      priority: "high",
      estimatedHours: 2, // rounded to a quarter hour
      acceptanceCriteria: ["Email must be unique", "Hash passwords"], // trimmed, deduped, blanks dropped
      status: "todo",
    });
    expect(second).toMatchObject({ priority: "medium", status: "todo" });

    // the requirement is passed to the model wrapped as data, with a JSON schema
    const request = generateStructured.mock.calls[0][0];
    expect(request.user).toContain(
      `<requirement>\n${REQUIREMENT}\n</requirement>`
    );
    expect(request.schema).toMatchObject({
      type: "object",
      additionalProperties: false,
    });
    expect(request.schema).not.toHaveProperty("$schema");

    // generated tasks are a draft: nothing is persisted until the user saves
    expect(await TaskBreakdownModel.countDocuments()).toBe(0);
  });

  it("requires a signed-in user", async () => {
    const res = await createClient().post("/ai/generate-tasks", {
      requirement: REQUIREMENT,
    });
    expect(res.status).toBe(401);
    expect(generateStructured).not.toHaveBeenCalled();
  });

  it.each([
    ["missing", {}],
    ["empty", { requirement: "   " }],
    ["too short", { requirement: "auth" }],
    ["too long", { requirement: "x".repeat(4001) }],
    ["not text", { requirement: 42 }],
    ["unknown fields", { requirement: REQUIREMENT, model: "other" }],
  ])("rejects a %s requirement before calling the AI", async (_label, body) => {
    const client = await signedIn();
    const res = await client.post("/ai/generate-tasks", body);
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(generateStructured).not.toHaveBeenCalled();
  });

  it("answers 502 when the AI returns malformed JSON", async () => {
    generateStructured.mockResolvedValueOnce('{"title": "Auth", "tasks": [');
    const client = await signedIn();
    const res = await client.post("/ai/generate-tasks", {
      requirement: REQUIREMENT,
    });
    expect(res.status).toBe(502);
    expect(res.body.message).toMatch(/malformed/i);
  });

  it.each([
    [
      "an invalid priority",
      { title: "Auth", tasks: [aiTask({ priority: "urgent" })] },
    ],
    ["no tasks", { title: "Auth", tasks: [] }],
    [
      "too many tasks",
      { title: "Auth", tasks: Array.from({ length: 21 }, () => aiTask()) },
    ],
    [
      "an empty task title",
      { title: "Auth", tasks: [aiTask({ title: "  " })] },
    ],
    [
      "a negative estimate",
      { title: "Auth", tasks: [aiTask({ estimatedHours: -1 })] },
    ],
    [
      "an absurd estimate",
      { title: "Auth", tasks: [aiTask({ estimatedHours: 500 })] },
    ],
    [
      "no acceptance criteria",
      { title: "Auth", tasks: [aiTask({ acceptanceCriteria: [] })] },
    ],
    ["a missing title", { tasks: [aiTask()] }],
    ["the wrong shape", ["not", "an", "object"]],
  ])("answers 502 when the AI response has %s", async (_label, body) => {
    generateStructured.mockResolvedValueOnce(aiReply(body));
    const client = await signedIn();
    const res = await client.post("/ai/generate-tasks", {
      requirement: REQUIREMENT,
    });
    expect(res.status).toBe(502);
    expect(res.body.message).toMatch(/validation/i);
    expect(res.body).not.toHaveProperty("data.tasks");
  });

  it.each([
    [503, "not configured"],
    [503, "busy or unavailable"],
    [504, "took too long"],
    [422, "declined"],
  ])(
    "passes a %i from the AI client through with a safe message",
    async (status, message) => {
      generateStructured.mockRejectedValueOnce(
        new ApiError(status, `The AI ${message}`)
      );
      const client = await signedIn();
      const res = await client.post("/ai/generate-tasks", {
        requirement: REQUIREMENT,
      });
      expect(res.status).toBe(status);
      expect(res.body).toMatchObject({
        success: false,
        message: `The AI ${message}`,
      });
      expect(res.body).not.toHaveProperty("stack");
    }
  );

  it("hides unexpected failures behind a generic 500", async () => {
    generateStructured.mockRejectedValueOnce(
      new Error("socket hang up: secret detail")
    );
    const client = await signedIn();
    const res = await client.post("/ai/generate-tasks", {
      requirement: REQUIREMENT,
    });
    expect(res.status).toBe(500);
    expect(res.body.message).toBe("Internal Server Error");
  });

  it("rate-limits generations per user", async () => {
    generateStructured.mockResolvedValue(
      aiReply({ title: "Auth", tasks: [aiTask()] })
    );
    const client = await signedIn();
    // AI_RATE_LIMIT_MAX defaults to 20 per window
    for (let i = 0; i < 20; i += 1) {
      const ok = await client.post("/ai/generate-tasks", {
        requirement: REQUIREMENT,
      });
      expect(ok.status).toBe(200);
    }
    const limited = await client.post("/ai/generate-tasks", {
      requirement: REQUIREMENT,
    });
    expect(limited.status).toBe(429);

    // another user has their own budget
    const other = await signedIn("grace@example.com");
    const res = await other.post("/ai/generate-tasks", {
      requirement: REQUIREMENT,
    });
    expect(res.status).toBe(200);
  });
});

describe("POST /ai/regenerate-task", () => {
  it("returns one validated task and tells the model what to avoid", async () => {
    generateStructured.mockResolvedValueOnce(
      aiReply({ task: aiTask({ title: "Create user schema with indexes" }) })
    );
    const client = await signedIn();

    const res = await client.post("/ai/regenerate-task", {
      requirement: REQUIREMENT,
      otherTaskTitles: ["Implement signup API", "Implement login API"],
      task: { title: "Create user model", description: "Schema" },
    });

    expect(res.status).toBe(200);
    expect(res.body.data.task).toMatchObject({
      title: "Create user schema with indexes",
      status: "todo",
    });
    const { user } = generateStructured.mock.calls[0][0];
    expect(user).toContain("- Implement signup API");
    expect(user).toContain("Title: Create user model");
    expect(await TaskBreakdownModel.countDocuments()).toBe(0);
  });

  it("answers 502 when the regenerated task is invalid", async () => {
    generateStructured.mockResolvedValueOnce(
      aiReply({ task: aiTask({ priority: "highest" }) })
    );
    const client = await signedIn();
    const res = await client.post("/ai/regenerate-task", {
      requirement: REQUIREMENT,
    });
    expect(res.status).toBe(502);
  });
});
