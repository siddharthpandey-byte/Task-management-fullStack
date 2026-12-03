import { useEffect, useReducer, useRef, useState, type FormEvent } from "react";
import { Link, useBlocker, useLocation, useNavigate, useParams } from "react-router";
import { getErrorMessage, isRequestCanceled, toHttpError } from "../../api/api.helper";
import { aiService } from "../../api/services/ai.service";
import { taskBreakdownService } from "../../api/services/taskBreakdown.service";
import {
  createDraft,
  draftReducer,
  newUid,
  toSaveTasks,
  totalHours,
  type DraftTask,
} from "../../components/ai/breakdown.state";
import { ImportToProjectModal } from "../../components/ai/ImportToProjectModal";
import { SavedBreakdownList } from "../../components/ai/SavedBreakdownList";
import { TaskDraftCard } from "../../components/ai/TaskDraftCard";
import { formatHours } from "../../utils/breakdown.helper";
import styles from "../../components/ai/AiPlanner.module.css";
import { APP_NAME } from "../../components/Logo";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { buttonClass } from "../../components/ui/Button/buttonClass";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog";
import { EmptyState } from "../../components/ui/EmptyState";
import { ErrorState } from "../../components/ui/ErrorState";
import { Icon } from "../../components/ui/Icon";
import { PageHeader } from "../../components/ui/PageHeader";
import { Spinner } from "../../components/ui/Spinner";
import { TextArea } from "../../components/ui/TextArea";
import { TextField } from "../../components/ui/TextField";
import { AI_LIMITS, AI_REQUIREMENT_EXAMPLE } from "../../constants/ai.constant";
import { aiBreakdownPath, ROUTES } from "../../constants/route.constant";
import { useTaskBreakdown } from "../../hooks/useTaskBreakdowns";
import type { TaskBreakdown } from "../../types/taskBreakdown.types";
import { breakdownTitleSchema, requirementSchema } from "../../validation/taskBreakdown.schemas";

interface Notice {
  variant: "success" | "error";
  text: string;
}

// friendlier wording for the failures people actually hit while generating
function generationError(error: unknown): string {
  const { status, message } = toHttpError(error);
  if (status === 0) {
    return "Couldn't reach the server. Check your connection and try again. Your draft is still here.";
  }
  if (status === 429) return message;
  if (status === 502) return `${message} AI output can vary, so trying again usually works.`;
  return message;
}

export default function AiPlannerPage() {
  const { id = "" } = useParams();
  const { data, error, reload } = useTaskBreakdown(id);

  if (id && (error?.status === 404 || error?.status === 400)) {
    return (
      <ErrorState
        code="404"
        title="Breakdown not found"
        text="This breakdown doesn't exist, was deleted, or belongs to someone else."
        actions={
          <Link to={ROUTES.AI_PLANNER} className={buttonClass({ variant: "primary" })}>
            New breakdown
          </Link>
        }
      />
    );
  }

  if (id && !data) {
    return error ? (
      <div className={styles.page}>
        <Alert variant="error" title="Couldn't load this breakdown">
          {error.message}{" "}
          <button type="button" className={styles.inlineLink} onClick={reload}>
            Try again
          </button>
        </Alert>
      </div>
    ) : (
      <div className={styles.loading}>
        <Spinner size="lg" label="Loading breakdown…" />
      </div>
    );
  }

  // a new key = a fresh workspace (and draft state) per breakdown
  return <Workspace key={id || "new"} saved={id ? data : undefined} />;
}

type Confirm =
  { kind: "regenerate" } | { kind: "deleteTask"; task: DraftTask } | { kind: "deleteBreakdown" };

