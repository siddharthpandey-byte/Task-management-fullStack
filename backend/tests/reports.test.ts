import { describe, expect, it } from "vitest";
import { UserModel } from "../src/models/user.model.js";
import { createClient, VALID_USER } from "./helpers/client.js";
import { useTestDatabase } from "./helpers/db.js";

useTestDatabase();

async function userWithRole(
  role: "admin" | "manager" | "member",
  email: string
) {
  const client = createClient();
  const res = await client.post("/auth/signup", { ...VALID_USER, email });
  expect(res.status).toBe(201);
  if (role !== "member") await UserModel.updateOne({ email }, { role });
  return { client, id: res.body.data.user.id as string };
}

const isoDay = (offsetDays: number) =>
  new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);

describe("GET /projects/:key/report", () => {
  it("summarises one project with workload per assignee", async () => {
    const lead = await userWithRole("manager", "lead@example.com");
    const member = await userWithRole("member", "member@example.com");
    await lead.client.post("/projects", {
      name: "Website",
      key: "WEB",
      memberIds: [member.id],
    });
    await lead.client.post("/projects", { name: "Other", key: "OTH" });
    const create = (body: object) =>
      lead.client.post("/projects/WEB/tasks", { title: "t", ...body });
    await create({ assigneeId: member.id, dueDate: isoDay(-2) });
    await create({ assigneeId: member.id, status: "done" });
    await create({ assigneeId: lead.id, status: "in_progress" });
    await create({});
    await lead.client.post("/projects/OTH/tasks", { title: "elsewhere" });

    const res = await member.client.get("/projects/WEB/report");
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    const data = res.body.data;
    expect(data.project).toEqual({
      key: "WEB",
      name: "Website",
      status: "active",
    });
    expect(data.totals).toEqual({
      total: 4,
      open: 3,
      done: 1,
      overdue: 1,
      progress: 25,
    });
    expect(data.assignees).toEqual([
      {
        id: member.id,
        name: VALID_USER.name,
        isActive: true,
        open: 1,
        done: 1,
      },
      { id: lead.id, name: VALID_USER.name, isActive: true, open: 1, done: 0 },
      { id: null, name: "Unassigned", isActive: true, open: 1, done: 0 },
    ]);
    expect(data.trend).toHaveLength(14);
  });

  it("still reports on archived projects (read-only history)", async () => {
    const lead = await userWithRole("manager", "lead@example.com");
    await lead.client.post("/projects", { name: "Website", key: "WEB" });
    await lead.client.post("/projects/WEB/archive");
    const res = await lead.client.get("/projects/WEB/report");
    expect(res.status).toBe(200);
    expect(res.body.data.project.status).toBe("archived");
  });

  it("404s for projects the user can't see", async () => {
    const lead = await userWithRole("manager", "lead@example.com");
    const outsider = await userWithRole("member", "out@example.com");
    await lead.client.post("/projects", { name: "Website", key: "WEB" });
    expect((await outsider.client.get("/projects/WEB/report")).status).toBe(
      404
    );
    expect((await outsider.client.get("/projects/nope!/report")).status).toBe(
      404
    );
  });
});
