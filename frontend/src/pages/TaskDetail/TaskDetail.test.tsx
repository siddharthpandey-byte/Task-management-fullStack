import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../../api/api.helper";
import { projectService } from "../../api/services/project.service";
import { taskService } from "../../api/services/task.service";
import { userService } from "../../api/services/user.service";
import { makeAuth, makeUser, renderRoutes } from "../../test/auth.test-utils";
import type { Person, ProjectDetail } from "../../types/project.types";
import type { Task } from "../../types/task.types";
import TaskDetailPage from ".";

vi.mock("../../api/services/project.service", () => ({
  projectService: { get: vi.fn() },
}));
vi.mock("../../api/services/task.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/services/task.service")>();
  return {
    ...actual,
    taskService: { get: vi.fn(), update: vi.fn(), remove: vi.fn() },
  };
});
vi.mock("../../api/services/user.service", () => ({
  userService: { searchActive: vi.fn().mockResolvedValue([]) },
}));

const person = (id: string, name: string, role: Person["role"] = "member"): Person => ({
  id,
  name,
  email: `${id}@example.com`,
  role,
  isActive: true,
});
const lead = person("lead-1", "Grace Hopper", "manager");
const ada = person("u1", "Ada Lovelace");

const project: ProjectDetail = {
  id: "p1",
  name: "Website Revamp",
  key: "WEB",
  description: "",
  lead,
  members: [lead, ada],
  status: "active",
  createdBy: "lead-1",
  archivedAt: null,
  archivedBy: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};

const makeTask = (overrides: Partial<Task> = {}): Task => ({
  id: "t1",
  key: "WEB-1",
  number: 1,
  title: "Build login page",
  description: "",
  type: "task",
  status: "todo",
  priority: "high",
  assignee: ada,
  reporter: lead,
  project: { id: "p1", name: "Website Revamp", key: "WEB", status: "active" },
  dueDate: null,
  labels: [],
  completedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  permissions: { canEdit: true, canDelete: false },
  ...overrides,
});

// a promise the test resolves/rejects by hand, to look at in-flight states
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const routes = [
  { path: "/browse/:taskKey", element: <TaskDetailPage /> },
  { path: "/projects/:key/tasks", element: <p>project tasks</p> },
];
const asAda = () => makeAuth({ user: makeUser({ id: "u1", role: "member" }) });

async function open(task: Task, path = "/browse/WEB-1") {
  vi.mocked(taskService.get).mockResolvedValue(task);
  renderRoutes(routes, path, asAda());
  await screen.findByRole("heading", { level: 1 });
}

