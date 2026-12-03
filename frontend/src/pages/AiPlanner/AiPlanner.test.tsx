import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../../api/api.helper";
import { aiService } from "../../api/services/ai.service";
import { taskBreakdownService } from "../../api/services/taskBreakdown.service";
import { makeAuth, makeUser, renderRoutes } from "../../test/auth.test-utils";
import type { GeneratedBreakdown, TaskBreakdown } from "../../types/taskBreakdown.types";
import AiPlannerPage from ".";

vi.mock("../../api/services/ai.service", () => ({
  aiService: { generateTasks: vi.fn(), regenerateTask: vi.fn() },
}));
vi.mock("../../api/services/taskBreakdown.service", () => ({
  taskBreakdownService: {
    saveTaskBreakdown: vi.fn(),
    getTaskBreakdowns: vi.fn(),
    getTaskBreakdownById: vi.fn(),
    updateTaskBreakdown: vi.fn(),
    deleteTaskBreakdown: vi.fn(),
    importTaskBreakdown: vi.fn(),
  },
}));
vi.mock("../../api/services/project.service", () => ({
  projectService: { list: vi.fn().mockResolvedValue({ projects: [], pagination: {} }) },
}));

const REQUIREMENT = "Build a user authentication system with signup, login and JWT.";

const GENERATED: GeneratedBreakdown = {
  title: "User Authentication System",
  tasks: [
    {
      title: "Create user model",
      description: "Create a Mongoose schema to store user information.",
      priority: "high",
      estimatedHours: 2,
      acceptanceCriteria: ["Email must be unique", "Password is hashed"],
      status: "todo",
    },
    {
      title: "Implement signup API",
      description: "Create an endpoint to register users.",
      priority: "medium",
      estimatedHours: 3,
      acceptanceCriteria: ["Validates input"],
      status: "todo",
    },
  ],
};

const savedBreakdown = (overrides: Partial<TaskBreakdown> = {}): TaskBreakdown => ({
  id: "b1",
  draftId: "d1",
  title: "User Authentication System",
  requirement: REQUIREMENT,
  importedProject: null,
  createdAt: "2026-11-30T00:00:00.000Z",
  updatedAt: "2026-11-30T00:00:00.000Z",
  tasks: GENERATED.tasks.map((t, i) => ({ ...t, id: `t${i}`, taskKey: null })),
  ...overrides,
});

const routes = [
  { path: "/ai-planner", element: <AiPlannerPage /> },
  { path: "/ai-planner/:id", element: <AiPlannerPage /> },
];
const render = (path = "/ai-planner") => renderRoutes(routes, path, makeAuth({ user: makeUser() }));

const requirementBox = () => screen.getByRole("textbox", { name: /Feature requirement/ });

async function generate() {
  vi.mocked(aiService.generateTasks).mockResolvedValueOnce(GENERATED);
  fireEvent.change(requirementBox(), { target: { value: REQUIREMENT } });
  fireEvent.click(screen.getByRole("button", { name: "Generate tasks" }));
  await screen.findByRole("heading", { name: "Create user model" });
}

const card = (title: string) =>
  screen.getByRole("heading", { name: title }).closest("li") as HTMLElement;

