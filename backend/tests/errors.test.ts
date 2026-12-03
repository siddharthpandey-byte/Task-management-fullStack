import express from "express";
import mongoose from "mongoose";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import app from "../src/app.js";
import { API_PREFIX } from "../src/constants.js";
import { errorHandler } from "../src/middlewares/errorHandler.js";
import { UserModel } from "../src/models/user.model.js";
import { createClient, VALID_USER } from "./helpers/client.js";
import { useTestDatabase } from "./helpers/db.js";

// The error contract every client relies on: one JSON shape, the right status,
// and nothing internal (stack traces, raw input, 500s for bad input).

useTestDatabase();

function expectErrorShape(body: unknown) {
  expect(body).toMatchObject({
    success: false,
    message: expect.any(String),
    errors: expect.any(Array),
  });
  expect(body).not.toHaveProperty("stack");
}

async function signedIn(role: "admin" | "member" = "member") {
  const client = createClient();
  const email = `${role}@example.com`;
  expect(
    (await client.post("/auth/signup", { ...VALID_USER, email })).status
  ).toBe(201);
  if (role !== "member") await UserModel.updateOne({ email }, { role });
  return client;
}

describe("request body errors", () => {
  it("answers 400 for malformed JSON", async () => {
    const res = await createClient()
      .post("/auth/login")
      .set("Content-Type", "application/json")
      .send('{"email": "a@b.c",');
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Malformed JSON in request body");
    expectErrorShape(res.body);
  });

  it("answers 413 for an oversized body", async () => {
    const res = await createClient().post("/auth/login", {
      email: "a@b.c",
      password: "x".repeat(20_000),
    });
    expect(res.status).toBe(413);
    expectErrorShape(res.body);
  });

  it("rejects unknown fields instead of silently storing them (mass assignment)", async () => {
    const client = await signedIn("admin");
    const res = await client.post("/projects", {
      name: "Website",
      key: "WEB",
      taskCounter: 999,
    });
    expect(res.status).toBe(400);
    expectErrorShape(res.body);
  });

  it("rejects NoSQL operator payloads", async () => {
    await signedIn();
    const res = await createClient().post("/auth/login", {
      email: { $gt: "" },
      password: { $ne: null },
    });
    expect(res.status).toBe(400);
    expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual(
      expect.arrayContaining(["email"])
    );
    expectErrorShape(res.body);
  });

  it("lists every invalid field with its own message", async () => {
    const res = await createClient().post("/auth/signup", {
      name: "",
      email: "not-an-email",
      password: "short",
    });
    expect(res.status).toBe(400);
    const fields = res.body.errors.map((e: { field: string }) => e.field);
    expect(fields).toEqual(
      expect.arrayContaining(["name", "email", "password"])
    );
  });
});

describe("query string errors", () => {
  it("names the bad parameter instead of a generic message", async () => {
    const client = await signedIn("admin");
    const res = await client.get("/users?limit=1000");
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([
      expect.objectContaining({ field: "limit" }),
    ]);
    expect(res.body.message).toMatch(/limit/);
    expectErrorShape(res.body);
  });

  it("reports query errors for tasks and projects the same way", async () => {
    const client = await signedIn("admin");
    for (const path of ["/tasks?page=0", "/projects?page=-1"]) {
      const res = await client.get(path);
      expect(res.status, path).toBe(400);
      expect(res.body.errors[0]?.field, path).toBe("page");
    }
  });
});

describe("bad identifiers never cause a 500", () => {
  it.each([
    ["/projects/not a key!"],
    ["/projects/%24where"],
    ["/projects/WEB/board"],
    ["/tasks/nonsense"],
    ["/tasks/WEB-abc"],
    ["/tasks/-1"],
    ["/task-breakdowns/not-an-object-id"],
    ["/task-breakdowns/507f1f77bcf86cd799439011"],
  ])("GET %s → 404", async (path) => {
    const client = await signedIn("admin");
    const res = await client.get(path);
    expect(res.status).toBe(404);
    expectErrorShape(res.body);
  });

  it("answers 400 for a malformed user id", async () => {
    const client = await signedIn("admin");
    const res = await client.patch("/users/123/role", { role: "manager" });
    expect(res.status).toBe(400);
    expectErrorShape(res.body);
  });
});

describe("authentication errors", () => {
  it("answers 401 without a session and with a forged token", async () => {
    const anonymous = await createClient().get("/tasks");
    expect(anonymous.status).toBe(401);
    expectErrorShape(anonymous.body);

    const forged = await request(app)
      .get(`${API_PREFIX}/tasks`)
      .set("Cookie", "access_token=eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0.");
    expect(forged.status).toBe(401);
    expectErrorShape(forged.body);
  });
});

describe("error handler internals", () => {
  // a tiny app that throws chosen errors through the real handler
  function appThrowing(error: unknown) {
    const probe = express();
    probe.get("/boom", () => {
      throw error;
    });
    probe.use(errorHandler);
    return probe;
  }

  it("hides unexpected errors behind a generic 500", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await request(
      appThrowing(new Error("secret connection string"))
    ).get("/boom");
    // the full error is logged for operators; the body must not leak it
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
    expect(res.status).toBe(500);
    expect(res.body.message).toBe("Internal Server Error");
    expect(JSON.stringify(res.body)).not.toMatch(/secret/);
    expectErrorShape(res.body);
  });

  it("never echoes the raw value of a cast error", async () => {
    const cast = new mongoose.Error.CastError(
      "ObjectId",
      "<script>alert(1)</script>",
      "assignee"
    );
    const res = await request(appThrowing(cast)).get("/boom");
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Invalid assignee");
    expect(JSON.stringify(res.body)).not.toMatch(/script/);
  });

  it("maps duplicate keys to 409", async () => {
    const duplicate = Object.assign(new Error("E11000"), {
      code: 11000,
      keyValue: { key: "WEB" },
    });
    const res = await request(appThrowing(duplicate)).get("/boom");
    expect(res.status).toBe(409);
    expect(res.body.message).toBe("key already exists");
  });
});
