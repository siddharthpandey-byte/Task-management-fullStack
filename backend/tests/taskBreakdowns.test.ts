import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { TaskModel } from "../src/models/task.model.js";
import { TaskBreakdownModel } from "../src/models/taskBreakdown.model.js";
import { UserModel } from "../src/models/user.model.js";
import { createClient, VALID_USER } from "./helpers/client.js";
import { useTestDatabase } from "./helpers/db.js";

useTestDatabase();

type Role = "admin" | "manager" | "member";

async function userWithRole(role: Role, email: string) {
  const client = createClient();
  const res = await client.post("/auth/signup", { ...VALID_USER, email });
  expect(res.status).toBe(201);
  if (role !== "member") await UserModel.updateOne({ email }, { role });
  return { client, id: res.body.data.user.id as string };
}

const task = (overrides: Record<string, unknown> = {}) => ({
  title: "Create user model",
  description: "Create a Mongoose schema to store user information.",
  priority: "high",
  estimatedHours: 2,
  acceptanceCriteria: ["Email must be unique", "Password is hashed"],
  status: "todo",
  ...overrides,
});

const breakdown = (overrides: Record<string, unknown> = {}) => ({
  draftId: randomUUID(),
  title: "User Authentication System",
  requirement: "Build user authentication with JWT",
  tasks: [
    task(),
    task({
      title: "Implement signup API",
      priority: "medium",
      estimatedHours: 3,
    }),
  ],
  ...overrides,
});

async function saved(
  client: ReturnType<typeof createClient>,
  body = breakdown()
) {
  const res = await client.post("/task-breakdowns", body);
  expect(res.status).toBe(201);
  return res.body.data.breakdown as {
    id: string;
    tasks: { id: string; title: string }[];
  };
}

