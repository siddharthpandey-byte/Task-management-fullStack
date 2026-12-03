import { describe, expect, it } from "vitest";
import type { GeneratedBreakdown, TaskBreakdown } from "../../types/taskBreakdown.types";
import { createDraft, draftReducer, toSaveTasks, totalHours } from "./breakdown.state";

const generated: GeneratedBreakdown = {
  title: "User Authentication System",
  tasks: [
    {
      title: "Create user model",
      description: "Mongoose schema",
      priority: "high",
      estimatedHours: 2,
      acceptanceCriteria: ["Email is unique"],
      status: "todo",
    },
    {
      title: "Implement signup API",
      description: "POST /signup",
      priority: "medium",
      estimatedHours: 3,
      acceptanceCriteria: ["Hashes the password"],
      status: "todo",
    },
  ],
};

const loaded = () =>
  draftReducer(createDraft(), {
    type: "loadGenerated",
    breakdown: generated,
    requirement: "Build auth with JWT",
  });

describe("draftReducer", () => {
  it("loads a generated breakdown as an unsaved draft with unique task ids", () => {
    const state = loaded();
    expect(state).toMatchObject({
      breakdownId: null,
      title: "User Authentication System",
      requirement: "Build auth with JWT",
      dirty: true,
    });
    expect(new Set(state.tasks.map((t) => t.uid)).size).toBe(2);
    expect(state.draftId).toEqual(expect.any(String));
  });

  it("edits exactly one task and leaves the others untouched", () => {
    const state = loaded();
    const [first, second] = state.tasks;

    const next = draftReducer(state, {
      type: "updateTask",
      uid: first.uid,
      fields: {
        ...generated.tasks[0],
        title: "Create user schema",
        acceptanceCriteria: ["A", "B"],
      },
    });

    expect(next.tasks[0]).toMatchObject({ uid: first.uid, title: "Create user schema" });
    expect(next.tasks[0].acceptanceCriteria).toEqual(["A", "B"]);
    // the other task is the very same object
    expect(next.tasks[1]).toBe(second);
    // the input arrays aren't shared with the draft
    expect(next.tasks[0].acceptanceCriteria).not.toBe(generated.tasks[0].acceptanceCriteria);
  });

  it("adds and removes tasks", () => {
    const state = loaded();
    const added = draftReducer(state, { type: "addTask", uid: "new-1" });
    expect(added.tasks).toHaveLength(3);
    expect(added.tasks[2]).toMatchObject({ uid: "new-1", isNew: true, status: "todo" });

    const removed = draftReducer(added, { type: "removeTask", uid: state.tasks[0].uid });
    expect(removed.tasks.map((t) => t.uid)).toEqual([state.tasks[1].uid, "new-1"]);
  });

  it("replaces one regenerated task in place and drops its issue link", () => {
    const saved: TaskBreakdown = {
      id: "b1",
      draftId: "d1",
      title: "Auth",
      requirement: "Build auth with JWT",
      importedProject: null,
      createdAt: "",
      updatedAt: "",
      tasks: generated.tasks.map((t, i) => ({
        ...t,
        id: `t${i}`,
        taskKey: i === 0 ? "WEB-1" : null,
      })),
    };
    const state = createDraft(saved);
    expect(state.dirty).toBe(false);

    const next = draftReducer(state, {
      type: "replaceTask",
      uid: state.tasks[1].uid,
      fields: { ...generated.tasks[1], title: "Implement registration endpoint" },
    });
    expect(next.tasks[1]).toMatchObject({
      uid: state.tasks[1].uid,
      title: "Implement registration endpoint",
      taskKey: null,
    });
    expect(next.tasks[1].id).toBeUndefined();
    expect(next.tasks[0]).toBe(state.tasks[0]);
    expect(next.dirty).toBe(true);
  });

  it("sends only confirmed tasks, keeping saved ids", () => {
    const saved = createDraft({
      id: "b1",
      draftId: "d1",
      title: "Auth",
      requirement: "Build auth with JWT",
      importedProject: null,
      createdAt: "",
      updatedAt: "",
      tasks: [{ ...generated.tasks[0], id: "t0", taskKey: null }],
    });
    const withNew = draftReducer(saved, { type: "addTask", uid: "pending" });

    expect(toSaveTasks(withNew.tasks)).toEqual([{ id: "t0", ...generated.tasks[0] }]);
    expect(totalHours(withNew.tasks)).toBe(2);
  });
});