function Workspace({ saved }: { saved?: TaskBreakdown }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [draft, dispatch] = useReducer(draftReducer, saved, createDraft);
  // the server copy, for the import dialog (which works on saved task ids)
  const [savedCopy, setSavedCopy] = useState(saved);

  const [requirementError, setRequirementError] = useState("");
  const [titleError, setTitleError] = useState("");
  const [generating, setGenerating] = useState(false);
  const [regeneratingUid, setRegeneratingUid] = useState<string | null>(null);
  const [editing, setEditing] = useState<Set<string>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(() => {
    const text = (location.state as { notice?: string } | null)?.notice;
    return text ? { variant: "success", text } : null;
  });

  const abortRef = useRef<AbortController | null>(null);
  // a ref, so a double click can't start a second save before the re-render
  const savingRef = useRef(false);
  // set right before navigating away on purpose (after save / delete)
  const leavingRef = useRef(false);

  const isSaved = draft.breakdownId !== null;
  const busy = generating || saving;
  const tasks = draft.tasks;
  const hasTasks = tasks.length > 0;

  // --- leaving with unsaved work ------------------------------------------------
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      draft.dirty && !leavingRef.current && currentLocation.pathname !== nextLocation.pathname
  );
  useEffect(() => {
    if (!draft.dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [draft.dirty]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const setTaskEditing = (uid: string, on: boolean) =>
    setEditing((prev) => {
      const next = new Set(prev);
      if (on) next.add(uid);
      else next.delete(uid);
      return next;
    });

  // --- generate -----------------------------------------------------------------
  const runGenerate = async (requirement: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setGenerating(true);
    setNotice(null);
    try {
      const breakdown = await aiService.generateTasks(requirement, controller.signal);
      dispatch({ type: "loadGenerated", breakdown, requirement });
      setEditing(new Set());
      setTitleError("");
    } catch (error) {
      if (isRequestCanceled(error)) return;
      setNotice({ variant: "error", text: generationError(error) });
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setGenerating(false);
      }
    }
  };

  const generate = (event?: FormEvent) => {
    event?.preventDefault();
    if (busy) return;
    const parsed = requirementSchema.safeParse(draft.requirement);
    if (!parsed.success) {
      setRequirementError(parsed.error.issues[0].message);
      return;
    }
    // replacing a draft the user worked on (or a saved breakdown) needs a yes
    if (hasTasks && (draft.dirty || isSaved)) {
      setConfirm({ kind: "regenerate" });
      return;
    }
    void runGenerate(parsed.data);
  };

  const cancelGenerate = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setGenerating(false);
  };

  // --- one task -----------------------------------------------------------------
  const regenerateTask = async (task: DraftTask) => {
    const parsed = requirementSchema.safeParse(draft.requirement);
    if (!parsed.success) {
      setRequirementError(parsed.error.issues[0].message);
      return;
    }
    setRegeneratingUid(task.uid);
    setNotice(null);
    try {
      const fields = await aiService.regenerateTask({
        requirement: parsed.data,
        otherTaskTitles: tasks.filter((t) => t.uid !== task.uid && !t.isNew).map((t) => t.title),
        task: { title: task.title, description: task.description },
      });
      dispatch({ type: "replaceTask", uid: task.uid, fields });
    } catch (error) {
      setNotice({ variant: "error", text: generationError(error) });
    } finally {
      setRegeneratingUid(null);
    }
  };

  const addTask = () => {
    const uid = newUid();
    dispatch({ type: "addTask", uid });
    setTaskEditing(uid, true);
  };

  const cancelEdit = (task: DraftTask) => {
    setTaskEditing(task.uid, false);
    // a task added by hand and never saved disappears again
    if (task.isNew) dispatch({ type: "removeTask", uid: task.uid });
  };

  // --- save ---------------------------------------------------------------------
  const save = async () => {
    if (savingRef.current || generating) return;
    setNotice(null);
    if (editing.size > 0) {
      setNotice({ variant: "error", text: "Save or cancel the task you're editing first." });
      return;
    }
    const title = breakdownTitleSchema.safeParse(draft.title);
    const requirement = requirementSchema.safeParse(draft.requirement);
    if (!title.success) setTitleError(title.error.issues[0].message);
    if (!requirement.success) setRequirementError(requirement.error.issues[0].message);
    const toSave = toSaveTasks(tasks);
    if (toSave.length === 0) {
      setNotice({ variant: "error", text: "Add at least one task before saving." });
      return;
    }
    if (!title.success || !requirement.success) return;

    savingRef.current = true;
    setSaving(true);
    const input = { title: title.data, requirement: requirement.data, tasks: toSave };
    try {
      if (draft.breakdownId) {
        const updated = await taskBreakdownService.updateTaskBreakdown(draft.breakdownId, input);
        dispatch({ type: "loadSaved", breakdown: updated });
        setSavedCopy(updated);
        setNotice({ variant: "success", text: "Changes saved." });
        setRefreshKey((n) => n + 1);
      } else {
        const created = await taskBreakdownService.saveTaskBreakdown({
          ...input,
          draftId: draft.draftId,
        });
        leavingRef.current = true;
        navigate(aiBreakdownPath(created.id), {
          replace: true,
          state: { notice: `Saved “${created.title}” with ${created.tasks.length} tasks.` },
        });
      }
    } catch (error) {
      setNotice({ variant: "error", text: getErrorMessage(error) });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  // --- render -------------------------------------------------------------------
  const requirementLength = draft.requirement.length;
  const pendingImport = savedCopy?.tasks.filter((t) => !t.taskKey).length ?? 0;

  return (
    <div className={styles.page}>
      <title>{`${draft.title || "AI Task Generator"} · ${APP_NAME}`}</title>
      <PageHeader
        title={
          <span className={styles.heading}>
            <Icon name="sparkle" size={22} className={styles.headingIcon} /> AI Task Generator
          </span>
        }
        description="Describe a feature and get a breakdown of development tasks with priorities, estimates and acceptance criteria. Review and edit everything, then save it, and optionally turn it into issues in a project."
        actions={
          isSaved ? (
            <Link to={ROUTES.AI_PLANNER} className={buttonClass({ variant: "secondary" })}>
              <Icon name="plus" size={16} /> New breakdown
            </Link>
          ) : undefined
        }
      />

      <div className={styles.layout}>
        <div className={styles.main}>
          {notice && <Alert variant={notice.variant}>{notice.text}</Alert>}

          <form className={styles.requirementCard} onSubmit={generate} noValidate>
            <TextArea
              label="Feature requirement"
              rows={5}
              value={draft.requirement}
              maxLength={AI_LIMITS.REQUIREMENT_MAX}
              placeholder={`e.g. ${AI_REQUIREMENT_EXAMPLE}`}
              disabled={generating}
              error={requirementError}
              hint={
                <span className={styles.counter}>
                  {requirementLength}/{AI_LIMITS.REQUIREMENT_MAX}
                </span>
              }
              onChange={(event) => {
                dispatch({ type: "setRequirement", requirement: event.target.value });
                setRequirementError("");
              }}
            />
            <div className={styles.requirementActions}>
              <Button
                type="submit"
                loading={generating}
                disabled={busy || regeneratingUid !== null}
                iconBefore={<Icon name="sparkle" size={16} />}
              >
                {generating ? "Generating…" : hasTasks ? "Regenerate all" : "Generate tasks"}
              </Button>
              {generating && (
                <Button variant="ghost" onClick={cancelGenerate}>
                  Cancel
                </Button>
              )}
              {!draft.requirement && !generating && (
                <button
                  type="button"
                  className={styles.inlineLink}
                  onClick={() =>
                    dispatch({ type: "setRequirement", requirement: AI_REQUIREMENT_EXAMPLE })
                  }
                >
                  Use an example
                </button>
              )}
              {hasTasks && !generating && (
                <span className={styles.muted}>Regenerating replaces the tasks below.</span>
              )}
            </div>
          </form>

          {generating ? (
            <GeneratingState />
          ) : !hasTasks ? (
            <EmptyState
              icon="sparkle"
              title={isSaved ? "This breakdown has no tasks" : "No tasks yet"}
              text="Describe a feature above and generate a breakdown, or add tasks by hand."
              actions={
                <Button
                  variant="secondary"
                  iconBefore={<Icon name="plus" size={16} />}
                  onClick={addTask}
                >
                  Add task
                </Button>
              }
            />
          ) : (
            <section className={styles.breakdown} aria-label="Task breakdown">
              {draft.dirty && (
                <div className={styles.draftBanner} role="status">
                  <Icon name="info" size={16} />
                  {isSaved
                    ? "You have unsaved changes."
                    : "Draft — not saved yet. Review and edit the tasks, then save them."}
                </div>
              )}

              <div className={styles.breakdownHeader}>
                <TextField
                  label="Breakdown title"
                  value={draft.title}
                  maxLength={AI_LIMITS.BREAKDOWN_TITLE_MAX}
                  error={titleError}
                  disabled={saving}
                  onChange={(event) => {
                    dispatch({ type: "setTitle", title: event.target.value });
                    setTitleError("");
                  }}
                />
                <p className={styles.summary}>
                  {tasks.length} {tasks.length === 1 ? "task" : "tasks"} ·{" "}
                  {formatHours(totalHours(tasks))} estimated
                  {savedCopy?.importedProject && ` · added to ${savedCopy.importedProject.key}`}
                </p>
              </div>

              <ol className={styles.taskList}>
                {tasks.map((task, index) => (
                  <TaskDraftCard
                    key={task.uid}
                    task={task}
                    index={index}
                    editing={editing.has(task.uid)}
                    regenerating={regeneratingUid === task.uid}
                    busy={busy || (regeneratingUid !== null && regeneratingUid !== task.uid)}
                    onEdit={() => setTaskEditing(task.uid, true)}
                    onCancelEdit={() => cancelEdit(task)}
                    onSave={(fields) => {
                      dispatch({ type: "updateTask", uid: task.uid, fields });
                      setTaskEditing(task.uid, false);
                    }}
                    onDelete={() => setConfirm({ kind: "deleteTask", task })}
                    onRegenerate={() => regenerateTask(task)}
                  />
                ))}
              </ol>

              <div className={styles.toolbar}>
                <Button
                  variant="secondary"
                  iconBefore={<Icon name="plus" size={16} />}
                  disabled={busy || tasks.length >= AI_LIMITS.TASKS_MAX}
                  onClick={addTask}
                >
                  Add task
                </Button>
                <div className={styles.toolbarEnd}>
                  {isSaved && (
                    <>
                      <Button
                        variant="ghost"
                        disabled={busy}
                        onClick={() => setConfirm({ kind: "deleteBreakdown" })}
                      >
                        Delete
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={busy || draft.dirty || pendingImport === 0}
                        title={
                          draft.dirty
                            ? "Save your changes first"
                            : pendingImport === 0
                              ? "Every task is already an issue"
                              : undefined
                        }
                        onClick={() => setImportOpen(true)}
                      >
                        Create issues in project
                      </Button>
                    </>
                  )}
                  <Button
                    onClick={save}
                    loading={saving}
                    disabled={generating || regeneratingUid !== null || (isSaved && !draft.dirty)}
                  >
                    {isSaved ? "Save changes" : "Save tasks"}
                  </Button>
                </div>
              </div>
            </section>
          )}
        </div>

        <aside className={styles.side}>
          <SavedBreakdownList refreshKey={refreshKey} />
        </aside>
      </div>

      {confirm?.kind === "regenerate" && (
        <ConfirmDialog
          title="Replace the current tasks?"
          confirmLabel="Regenerate"
          appearance="danger"
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            setConfirm(null);
            void runGenerate(draft.requirement.trim());
          }}
        >
          <p>
            A new breakdown replaces all {tasks.length} tasks below, including your edits.
            {isSaved
              ? " The saved version stays as it is until you save again."
              : " This draft hasn't been saved."}
          </p>
        </ConfirmDialog>
      )}

      {confirm?.kind === "deleteTask" && (
        <ConfirmDialog
          title="Remove this task?"
          confirmLabel="Remove"
          appearance="danger"
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            dispatch({ type: "removeTask", uid: confirm.task.uid });
            setTaskEditing(confirm.task.uid, false);
            setConfirm(null);
          }}
        >
          <p>
            “{confirm.task.title || "Untitled task"}” will be removed from this breakdown.
            {confirm.task.taskKey &&
              ` The issue ${confirm.task.taskKey} stays in its project.`}{" "}
            Nothing changes on the server until you save.
          </p>
        </ConfirmDialog>
      )}

      {confirm?.kind === "deleteBreakdown" && draft.breakdownId && (
        <ConfirmDialog
          title="Delete this breakdown?"
          confirmLabel="Delete"
          appearance="danger"
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            await taskBreakdownService.deleteTaskBreakdown(draft.breakdownId!);
            leavingRef.current = true;
            navigate(ROUTES.AI_PLANNER, {
              replace: true,
              state: { notice: `Deleted “${draft.title}”.` },
            });
          }}
        >
          <p>
            “{draft.title}” will be permanently deleted. Issues already created from it stay in
            their projects.
          </p>
        </ConfirmDialog>
      )}

      {importOpen && savedCopy && (
        <ImportToProjectModal
          breakdown={savedCopy}
          onClose={() => setImportOpen(false)}
          onImported={(result) => {
            setImportOpen(false);
            setSavedCopy(result.breakdown);
            dispatch({ type: "loadSaved", breakdown: result.breakdown });
            setRefreshKey((n) => n + 1);
            setNotice({
              variant: "success",
              text: result.created.length
                ? `Created ${result.created.join(", ")}.`
                : "These tasks were already added to the project.",
            });
          }}
        />
      )}

      {blocker.state === "blocked" && (
        <ConfirmDialog
          title="Leave without saving?"
          confirmLabel="Leave"
          appearance="danger"
          onClose={() => blocker.reset()}
          onConfirm={async () => blocker.proceed()}
        >
          <p>Your task breakdown has unsaved changes. If you leave now, they'll be lost.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function GeneratingState() {
  return (
    <div className={styles.generating} role="status" aria-live="polite">
      <div className={styles.generatingLabel}>
        <Spinner size="sm" />
        <span>Breaking the requirement down into tasks… this can take up to a minute.</span>
      </div>
      <ul className={styles.skeletonList} aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <li key={i} className={styles.skeletonCard}>
            <span className={styles.skeletonLine} style={{ width: "45%" }} />
            <span className={styles.skeletonLine} style={{ width: "90%" }} />
            <span className={styles.skeletonLine} style={{ width: "70%" }} />
          </li>
        ))}
      </ul>
    </div>
  );
}
