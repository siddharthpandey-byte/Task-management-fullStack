import { describe, expect, it } from "vitest";
import { TaskModel } from "../src/models/task.model.js";
import { UserModel } from "../src/models/user.model.js";
import { createClient, VALID_USER } from "./helpers/client.js";
import { useTestDatabase } from "./helpers/db.js";

useTestDatabase();

async function clientWithRole(
  role: "admin" | "manager" | "member",
  email: string
) {
  const client = createClient();
  const res = await client.post("/auth/signup", { ...VALID_USER, email });
  expect(res.status).toBe(201);
  if (role !== "member") await UserModel.updateOne({ email }, { role });
  return { client, id: res.body.data.user.id as string };
}

describe("role-based access to /users", () => {
  it("forbids members", async () => {
    const { client } = await clientWithRole("member", "member@example.com");
    const res = await client.get("/users");
    expect(res.status).toBe(403);
  });

  it("lets managers list users but not change roles", async () => {
    const { client } = await clientWithRole("manager", "manager@example.com");
    const { id } = await clientWithRole("member", "member@example.com");

    const list = await client.get("/users");
    expect(list.status).toBe(200);
    expect(list.body.data.pagination.total).toBe(2);
    expect(JSON.stringify(list.body)).not.toMatch(/password/i);

    expect(
      (await client.patch(`/users/${id}/role`, { role: "admin" })).status
    ).toBe(403);
  });

  it("lets admins change roles, applied on the next request", async () => {
    const { client: admin } = await clientWithRole(
      "admin",
      "admin@example.com"
    );
    const { client: member, id } = await clientWithRole(
      "member",
      "member@example.com"
    );

    expect((await member.get("/users")).status).toBe(403);
    const res = await admin.patch(`/users/${id}/role`, { role: "manager" });
    expect(res.status).toBe(200);
    expect(res.body.data.user.role).toBe("manager");
    // no re-login needed: role is read from the DB on every request
    expect((await member.get("/users")).status).toBe(200);
  });

  it("rejects invalid roles, invalid ids and self-changes", async () => {
    const { client: admin, id: adminId } = await clientWithRole(
      "admin",
      "admin@example.com"
    );
    const { id } = await clientWithRole("member", "member@example.com");

    expect(
      (await admin.patch(`/users/${id}/role`, { role: "superuser" })).status
    ).toBe(400);
    expect(
      (await admin.patch(`/users/not-an-id/role`, { role: "manager" })).status
    ).toBe(400);
    expect(
      (await admin.patch(`/users/${adminId}/role`, { role: "member" })).status
    ).toBe(400);
  });

  it("deactivating a user signs them out everywhere", async () => {
    const { client: admin } = await clientWithRole(
      "admin",
      "admin@example.com"
    );
    const { client: member, id } = await clientWithRole(
      "member",
      "member@example.com"
    );

    expect(
      (await admin.patch(`/users/${id}/status`, { isActive: false })).status
    ).toBe(200);
    expect((await member.get("/auth/me")).status).toBe(401);
    expect((await member.post("/auth/refresh")).status).toBe(401);
  });

  it("escapes regex characters in search", async () => {
    const { client: admin } = await clientWithRole(
      "admin",
      "admin@example.com"
    );
    const res = await admin.get("/users?search=.*(");
    expect(res.status).toBe(200);
    expect(res.body.data.users).toHaveLength(0);
  });
});

describe("user changes that would orphan projects or tasks", () => {
  async function setup() {
    const admin = await clientWithRole("admin", "admin@example.com");
    const lead = await clientWithRole("manager", "lead@example.com");
    const member = await clientWithRole("member", "member@example.com");
    const res = await lead.client.post("/projects", {
      name: "Website",
      key: "WEB",
      memberIds: [member.id],
    });
    expect(res.status).toBe(201);
    return { admin, lead, member };
  }

  it("refuses to make an active project's lead a member", async () => {
    const { admin, lead } = await setup();
    const res = await admin.client.patch(`/users/${lead.id}/role`, {
      role: "member",
    });
    expect(res.status).toBe(409);
    expect(res.body.message).toBe(
      "Ada Lovelace leads project WEB. Assign a new lead before making them a member."
    );
    expect((await UserModel.findById(lead.id))!.role).toBe("manager");

    // promoting a lead to admin is fine: admins can lead projects
    expect(
      (await admin.client.patch(`/users/${lead.id}/role`, { role: "admin" }))
        .status
    ).toBe(200);
  });

  it("allows the change once the project is archived or re-led", async () => {
    const { admin, lead } = await setup();
    expect((await admin.client.post("/projects/WEB/archive")).status).toBe(200);
    expect(
      (await admin.client.patch(`/users/${lead.id}/role`, { role: "member" }))
        .status
    ).toBe(200);
  });

  it("refuses to deactivate an active project's lead", async () => {
    const { admin, lead } = await setup();
    const res = await admin.client.patch(`/users/${lead.id}/status`, {
      isActive: false,
    });
    expect(res.status).toBe(409);
    expect((await UserModel.findById(lead.id))!.isActive).toBe(true);
    // and their session still works
    expect((await lead.client.get("/auth/me")).status).toBe(200);
  });

  it("unassigns a deactivated user's open tasks but keeps done ones", async () => {
    const { admin, member } = await setup();
    const open = await member.client.post("/projects/WEB/tasks", {
      title: "Open work",
      assigneeId: member.id,
    });
    const done = await member.client.post("/projects/WEB/tasks", {
      title: "Finished work",
      assigneeId: member.id,
      status: "done",
    });
    expect(open.status).toBe(201);
    expect(done.status).toBe(201);

    expect(
      (
        await admin.client.patch(`/users/${member.id}/status`, {
          isActive: false,
        })
      ).status
    ).toBe(200);

    const tasks = await TaskModel.find().sort({ number: 1 }).lean();
    expect(tasks.map((t) => t.assignee && String(t.assignee))).toEqual([
      null,
      member.id,
    ]);
  });

  it("answers 404 for an unknown user", async () => {
    const { admin } = await setup();
    const res = await admin.client.patch(
      "/users/507f1f77bcf86cd799439011/status",
      { isActive: false }
    );
    expect(res.status).toBe(404);
  });
});