describe("POST /task-breakdowns", () => {
  it("saves the approved breakdown for the signed-in user", async () => {
    const ada = await userWithRole("member", "ada@example.com");
    const res = await ada.client.post("/task-breakdowns", breakdown());

    expect(res.status).toBe(201);
    const { breakdown: created } = res.body.data;
    expect(created).toMatchObject({
      title: "User Authentication System",
      requirement: "Build user authentication with JWT",
      importedProject: null,
    });
    expect(created.tasks).toHaveLength(2);
    expect(created.tasks[0]).toMatchObject({ ...task(), taskKey: null });
    expect(created.tasks[0].id).toEqual(expect.any(String));
    expect(created).not.toHaveProperty("user");

    const stored = await TaskBreakdownModel.findById(created.id).lean();
    expect(String(stored!.user)).toBe(ada.id);
  });

  it("takes the owner from the session, never from the body", async () => {
    const ada = await userWithRole("member", "ada@example.com");
    const grace = await userWithRole("member", "grace@example.com");
    const res = await ada.client.post("/task-breakdowns", {
      ...breakdown(),
      user: grace.id,
    });
    expect(res.status).toBe(400);
    expect(await TaskBreakdownModel.countDocuments()).toBe(0);
  });

  it("returns the same record when the same draft is saved twice", async () => {
    const ada = await userWithRole("member", "ada@example.com");
    const body = breakdown();

    const [a, b] = await Promise.all([
      ada.client.post("/task-breakdowns", body),
      ada.client.post("/task-breakdowns", body),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(a.body.data.breakdown.id).toBe(b.body.data.breakdown.id);
    expect(await TaskBreakdownModel.countDocuments()).toBe(1);
  });

  it.each([
    ["no tasks", { tasks: [] }, "Add at least one task before saving"],
    [
      "more than 20 tasks",
      { tasks: Array.from({ length: 21 }, () => task()) },
      "at most 20 tasks",
    ],
    [
      "a task without a title",
      { tasks: [task({ title: " " })] },
      "Task title is required",
    ],
    [
      "a task without a description",
      { tasks: [task({ description: "" })] },
      "Task description is required",
    ],
    [
      "an unknown priority",
      { tasks: [task({ priority: "urgent" })] },
      "Priority must be one of",
    ],
    [
      "an unknown status",
      { tasks: [task({ status: "blocked" })] },
      "Status must be one of",
    ],
    ["zero hours", { tasks: [task({ estimatedHours: 0 })] }, "at least 0.25"],
    ["too many hours", { tasks: [task({ estimatedHours: 81 })] }, "at most 80"],
    [
      "an empty criterion",
      { tasks: [task({ acceptanceCriteria: ["ok", " "] })] },
      "Acceptance criterion is required",
    ],
    ["a mass-assigned task key", { tasks: [task({ taskKey: "WEB-1" })] }, ""],
    ["an empty title", { title: "" }, "Title is required"],
    ["a missing draft id", { draftId: undefined }, "Draft id is invalid"],
  ])("rejects %s", async (_label, overrides, message) => {
    const ada = await userWithRole("member", "ada@example.com");
    const res = await ada.client.post("/task-breakdowns", breakdown(overrides));
    expect(res.status).toBe(400);
    expect(res.body.message).toContain(message);
    expect(await TaskBreakdownModel.countDocuments()).toBe(0);
  });

  it("requires a signed-in user", async () => {
    const res = await createClient().post("/task-breakdowns", breakdown());
    expect(res.status).toBe(401);
  });

  it("accepts a full 20-task breakdown (larger than the default body limit)", async () => {
    const ada = await userWithRole("member", "ada@example.com");
    const big = Array.from({ length: 20 }, (_, i) =>
      task({
        title: `Task ${i + 1}`,
        description: "d".repeat(1900),
        acceptanceCriteria: Array.from(
          { length: 10 },
          (_, j) => `Criterion ${j} ${"c".repeat(250)}`
        ),
      })
    );
    const res = await ada.client.post(
      "/task-breakdowns",
      breakdown({ tasks: big })
    );
    expect(res.status).toBe(201);
    expect(res.body.data.breakdown.tasks).toHaveLength(20);
  });
});

describe("GET /task-breakdowns", () => {
  it("lists only the caller's breakdowns, newest first, with pagination", async () => {
    const ada = await userWithRole("member", "ada@example.com");
    const grace = await userWithRole("member", "grace@example.com");
    await saved(ada.client, breakdown({ title: "First" }));
    await saved(ada.client, breakdown({ title: "Second" }));
    await saved(ada.client, breakdown({ title: "Third" }));
    await saved(grace.client, breakdown({ title: "Grace's plan" }));

    const page1 = await ada.client.get("/task-breakdowns?limit=2");
    expect(page1.status).toBe(200);
    expect(
      page1.body.data.items.map((b: { title: string }) => b.title)
    ).toEqual(["Third", "Second"]);
    expect(page1.body.data.pagination).toMatchObject({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
    });
    expect(page1.body.data.items[0]).toMatchObject({
      taskCount: 2,
      importedCount: 0,
      totalHours: 5,
    });

    const page2 = await ada.client.get("/task-breakdowns?limit=2&page=2");
    expect(
      page2.body.data.items.map((b: { title: string }) => b.title)
    ).toEqual(["First"]);

    const search = await ada.client.get("/task-breakdowns?search=sec");
    expect(
      search.body.data.items.map((b: { title: string }) => b.title)
    ).toEqual(["Second"]);
  });

  it("returns an empty list for a new user", async () => {
    const ada = await userWithRole("member", "ada@example.com");
    const res = await ada.client.get("/task-breakdowns");
    expect(res.body.data).toMatchObject({
      items: [],
      pagination: { total: 0 },
    });
  });
});

describe("GET / PUT / DELETE /task-breakdowns/:id", () => {
  it("fetches, updates and deletes the owner's breakdown", async () => {
    const ada = await userWithRole("member", "ada@example.com");
    const created = await saved(ada.client);

    const fetched = await ada.client.get(`/task-breakdowns/${created.id}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.breakdown.tasks).toHaveLength(2);

    const [first] = created.tasks;
    const updated = await ada.client.put(`/task-breakdowns/${created.id}`, {
      title: "Auth v2",
      requirement: "Build user authentication with JWT and refresh tokens",
      tasks: [
        task({
          id: first.id,
          title: "Create user model (edited)",
          status: "in_progress",
        }),
        task({
          title: "Add refresh tokens",
          priority: "low",
          estimatedHours: 1.3,
        }),
      ],
    });
    expect(updated.status).toBe(200);
    const after = updated.body.data.breakdown;
    expect(after.title).toBe("Auth v2");
    expect(after.tasks.map((t: { title: string }) => t.title)).toEqual([
      "Create user model (edited)",
      "Add refresh tokens",
    ]);
    expect(after.tasks[0]).toMatchObject({
      id: first.id,
      status: "in_progress",
    });
    expect(after.tasks[1].estimatedHours).toBe(1.25);

    const removed = await ada.client.del(`/task-breakdowns/${created.id}`);
    expect(removed.status).toBe(200);
    expect(await TaskBreakdownModel.countDocuments()).toBe(0);
    expect(
      (await ada.client.get(`/task-breakdowns/${created.id}`)).status
    ).toBe(404);
  });

  it("validates updates and never saves an empty task list", async () => {
    const ada = await userWithRole("member", "ada@example.com");
    const created = await saved(ada.client);
    const res = await ada.client.put(`/task-breakdowns/${created.id}`, {
      title: "Auth",
      requirement: "Build user authentication with JWT",
      tasks: [],
    });
    expect(res.status).toBe(400);
    const stored = await TaskBreakdownModel.findById(created.id).lean();
    expect(stored!.tasks).toHaveLength(2);
  });

  it("hides other users' breakdowns behind a 404 for every operation", async () => {
    const ada = await userWithRole("member", "ada@example.com");
    const mallory = await userWithRole("admin", "mallory@example.com");
    const created = await saved(ada.client);
    const path = `/task-breakdowns/${created.id}`;

    const responses = await Promise.all([
      mallory.client.get(path),
      mallory.client.put(path, {
        title: "Hijacked",
        requirement: "Build user authentication with JWT",
        tasks: [task()],
      }),
      mallory.client.del(path),
      mallory.client.post(`${path}/import`, { projectKey: "WEB" }),
    ]);
    for (const res of responses) {
      expect(res.status).toBe(404);
      expect(res.body.message).toBe("Breakdown not found");
    }
    const stored = await TaskBreakdownModel.findById(created.id).lean();
    expect(stored!.title).toBe("User Authentication System");
  });

  it.each(["000000000000000000000000", "not-an-id"])(
    "answers 404 for a breakdown that doesn't exist (%s)",
    async (id) => {
      const ada = await userWithRole("member", "ada@example.com");
      expect((await ada.client.get(`/task-breakdowns/${id}`)).status).toBe(404);
      const put = await ada.client.put(`/task-breakdowns/${id}`, {
        title: "Auth",
        requirement: "Build user authentication with JWT",
        tasks: [task()],
      });
      expect(put.status).toBe(404);
      expect((await ada.client.del(`/task-breakdowns/${id}`)).status).toBe(404);
    }
  );
});

describe("POST /task-breakdowns/:id/import", () => {
  async function setup() {
    const lead = await userWithRole("manager", "lead@example.com");
    const outsider = await userWithRole("member", "outsider@example.com");
    const project = await lead.client.post("/projects", {
      name: "Website",
      key: "WEB",
    });
    expect(project.status).toBe(201);
    return { lead, outsider };
  }

  it("creates real project issues once and links them to the breakdown", async () => {
    const { lead } = await setup();
    const created = await saved(lead.client);

    const res = await lead.client.post(
      `/task-breakdowns/${created.id}/import`,
      { projectKey: "web" }
    );
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      created: ["WEB-1", "WEB-2"],
      skipped: 0,
    });
    expect(
      res.body.data.breakdown.tasks.map((t: { taskKey: string }) => t.taskKey)
    ).toEqual(["WEB-1", "WEB-2"]);
    expect(res.body.data.breakdown.importedProject).toMatchObject({
      key: "WEB",
    });

    const issue = await lead.client.get("/tasks/WEB-1");
    expect(issue.body.data.task).toMatchObject({
      title: "Create user model",
      priority: "high",
      status: "todo",
      estimateHours: 2,
      acceptanceCriteria: ["Email must be unique", "Password is hashed"],
    });

    // a second import skips what's already there
    const again = await lead.client.post(
      `/task-breakdowns/${created.id}/import`,
      { projectKey: "WEB" }
    );
    expect(again.body.data).toMatchObject({ created: [], skipped: 2 });
    expect(await TaskModel.countDocuments()).toBe(2);
  });

  it("imports only the chosen tasks and keeps links across edits", async () => {
    const { lead } = await setup();
    const created = await saved(lead.client);
    const [first, second] = created.tasks;

    const res = await lead.client.post(
      `/task-breakdowns/${created.id}/import`,
      {
        projectKey: "WEB",
        taskIds: [second.id],
      }
    );
    expect(res.body.data.created).toEqual(["WEB-1"]);

    // editing the breakdown keeps the imported task's link
    const put = await lead.client.put(`/task-breakdowns/${created.id}`, {
      title: "Auth",
      requirement: "Build user authentication with JWT",
      tasks: [
        task({ id: first.id }),
        task({ id: second.id, title: "Signup API" }),
      ],
    });
    expect(
      put.body.data.breakdown.tasks.map(
        (t: { taskKey: string | null }) => t.taskKey
      )
    ).toEqual([null, "WEB-1"]);
  });

  it("follows the project's access rules", async () => {
    const { lead, outsider } = await setup();
    const mine = await saved(outsider.client);

    // members can't see a project they aren't on
    const hidden = await outsider.client.post(
      `/task-breakdowns/${mine.id}/import`,
      { projectKey: "WEB" }
    );
    expect(hidden.status).toBe(404);
    expect(hidden.body.message).toBe("Project not found");

    // archived projects are read-only
    await lead.client.post("/projects/WEB/archive");
    const leads = await saved(lead.client);
    const archived = await lead.client.post(
      `/task-breakdowns/${leads.id}/import`,
      { projectKey: "WEB" }
    );
    expect(archived.status).toBe(409);
    expect(await TaskModel.countDocuments()).toBe(0);
  });

  it("rejects task ids that aren't in the breakdown", async () => {
    const { lead } = await setup();
    const created = await saved(lead.client);
    const res = await lead.client.post(
      `/task-breakdowns/${created.id}/import`,
      {
        projectKey: "WEB",
        taskIds: ["000000000000000000000000"],
      }
    );
    expect(res.status).toBe(400);
    expect(await TaskModel.countDocuments()).toBe(0);
  });
});