describe("TaskDetailPage", () => {
  beforeEach(() => {
    // reset (not just clear): a test that fails early must not leave queued
    // mockReturnValueOnce values behind for the next one
    vi.resetAllMocks();
    vi.mocked(projectService.get).mockResolvedValue(project);
    vi.mocked(userService.searchActive).mockResolvedValue([]);
  });

  describe("permissions", () => {
    it("is read-only when the server says the caller can't edit", async () => {
      await open(makeTask({ permissions: { canEdit: false, canDelete: false } }));

      expect(screen.getByText(/only project members can change it/i)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /edit summary/i })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /edit description/i })).not.toBeInTheDocument();
      expect(screen.queryByRole("combobox", { name: "Status" })).not.toBeInTheDocument();
    });

    it("shows the archived banner for tasks in an archived project", async () => {
      await open(
        makeTask({
          project: { id: "p1", name: "Website Revamp", key: "WEB", status: "archived" },
          permissions: { canEdit: false, canDelete: false },
        })
      );
      expect(screen.getByText(/archived project and is read-only/i)).toBeInTheDocument();
      expect(screen.queryByText(/only project members/i)).not.toBeInTheDocument();
    });

    it("offers Delete only when the server allows it", async () => {
      await open(makeTask({ permissions: { canEdit: true, canDelete: false } }));
      fireEvent.click(screen.getByRole("button", { name: "More actions for WEB-1" }));
      expect(screen.getByRole("menuitem", { name: /edit all fields/i })).toBeInTheDocument();
      expect(screen.queryByRole("menuitem", { name: /delete/i })).not.toBeInTheDocument();
    });

    it("deletes after confirmation and returns to the project's tasks", async () => {
      vi.mocked(taskService.remove).mockResolvedValue(undefined);
      await open(makeTask({ permissions: { canEdit: true, canDelete: true } }));

      fireEvent.click(screen.getByRole("button", { name: "More actions for WEB-1" }));
      fireEvent.click(screen.getByRole("menuitem", { name: /delete/i }));
      const dialog = await screen.findByRole("dialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

      expect(await screen.findByText("project tasks")).toBeInTheDocument();
      expect(taskService.remove).toHaveBeenCalledWith("WEB-1");
    });
  });

  describe("not found", () => {
    it("shows a 404 for a malformed key without calling the API", async () => {
      renderRoutes(routes, "/browse/not-a-key", asAda());
      expect(await screen.findByText("Task not found")).toBeInTheDocument();
      expect(taskService.get).not.toHaveBeenCalled();
    });

    it("shows a 404 when the task is hidden or missing", async () => {
      vi.mocked(taskService.get).mockRejectedValue(new HttpError(404, "Task not found"));
      renderRoutes(routes, "/browse/WEB-9", asAda());
      expect(
        await screen.findByText(/doesn't exist, was deleted, or you don't have access/i)
      ).toBeInTheDocument();
    });
  });

  describe("inline editing", () => {
    it("saves a field and shows the server's version", async () => {
      await open(makeTask());
      vi.mocked(taskService.update).mockResolvedValue(makeTask({ status: "done" }));

      fireEvent.change(screen.getByRole("combobox", { name: "Status" }), {
        target: { value: "done" },
      });

      await waitFor(() =>
        expect(taskService.update).toHaveBeenCalledWith("WEB-1", { status: "done" })
      );
      await waitFor(() =>
        expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Status" }).value).toBe(
          "done"
        )
      );
    });

    it("locks every inline control while a save is in flight", async () => {
      await open(makeTask());
      const pending = deferred<Task>();
      vi.mocked(taskService.update).mockReturnValue(pending.promise);

      fireEvent.change(screen.getByRole("combobox", { name: "Priority" }), {
        target: { value: "low" },
      });

      // a second edit can't start while the first is saving
      expect(screen.getByRole("combobox", { name: "Status" })).toBeDisabled();
      expect(screen.getByRole("combobox", { name: "Work type" })).toBeDisabled();
      expect(screen.getByLabelText("Estimate (hours)")).toBeDisabled();

      await act(async () => pending.resolve(makeTask({ priority: "low" })));
      expect(screen.getByRole("combobox", { name: "Status" })).toBeEnabled();
      expect(taskService.update).toHaveBeenCalledTimes(1);
    });

    it("runs saves one at a time, in order, and keeps the last server state", async () => {
      await open(makeTask({ dueDate: null }));
      const first = deferred<Task>();
      vi.mocked(taskService.update)
        .mockReturnValueOnce(first.promise)
        .mockResolvedValueOnce(makeTask({ dueDate: "2026-03-01", priority: "low" }));

      // Enter, then blur: the due date field commits twice
      const due = screen.getByLabelText("Due date");
      fireEvent.change(due, { target: { value: "2026-03-01" } });
      fireEvent.keyDown(due, { key: "Enter" });
      fireEvent.blur(due);

      // the second PATCH waits for the first to settle
      await waitFor(() => expect(taskService.update).toHaveBeenCalledTimes(1));
      await act(async () => {}); // flush: still only one in flight
      expect(taskService.update).toHaveBeenCalledTimes(1);
      await act(async () => first.resolve(makeTask({ dueDate: "2026-03-01" })));
      await waitFor(() => expect(taskService.update).toHaveBeenCalledTimes(2));

      // the later response is what's shown
      await waitFor(() =>
        expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Priority" }).value).toBe(
          "low"
        )
      );
      expect(screen.getByRole("combobox", { name: "Status" })).toBeEnabled();
    });

    it("shows the error and puts a rejected value back to the saved one", async () => {
      await open(makeTask({ estimateHours: 3 }));
      vi.mocked(taskService.update).mockRejectedValue(
        new HttpError(400, "Estimate must be at most 999 hours")
      );

      const estimate = screen.getByLabelText<HTMLInputElement>("Estimate (hours)");
      fireEvent.change(estimate, { target: { value: "8" } });
      fireEvent.blur(estimate);

      expect(await screen.findByText("Estimate must be at most 999 hours")).toBeInTheDocument();
      await waitFor(() =>
        expect(screen.getByLabelText<HTMLInputElement>("Estimate (hours)").value).toBe("3")
      );
    });

    it("edits the title, blocking double submits while saving", async () => {
      await open(makeTask());
      const pending = deferred<Task>();
      vi.mocked(taskService.update).mockReturnValue(pending.promise);

      fireEvent.click(screen.getByRole("button", { name: /edit summary/i }));
      fireEvent.change(screen.getByLabelText("Summary"), { target: { value: "  New title  " } });
      const save = screen.getByRole("button", { name: /save/i });
      fireEvent.click(save);

      await waitFor(() => expect(save).toBeDisabled());
      fireEvent.click(save);
      expect(taskService.update).toHaveBeenCalledTimes(1);
      expect(taskService.update).toHaveBeenCalledWith("WEB-1", { title: "New title" });

      await act(async () => pending.resolve(makeTask({ title: "New title" })));
      expect(await screen.findByRole("heading", { name: "New title" })).toBeInTheDocument();
    });

    it("rejects an empty title without calling the API", async () => {
      await open(makeTask());
      fireEvent.click(screen.getByRole("button", { name: /edit summary/i }));
      fireEvent.change(screen.getByLabelText("Summary"), { target: { value: "   " } });
      fireEvent.click(screen.getByRole("button", { name: /save/i }));
      expect(await screen.findByText("Summary is required")).toBeInTheDocument();
      expect(taskService.update).not.toHaveBeenCalled();
    });

    it("saves the description trimmed", async () => {
      await open(makeTask());
      vi.mocked(taskService.update).mockResolvedValue(makeTask({ description: "Use OAuth" }));

      fireEvent.click(screen.getByRole("button", { name: /edit description/i }));
      fireEvent.change(screen.getByLabelText("Description"), {
        target: { value: "\n  Use OAuth  \n" },
      });
      fireEvent.click(screen.getByRole("button", { name: /save/i }));

      await waitFor(() =>
        expect(taskService.update).toHaveBeenCalledWith("WEB-1", { description: "Use OAuth" })
      );
    });

    it("removing a criterion keeps the right rows and saves without blanks", async () => {
      await open(makeTask({ acceptanceCriteria: ["first", "second", "third"] }));
      vi.mocked(taskService.update).mockResolvedValue(
        makeTask({ acceptanceCriteria: ["first", "third"] })
      );

      fireEvent.click(screen.getByRole("button", { name: "Edit" }));
      fireEvent.click(screen.getByRole("button", { name: "Remove criterion 2" }));
      fireEvent.click(screen.getByRole("button", { name: "+ Add criterion" }));

      const form = screen.getByRole("form", { name: /edit acceptance criteria/i });
      const values = within(form)
        .getAllByRole("textbox")
        .map((input) => (input as HTMLInputElement).value);
      expect(values).toEqual(["first", "third", ""]);

      fireEvent.click(within(form).getByRole("button", { name: /save/i }));
      await waitFor(() =>
        expect(taskService.update).toHaveBeenCalledWith("WEB-1", {
          acceptanceCriteria: ["first", "third"],
        })
      );
    });
  });

  it("says so when the assignee list can't load, and retries", async () => {
    vi.mocked(projectService.get).mockRejectedValueOnce(new HttpError(500, "boom"));
    await open(makeTask());

    expect(await screen.findByText("Couldn't load the project's people")).toBeInTheDocument();
    vi.mocked(projectService.get).mockResolvedValue(project);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(screen.queryByText("Couldn't load the project's people")).not.toBeInTheDocument()
    );
    expect(projectService.get).toHaveBeenCalledTimes(2);
  });
});
