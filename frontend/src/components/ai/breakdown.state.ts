import type {
  BreakdownTaskFields,
  GeneratedBreakdown,
  SaveBreakdownTaskInput,
  TaskBreakdown,
} from "../../types/taskBreakdown.types";

// Client-side draft of a task breakdown. Everything here is local until the user
// clicks Save; the server is only written to by the save handlers.

export interface DraftTask extends BreakdownTaskFields {
  // stable client id: edits, deletes and regenerations target exactly one task
  uid: string;
  // id of the saved task (keeps the link to an imported issue on update)
  id?: string;
  taskKey: string | null;
  // added by hand and never confirmed: cancelling its first edit removes it
  isNew?: boolean;
}

export interface BreakdownDraft {
  // null until the breakdown has been saved once
  breakdownId: string | null;
  // idempotency key for the first save (a repeated save returns the same record)
  draftId: string;
  title: string;
  requirement: string;
  tasks: DraftTask[];
  // there are changes the server doesn't have
  dirty: boolean;
}

export type DraftAction =
  | { type: "setRequirement"; requirement: string }
  | { type: "loadGenerated"; breakdown: GeneratedBreakdown; requirement: string }
  | { type: "loadSaved"; breakdown: TaskBreakdown }
  | { type: "setTitle"; title: string }
  | { type: "updateTask"; uid: string; fields: BreakdownTaskFields }
  | { type: "replaceTask"; uid: string; fields: BreakdownTaskFields }
  | { type: "addTask"; uid?: string }
  | { type: "removeTask"; uid: string };

export const newUid = (): string => crypto.randomUUID();

const fromFields = (fields: BreakdownTaskFields, uid = newUid()): DraftTask => ({
  uid,
  taskKey: null,
  ...fields,
  acceptanceCriteria: [...fields.acceptanceCriteria],
});

export const emptyTask = (): BreakdownTaskFields => ({
  title: "",
  description: "",
  priority: "medium",
  estimatedHours: 1,
  acceptanceCriteria: [],
  status: "todo",
});

export function createDraft(saved?: TaskBreakdown): BreakdownDraft {
  if (!saved) {
    return {
      breakdownId: null,
      draftId: newUid(),
      title: "",
      requirement: "",
      tasks: [],
      dirty: false,
    };
  }
  return {
    breakdownId: saved.id,
    draftId: saved.draftId,
    title: saved.title,
    requirement: saved.requirement,
    tasks: saved.tasks.map(({ id, taskKey, ...fields }) => ({
      ...fromFields(fields),
      id,
      taskKey,
    })),
    dirty: false,
  };
}

const mapTask = (
  state: BreakdownDraft,
  uid: string,
  change: (task: DraftTask) => DraftTask
): BreakdownDraft => ({
  ...state,
  dirty: true,
  tasks: state.tasks.map((task) => (task.uid === uid ? change(task) : task)),
});

export function draftReducer(state: BreakdownDraft, action: DraftAction): BreakdownDraft {
  switch (action.type) {
    case "setRequirement":
      // typing a first requirement isn't worth an "unsaved changes" prompt; editing
      // one that belongs to a breakdown is
      return {
        ...state,
        requirement: action.requirement,
        dirty: state.dirty || state.tasks.length > 0,
      };

    case "loadGenerated":
      // a fresh AI result replaces the tasks; a breakdown that was saved stays the
      // same record (its next save updates it)
      return {
        ...state,
        requirement: action.requirement,
        title: action.breakdown.title,
        tasks: action.breakdown.tasks.map((fields) => fromFields(fields)),
        // nothing generated is on the server until the user saves
        dirty: true,
      };

    case "loadSaved":
      return createDraft(action.breakdown);

    case "setTitle":
      return { ...state, title: action.title, dirty: true };

    case "updateTask":
      return mapTask(state, action.uid, (task) => ({
        ...task,
        ...action.fields,
        acceptanceCriteria: [...action.fields.acceptanceCriteria],
        isNew: false,
      }));

    case "replaceTask":
      // a regenerated task is new work: it no longer refers to an imported issue
      return mapTask(state, action.uid, (task) => ({
        ...fromFields(action.fields, task.uid),
      }));

    case "addTask":
      return {
        ...state,
        dirty: true,
        tasks: [...state.tasks, { ...fromFields(emptyTask(), action.uid), isNew: true }],
      };

    case "removeTask":
      return {
        ...state,
        dirty: true,
        tasks: state.tasks.filter((task) => task.uid !== action.uid),
      };
  }
}

// what the save endpoints receive: only the tasks currently in the draft, never
// anything still being typed into an unconfirmed new task
export function toSaveTasks(tasks: DraftTask[]): SaveBreakdownTaskInput[] {
  return tasks
    .filter((task) => !task.isNew)
    .map((task) => ({
      ...(task.id ? { id: task.id } : {}),
      title: task.title.trim(),
      description: task.description.trim(),
      priority: task.priority,
      estimatedHours: task.estimatedHours,
      acceptanceCriteria: task.acceptanceCriteria,
      status: task.status,
    }));
}

export const totalHours = (tasks: DraftTask[]) =>
  tasks.filter((task) => !task.isNew).reduce((sum, task) => sum + task.estimatedHours, 0);