describe("AiPlannerPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(taskBreakdownService.getTaskBreakdowns).mockResolvedValue({
      items: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
    });
  });

  it("rejects an empty requirement without calling the API", async () => {
    render();
    fireEvent.click(screen.getByRole("button", { name: "Generate tasks" }));
    expect(
      await screen.findByText("Describe the feature you want broken down")
    ).toBeInTheDocument();
    expect(aiService.generateTasks).not.toHaveBeenCalled();
  });

  it("shows generated tasks as an unsaved draft and saves nothing by itself", async () => {
    render();
    await generate();

    expect(aiService.generateTasks).toHaveBeenCalledWith(REQUIREMENT, expect.any(AbortSignal));
    expect(screen.getByText(/Draft — not saved yet/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Breakdown title" })).toHaveValue(
      "User Authentication System"
    );
    expect(within(card("Create user model")).getByText("Email must be unique")).toBeInTheDocument();
    expect(screen.getByText(/2 tasks · 5h estimated/)).toBeInTheDocument();
    expect(taskBreakdownService.saveTaskBreakdown).not.toHaveBeenCalled();
  });

  it("disables the button while generating and shows a friendly error on failure", async () => {
    let reject!: (error: unknown) => void;
    vi.mocked(aiService.generateTasks).mockReturnValueOnce(new Promise((_, r) => (reject = r)));
    render();
    fireEvent.change(requirementBox(), { target: { value: REQUIREMENT } });
    fireEvent.click(screen.getByRole("button", { name: "Generate tasks" }));

    expect(await screen.findByRole("button", { name: /Generating/ })).toBeDisabled();
    expect(screen.getByText(/Breaking the requirement down/)).toBeInTheDocument();

    reject(new HttpError(502, "The AI returned a malformed response. Please try again."));
    expect(
      await screen.findByText(/malformed response.*trying again usually works/)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generate tasks" })).toBeEnabled();
  });

  it("edits one task without touching the others, and cancel discards changes", async () => {
    render();
    await generate();

    fireEvent.click(within(card("Create user model")).getByRole("button", { name: /Actions for/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
    const form = screen.getByRole("form", { name: "Edit task 1" });
    fireEvent.change(within(form).getByRole("textbox", { name: "Title" }), {
      target: { value: "Create user schema" },
    });
    fireEvent.change(within(form).getByRole("spinbutton", { name: "Estimated hours" }), {
      target: { value: "4" },
    });
    fireEvent.change(within(form).getByRole("combobox", { name: "Priority" }), {
      target: { value: "low" },
    });
    fireEvent.change(within(form).getByRole("textbox", { name: "Criterion 2" }), {
      target: { value: "Password is hashed with argon2" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Add criterion" }));
    fireEvent.change(within(form).getByRole("textbox", { name: "Criterion 3" }), {
      target: { value: "Has created/updated timestamps" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Remove criterion 1" }));
    fireEvent.click(within(form).getByRole("button", { name: "Save task" }));

    const edited = card("Create user schema");
    expect(within(edited).getByText("Low")).toBeInTheDocument();
    expect(within(edited).getByText("4h")).toBeInTheDocument();
    expect(within(edited).queryByText("Email must be unique")).not.toBeInTheDocument();
    expect(within(edited).getByText("Has created/updated timestamps")).toBeInTheDocument();
    // the other task is unchanged
    expect(within(card("Implement signup API")).getByText("Medium")).toBeInTheDocument();
    expect(within(card("Implement signup API")).getByText("3h")).toBeInTheDocument();

    // cancel keeps the saved version
    fireEvent.click(within(edited).getByRole("button", { name: /Actions for/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Title" }), { target: { value: "Oops" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("heading", { name: "Create user schema" })).toBeInTheDocument();
  });

  it("validates the task editor", async () => {
    render();
    await generate();
    fireEvent.click(within(card("Create user model")).getByRole("button", { name: /Actions for/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Title" }), { target: { value: " " } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Estimated hours" }), {
      target: { value: "0" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save task" }));

    expect(screen.getByText("Title is required")).toBeInTheDocument();
    expect(screen.getByText("Estimate must be at least 0.25 hours")).toBeInTheDocument();
  });

  it("adds a task by hand and deletes one after confirming", async () => {
    render();
    await generate();

    fireEvent.click(screen.getByRole("button", { name: "Add task" }));
    const form = screen.getByRole("form", { name: "Edit task 3" });
    fireEvent.change(within(form).getByRole("textbox", { name: "Title" }), {
      target: { value: "Write auth tests" },
    });
    fireEvent.change(within(form).getByRole("textbox", { name: "Description" }), {
      target: { value: "Integration tests for signup and login." },
    });
    fireEvent.change(within(form).getByRole("textbox", { name: "Criterion 1" }), {
      target: { value: "Covers invalid passwords" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Save task" }));
    expect(screen.getByRole("heading", { name: "Write auth tests" })).toBeInTheDocument();

    fireEvent.click(
      within(card("Implement signup API")).getByRole("button", { name: /Actions for/ })
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove this task?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));

    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Implement signup API" })
      ).not.toBeInTheDocument()
    );
    expect(screen.getByText(/2 tasks · 3h estimated/)).toBeInTheDocument();
  });

  it("cancelling a new task's first edit removes it", async () => {
    render();
    await generate();
    fireEvent.click(screen.getByRole("button", { name: "Add task" }));
    fireEvent.click(
      within(screen.getByRole("form", { name: "Edit task 3" })).getByRole("button", {
        name: "Cancel",
      })
    );
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(screen.getByText(/2 tasks/)).toBeInTheDocument();
  });

  it("asks before regenerating over an edited draft", async () => {
    render();
    await generate();
    // edit the title so the draft has the user's work in it
    fireEvent.change(screen.getByRole("textbox", { name: "Breakdown title" }), {
      target: { value: "Auth (mine)" },
    });

    vi.mocked(aiService.generateTasks).mockResolvedValueOnce({
      title: "Auth v2",
      tasks: [{ ...GENERATED.tasks[0], title: "Design auth flows" }],
    });
    fireEvent.click(screen.getByRole("button", { name: "Regenerate all" }));
    const dialog = await screen.findByRole("dialog", { name: "Replace the current tasks?" });
    expect(within(dialog).getByText(/replaces all 2 tasks/)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(aiService.generateTasks).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Regenerate all" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Regenerate" })
    );
    expect(await screen.findByRole("heading", { name: "Design auth flows" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Create user model" })).not.toBeInTheDocument();
  });

  it("regenerates a single task and keeps the others", async () => {
    vi.mocked(aiService.regenerateTask).mockResolvedValueOnce({
      ...GENERATED.tasks[1],
      title: "Implement registration endpoint",
    });
    render();
    await generate();

    fireEvent.click(
      within(card("Implement signup API")).getByRole("button", { name: /Actions for/ })
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Regenerate with AI" }));

    expect(
      await screen.findByRole("heading", { name: "Implement registration endpoint" })
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Create user model" })).toBeInTheDocument();
    expect(aiService.regenerateTask).toHaveBeenCalledWith({
      requirement: REQUIREMENT,
      otherTaskTitles: ["Create user model"],
      task: { title: "Implement signup API", description: GENERATED.tasks[1].description },
    });
  });

  it("saves exactly the reviewed tasks once, even when Save is clicked repeatedly", async () => {
    let resolve!: (value: TaskBreakdown) => void;
    vi.mocked(taskBreakdownService.saveTaskBreakdown).mockReturnValueOnce(
      new Promise((r) => (resolve = r))
    );
    vi.mocked(taskBreakdownService.getTaskBreakdownById).mockResolvedValue(savedBreakdown());
    const router = render();
    await generate();

    // delete one task first: only the final approved list is saved
    fireEvent.click(
      within(card("Implement signup API")).getByRole("button", { name: /Actions for/ })
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Remove" })
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    const save = screen.getByRole("button", { name: "Save tasks" });
    fireEvent.click(save);
    fireEvent.click(save);
    fireEvent.click(save);
    expect(taskBreakdownService.saveTaskBreakdown).toHaveBeenCalledTimes(1);
    expect(vi.mocked(taskBreakdownService.saveTaskBreakdown).mock.calls[0][0]).toEqual({
      draftId: expect.any(String),
      title: "User Authentication System",
      requirement: REQUIREMENT,
      tasks: [GENERATED.tasks[0]],
    });

    resolve(savedBreakdown({ tasks: [{ ...GENERATED.tasks[0], id: "t0", taskKey: null }] }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/ai-planner/b1"));
    expect(
      await screen.findByText(/Saved “User Authentication System” with 1 tasks/)
    ).toBeInTheDocument();
  });

  it("refuses to save an empty breakdown", async () => {
    render();
    await generate();
    for (const title of ["Create user model", "Implement signup API"]) {
      fireEvent.click(within(card(title)).getByRole("button", { name: /Actions for/ }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
      fireEvent.click(
        within(await screen.findByRole("dialog")).getByRole("button", { name: "Remove" })
      );
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    }
    expect(screen.getByText("No tasks yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save tasks" })).not.toBeInTheDocument();
    expect(taskBreakdownService.saveTaskBreakdown).not.toHaveBeenCalled();
  });

  it("loads a saved breakdown, updates it and lists it", async () => {
    vi.mocked(taskBreakdownService.getTaskBreakdownById).mockResolvedValue(savedBreakdown());
    vi.mocked(taskBreakdownService.updateTaskBreakdown).mockResolvedValue(
      savedBreakdown({ title: "Auth v2" })
    );
    vi.mocked(taskBreakdownService.getTaskBreakdowns).mockResolvedValue({
      items: [
        {
          id: "b1",
          title: "User Authentication System",
          requirement: REQUIREMENT,
          taskCount: 2,
          importedCount: 0,
          totalHours: 5,
          importedProject: null,
          createdAt: "",
          updatedAt: "",
        },
      ],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
    render("/ai-planner/b1");

    expect(await screen.findByRole("heading", { name: "Create user model" })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /User Authentication System/ })).toHaveAttribute(
      "aria-current",
      "page"
    );
    // nothing changed yet
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();

    fireEvent.change(screen.getByRole("textbox", { name: "Breakdown title" }), {
      target: { value: "Auth v2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(taskBreakdownService.updateTaskBreakdown).toHaveBeenCalledWith("b1", {
        title: "Auth v2",
        requirement: REQUIREMENT,
        tasks: GENERATED.tasks.map((t, i) => ({ id: `t${i}`, ...t })),
      })
    );
    expect(await screen.findByText("Changes saved.")).toBeInTheDocument();
  });

  it("shows a not-found page for someone else's breakdown", async () => {
    vi.mocked(taskBreakdownService.getTaskBreakdownById).mockRejectedValue(
      new HttpError(404, "Breakdown not found")
    );
    render("/ai-planner/other");
    expect(await screen.findByText("Breakdown not found")).toBeInTheDocument();
  });
});
