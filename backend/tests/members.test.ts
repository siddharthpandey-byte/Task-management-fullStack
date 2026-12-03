import { describe, expect, it } from "vitest";
import { PROJECT_LIMITS } from "../src/constants.js";
import { ProjectModel } from "../src/models/project.model.js";
import { TaskModel } from "../src/models/task.model.js";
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

// a manager-led WEB project with one member already on it
async function setup() {
  const lead = await userWithRole("manager", "lead@example.com");
  const member = await userWithRole("member", "member@example.com");
  const res = await lead.client.post("/projects", {
    name: "Website",
    key: "WEB",
    memberIds: [member.id],
  });
  expect(res.status).toBe(201);
  return { lead, member };
}

const ids = (body: { data: { members: { id: string }[] } }) =>
  body.data.members.map((m) => m.id);

describe("GET /projects/:key/members", () => {
  it("lists the team, lead first, with open workload", async () => {
    const { lead, member } = await setup();
    await lead.client.post("/projects/WEB/tasks", {
      title: "a",
      assigneeId: member.id,
    });
    await lead.client.post("/projects/WEB/tasks", {
      title: "b",
      assigneeId: member.id,
      status: "done",
    });

    const res = await member.client.get("/projects/WEB/members");
    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(2);
    expect(res.body.data.limit).toBe(PROJECT_LIMITS.MEMBERS_MAX);
    expect(res.body.data.members).toEqual([
      expect.objectContaining({ id: lead.id, isLead: true, openTasks: 0 }),
      expect.objectContaining({ id: member.id, isLead: false, openTasks: 1 }),
    ]);
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);
  });

  it("hides other projects' teams from members (404)", async () => {
    await setup();
    const outsider = await userWithRole("member", "out@example.com");
    const res = await outsider.client.get("/projects/WEB/members");
    expect(res.status).toBe(404);
  });

  it("requires authentication", async () => {
    await setup();
    expect((await createClient().get("/projects/WEB/members")).status).toBe(
      401
    );
  });
});

describe("POST /projects/:key/members", () => {
  it("lets the lead add active people and ignores existing members", async () => {
    const { lead, member } = await setup();
    const newcomer = await userWithRole("member", "new@example.com");

    const res = await lead.client.post("/projects/WEB/members", {
      userIds: [newcomer.id, member.id, newcomer.id],
    });
    expect(res.status).toBe(200);
    expect(ids(res.body)).toEqual(
      expect.arrayContaining([lead.id, member.id, newcomer.id])
    );
    expect(res.body.data.total).toBe(3);

    // newcomer can now see and work on the project
    expect((await newcomer.client.get("/projects/WEB")).status).toBe(200);
  });

  it("lets an admin manage any team", async () => {
    await setup();
    const admin = await userWithRole("admin", "admin@example.com");
    const newcomer = await userWithRole("member", "new@example.com");
    const res = await admin.client.post("/projects/WEB/members", {
      userIds: [newcomer.id],
    });
    expect(res.status).toBe(200);
  });

  it("forbids members and managers who don't lead the project", async () => {
    const { member } = await setup();
    const other = await userWithRole("manager", "other@example.com");
    const newcomer = await userWithRole("member", "new@example.com");
    const body = { userIds: [newcomer.id] };

    expect(
      (await member.client.post("/projects/WEB/members", body)).status
    ).toBe(403);
    expect(
      (await other.client.post("/projects/WEB/members", body)).status
    ).toBe(403);
  });

  it("rejects inactive users, bad ids and extra fields", async () => {
    const { lead } = await setup();
    const gone = await userWithRole("member", "gone@example.com");
    await UserModel.updateOne({ _id: gone.id }, { isActive: false });

    const inactive = await lead.client.post("/projects/WEB/members", {
      userIds: [gone.id],
    });
    expect(inactive.status).toBe(400);
    expect(inactive.body.errors[0].field).toBe("userIds");

    expect(
      (await lead.client.post("/projects/WEB/members", { userIds: ["nope"] }))
        .status
    ).toBe(400);
    expect(
      (await lead.client.post("/projects/WEB/members", { userIds: [] })).status
    ).toBe(400);
    expect(
      (
        await lead.client.post("/projects/WEB/members", {
          userIds: [gone.id],
          role: "admin",
        })
      ).status
    ).toBe(400);
  });

  it("enforces the member limit", async () => {
    const { lead } = await setup();
    const newcomer = await userWithRole("member", "new@example.com");
    // fill the team to the limit directly
    const filler = await UserModel.insertMany(
      Array.from({ length: PROJECT_LIMITS.MEMBERS_MAX - 2 }, (_, i) => ({
        name: `Filler ${i}`,
        email: `filler${i}@example.com`,
        password: "x".repeat(20),
      }))
    );
    await ProjectModel.updateOne(
      { key: "WEB" },
      { $push: { members: { $each: filler.map((u) => u._id) } } }
    );

    const res = await lead.client.post("/projects/WEB/members", {
      userIds: [newcomer.id],
    });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/at most/);
  });

  it("blocks changes on archived projects", async () => {
    const { lead } = await setup();
    const newcomer = await userWithRole("member", "new@example.com");
    await lead.client.post("/projects/WEB/archive");
    const res = await lead.client.post("/projects/WEB/members", {
      userIds: [newcomer.id],
    });
    expect(res.status).toBe(409);
  });
});

describe("DELETE /projects/:key/members/:userId", () => {
  it("removes a member and unassigns their open work only", async () => {
    const { lead, member } = await setup();
    await lead.client.post("/projects/WEB/tasks", {
      title: "open",
      assigneeId: member.id,
    });
    await lead.client.post("/projects/WEB/tasks", {
      title: "finished",
      assigneeId: member.id,
      status: "done",
    });

    const res = await lead.client.del(`/projects/WEB/members/${member.id}`);
    expect(res.status).toBe(200);
    expect(ids(res.body)).toEqual([lead.id]);

    const open = await TaskModel.findOne({ title: "open" });
    const finished = await TaskModel.findOne({ title: "finished" });
    expect(open?.assignee).toBeNull();
    expect(String(finished?.assignee)).toBe(member.id);

    // and they lose access
    expect((await member.client.get("/projects/WEB")).status).toBe(404);
  });

  it("refuses to remove the lead", async () => {
    const { lead } = await setup();
    const res = await lead.client.del(`/projects/WEB/members/${lead.id}`);
    expect(res.status).toBe(400);
  });

  it("404s for people who aren't on the team and malformed ids", async () => {
    const { lead } = await setup();
    const outsider = await userWithRole("member", "out@example.com");
    expect(
      (await lead.client.del(`/projects/WEB/members/${outsider.id}`)).status
    ).toBe(404);
    expect((await lead.client.del("/projects/WEB/members/nope")).status).toBe(
      404
    );
  });

  it("forbids members", async () => {
    const { lead, member } = await setup();
    const res = await member.client.del(`/projects/WEB/members/${lead.id}`);
    expect(res.status).toBe(403);
  });
});
