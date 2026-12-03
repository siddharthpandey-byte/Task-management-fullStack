import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { getErrorMessage } from "../../api/api.helper";
import { taskService } from "../../api/services/task.service";
import { APP_NAME } from "../../components/Logo";
import { ProjectTile } from "../../components/projects/ProjectTile";
import { LabelInput } from "../../components/tasks/LabelInput";
import {
  PriorityIcon,
  StatusLozenge,
  TaskTypeIcon,
  DueDate,
} from "../../components/tasks/TaskMeta";
import { TaskFormModal } from "../../components/tasks/TaskFormModal";
import { ActionMenu, type ActionMenuItem } from "../../components/ui/ActionMenu";
import { Alert } from "../../components/ui/Alert";
import { Avatar } from "../../components/ui/Avatar";
import { Button } from "../../components/ui/Button";
import { buttonClass } from "../../components/ui/Button/buttonClass";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog";
import { ErrorState } from "../../components/ui/ErrorState";
import { Icon } from "../../components/ui/Icon";
import { Lozenge } from "../../components/ui/Lozenge";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { TextArea } from "../../components/ui/TextArea";
import { TextField } from "../../components/ui/TextField";
import { UserPicker } from "../../components/ui/UserPicker";
import { projectTasksPath, ROUTES } from "../../constants/route.constant";
import {
  ESTIMATE_LIMITS,
  TASK_KEY_REGEX,
  TASK_LIMITS,
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  TASK_TYPES,
  TASK_TYPE_LABELS,
} from "../../constants/task.constant";
import { useProject } from "../../hooks/useProjects";
import { useTask } from "../../hooks/useTasks";
import type { Task, UpdateTaskInput } from "../../types/task.types";
import { formatHours } from "../../utils/breakdown.helper";
import { dueState, formatDateTime, toDayString } from "../../utils/task.helper";
import styles from "./TaskDetail.module.css";

// how long a field glows after it saves
const SAVED_FLASH_MS = 1200;

const options = <T extends string>(values: readonly T[], labels: Record<T, string>) =>
  values.map((value) => ({ value, label: labels[value] }));

function TaskDetailSkeleton() {
  return (
    <div className={styles.page} role="status" aria-busy="true">
      <span className="visually-hidden">Loading task…</span>
      <div className={styles.hero}>
        <Skeleton width={260} height={14} />
        <Skeleton width="70%" height={30} style={{ marginTop: 14 }} />
      </div>
      <div className={styles.grid}>
        <div className={styles.main}>
          <Skeleton shape="block" height={180} />
          <Skeleton shape="block" height={120} />
        </div>
        <div className={styles.side}>
          <Skeleton width={180} height={36} />
          <Skeleton shape="block" height={320} />
        </div>
      </div>
    </div>
  );
}

export default function TaskDetailPage() {
  const { taskKey = "" } = useParams();
  const key = taskKey.toUpperCase();
  const validKey = TASK_KEY_REGEX.test(key);
  const { data: task, error, reload, setData } = useTask(validKey ? key : "");

  if (!validKey || error?.status === 404 || error?.status === 400) {
    return (
      <ErrorState
        code="404"
        title="Task not found"
        text="This task doesn't exist, was deleted, or you don't have access to it."
        actions={
          <Link to={ROUTES.TASKS} className={buttonClass({ variant: "primary" })}>
            Back to tasks
          </Link>
        }
      />
    );
  }

  if (!task) {
    return error ? (
      <div className={styles.page}>
        <Alert variant="error" title="Couldn't load this task">
          {error.message}{" "}
          <button type="button" className={styles.inlineLink} onClick={reload}>
            Try again
          </button>
        </Alert>
      </div>
    ) : (
      <TaskDetailSkeleton />
    );
  }

  return <TaskView task={task} onChange={setData} />;
}

function TaskView({ task, onChange }: { task: Task; onChange: (task: Task) => void }) {
  const navigate = useNavigate();
  const {
    data: project,
    error: projectError,
    reload: reloadProject,
  } = useProject(task.project.key);
  // inline saves run one at a time, in the order they were made: each PATCH
  // starts after the previous one settles, so the last response always
  // reflects every change and no error is lost
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve());
  const [pendingSaves, setPendingSaves] = useState(0);
  const saving = pendingSaves > 0;
  // bumped when a save fails so the date and estimate fields reset to the
  // saved value instead of keeping what the server rejected
  const [resetNonce, setResetNonce] = useState(0);
  const [saveError, setSaveError] = useState("");
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // the field that just saved, so it can glow briefly as confirmation
  const [savedField, setSavedField] = useState<keyof UpdateTaskInput | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(flashTimer.current), []);

  const { canEdit, canDelete } = task.permissions;
  const archived = task.project.status === "archived";

  // every inline field PATCHes just itself; the server response replaces local state
  const save = (input: UpdateTaskInput): Promise<boolean> => {
    setPendingSaves((n) => n + 1);
    setSaveError("");
    const run = saveQueue.current.then(async () => {
      try {
        onChange(await taskService.update(task.key, input));
        const field = Object.keys(input)[0] as keyof UpdateTaskInput | undefined;
        clearTimeout(flashTimer.current);
        setSavedField(field ?? null);
        flashTimer.current = setTimeout(() => setSavedField(null), SAVED_FLASH_MS);
        return true;
      } catch (err) {
        setSaveError(getErrorMessage(err));
        setResetNonce((n) => n + 1);
        return false;
      } finally {
        setPendingSaves((n) => n - 1);
      }
    });
    saveQueue.current = run;
    return run;
  };

  const menu: ActionMenuItem[] = [];
  if (canEdit)
    menu.push({ label: "Edit all fields", icon: "edit", onSelect: () => setEditing(true) });
  if (canDelete)
    menu.push({ label: "Delete", icon: "trash", danger: true, onSelect: () => setDeleting(true) });

  const flash = (...fields: (keyof UpdateTaskInput)[]) =>
    savedField && fields.includes(savedField) ? styles.saved : "";

  return (
    <div className={styles.page}>
      <title>{`[${task.key}] ${task.title} · ${APP_NAME}`}</title>

      <header className={styles.hero} data-status={task.status}>
        <nav aria-label="Breadcrumb">
          <ol className={styles.crumbs}>
            <li>
              <Link to={ROUTES.PROJECTS}>Projects</Link>
            </li>
            <li>
              <Link to={projectTasksPath(task.project.key)} className={styles.crumbProject}>
                <ProjectTile projectKey={task.project.key} />
                {task.project.name}
              </Link>
            </li>
            <li className={styles.crumbKey}>
              <TaskTypeIcon type={task.type} />
              <span aria-current="page">{task.key}</span>
            </li>
          </ol>
        </nav>
        <div className={flash("title")}>
          <InlineTitle
            task={task}
            canEdit={canEdit}
            saving={saving}
            onSave={(title) => save({ title })}
          />
        </div>
        <div className={styles.heroMeta}>
          <StatusLozenge status={task.status} />
          <PriorityIcon priority={task.priority} withLabel />
          {task.assignee && <PersonValue person={task.assignee} empty="" />}
        </div>
      </header>

      {archived && (
        <Alert variant="info">This task belongs to an archived project and is read-only.</Alert>
      )}
      {!archived && !canEdit && (
        <Alert variant="info">You can view this task. Only project members can change it.</Alert>
      )}
      {saveError && <Alert variant="error">{saveError}</Alert>}

      <div className={styles.grid}>
        <div className={styles.main}>
          <div className={`${styles.card} ${flash("description")}`}>
            <InlineDescription
              task={task}
              canEdit={canEdit}
              saving={saving}
              onSave={(description) => save({ description })}
            />
          </div>
          <div className={`${styles.card} ${flash("acceptanceCriteria")}`}>
            <InlineCriteria
              task={task}
              canEdit={canEdit}
              saving={saving}
              onSave={(acceptanceCriteria) => save({ acceptanceCriteria })}
            />
          </div>
        </div>

        <aside className={styles.side} aria-label="Task details">
          <div className={`${styles.sideTop} ${flash("status")}`} data-status={task.status}>
            {canEdit ? (
              <Select
                label="Status"
                hideLabel
                className={styles.statusSelect}
                value={task.status}
                disabled={saving}
                options={options(TASK_STATUSES, TASK_STATUS_LABELS)}
                onChange={(event) => save({ status: event.target.value as Task["status"] })}
              />
            ) : (
              <StatusLozenge status={task.status} />
            )}
            <ActionMenu label={`More actions for ${task.key}`} items={menu} />
          </div>

          <section className={styles.details}>
            <h2 className={styles.detailsTitle}>
              <Icon name="info" size={16} />
              Details
            </h2>

            <DetailRow label="Assignee" flash={flash("assigneeId")}>
              {canEdit ? (
                <>
                  <UserPicker
                    label="Assignee"
                    value={task.assignee ? [task.assignee] : []}
                    candidates={project?.members ?? []}
                    placeholder="Unassigned"
                    disabled={saving}
                    error={projectError ? "Couldn't load the project's people" : undefined}
                    onChange={(people) => save({ assigneeId: people[0]?.id ?? null })}
                  />
                  {projectError && (
                    <button type="button" className={styles.inlineLink} onClick={reloadProject}>
                      Try again
                    </button>
                  )}
                </>
              ) : (
                <PersonValue person={task.assignee} empty="Unassigned" />
              )}
            </DetailRow>

            <DetailRow label="Reporter">
              <PersonValue person={task.reporter} empty="—" />
            </DetailRow>

            <DetailRow label="Priority" flash={flash("priority")}>
              {canEdit ? (
                <Select
                  label="Priority"
                  hideLabel
                  value={task.priority}
                  disabled={saving}
                  options={options(TASK_PRIORITIES, TASK_PRIORITY_LABELS)}
                  onChange={(event) => save({ priority: event.target.value as Task["priority"] })}
                />
              ) : (
                <PriorityIcon priority={task.priority} withLabel />
              )}
            </DetailRow>

            <DetailRow label="Work type" flash={flash("type")}>
              {canEdit ? (
                <Select
                  label="Work type"
                  hideLabel
                  value={task.type}
                  disabled={saving}
                  options={options(TASK_TYPES, TASK_TYPE_LABELS)}
                  onChange={(event) => save({ type: event.target.value as Task["type"] })}
                />
              ) : (
                <span className={styles.inline}>
                  <TaskTypeIcon type={task.type} /> {TASK_TYPE_LABELS[task.type]}
                </span>
              )}
            </DetailRow>

            <DetailRow label="Due date" flash={flash("dueDate")}>
              {canEdit ? (
                <DueDateField
                  key={`${task.dueDate ?? "none"}:${resetNonce}`}
                  task={task}
                  disabled={saving}
                  onSave={(dueDate) => save({ dueDate })}
                />
              ) : (
                <DueDate task={task} />
              )}
            </DetailRow>

            <DetailRow label="Estimate" flash={flash("estimateHours")}>
              {canEdit ? (
                <EstimateField
                  key={`${task.estimateHours ?? "none"}:${resetNonce}`}
                  task={task}
                  disabled={saving}
                  onSave={(estimateHours) => save({ estimateHours })}
                />
              ) : task.estimateHours ? (
                <span>{formatHours(task.estimateHours)}</span>
              ) : (
                <span className={styles.muted}>None</span>
              )}
            </DetailRow>

            <DetailRow label="Labels" flash={flash("labels")}>
              {canEdit ? (
                <LabelInput
                  label="Labels"
                  value={task.labels}
                  disabled={saving}
                  onChange={(labels) => save({ labels })}
                />
              ) : task.labels.length > 0 ? (
                <span className={styles.labels}>
                  {task.labels.map((label) => (
                    <Lozenge key={label}>{label}</Lozenge>
                  ))}
                </span>
              ) : (
                <span className={styles.muted}>None</span>
              )}
            </DetailRow>
          </section>

          <dl className={styles.dates} aria-label="Timeline">
            <div>
              <dt>Created</dt>
              <dd>{formatDateTime(task.createdAt)}</dd>
            </div>
            <div>
              <dt>Updated</dt>
              <dd>{formatDateTime(task.updatedAt)}</dd>
            </div>
            {task.completedAt && (
              <div>
                <dt>Resolved</dt>
                <dd>{formatDateTime(task.completedAt)}</dd>
              </div>
            )}
          </dl>
        </aside>
      </div>

      {editing && (
        <TaskFormModal
          mode="edit"
          task={task}
          onClose={() => setEditing(false)}
          onSaved={(updated) => {
            setEditing(false);
            onChange(updated);
          }}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title={`Delete ${task.key}?`}
          confirmLabel="Delete"
          appearance="danger"
          onConfirm={async () => {
            await taskService.remove(task.key);
            navigate(projectTasksPath(task.project.key), { replace: true });
          }}
          onClose={() => setDeleting(false)}
        >
          <p>
            “{task.title}” will be permanently deleted. This can't be undone, and its key won't be
            reused.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function DetailRow({
  label,
  flash = "",
  children,
}: {
  label: string;
  flash?: string;
  children: ReactNode;
}) {
  return (
    <div className={`${styles.row} ${flash}`}>
      <span className={styles.rowLabel} aria-hidden="true">
        {label}
      </span>
      <div className={styles.rowValue}>{children}</div>
    </div>
  );
}

function PersonValue({ person, empty }: { person: Task["assignee"]; empty: string }) {
  if (!person) return <span className={styles.muted}>{empty}</span>;
  return (
    <span className={styles.inline}>
      <Avatar name={person.name} inactive={!person.isActive} />
      <span>{person.name}</span>
    </span>
  );
}

function DueDateField({
  task,
  disabled,
  onSave,
}: {
  task: Task;
  disabled: boolean;
  onSave: (dueDate: string | null) => void;
}) {
  const initial = toDayString(task.dueDate);
  const [value, setValue] = useState(initial);
  const commit = () => {
    if (value !== initial) onSave(value || null);
  };
  const state = dueState(task);
  return (
    <div className={styles.dueField} data-due={state ?? undefined}>
      <TextField
        label="Due date"
        type="date"
        className={styles.hiddenLabel}
        value={value}
        disabled={disabled}
        onChange={(event) => setValue(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
        }}
      />
      {initial && !disabled && (
        <button type="button" className={styles.inlineLink} onClick={() => onSave(null)}>
          Clear
        </button>
      )}
      {(state === "overdue" || state === "today") && (
        <span className={styles.dueChip}>{state === "overdue" ? "Overdue" : "Due today"}</span>
      )}
    </div>
  );
}

function InlineTitle({
  task,
  canEdit,
  saving,
  onSave,
}: {
  task: Task;
  canEdit: boolean;
  saving: boolean;
  onSave: (title: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState("");

  if (draft === null) {
    return canEdit ? (
      <h1 className={styles.title}>
        <button
          type="button"
          className={styles.titleButton}
          onClick={() => setDraft(task.title)}
          aria-label={`Edit summary: ${task.title}`}
        >
          {task.title}
        </button>
      </h1>
    ) : (
      <h1 className={styles.title}>{task.title}</h1>
    );
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = draft.trim();
    if (!value) return setError("Summary is required");
    if (value === task.title) return setDraft(null);
    if (await onSave(value)) setDraft(null);
  };

  return (
    <form className={styles.inlineForm} onSubmit={submit}>
      <TextField
        label="Summary"
        className={styles.hiddenLabel}
        value={draft}
        autoFocus
        maxLength={TASK_LIMITS.TITLE_MAX}
        error={error}
        onChange={(event) => {
          setDraft(event.target.value);
          setError("");
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setDraft(null);
        }}
      />
      <div className={styles.inlineActions}>
        <Button type="submit" size="sm" loading={saving}>
          Save
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setDraft(null)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function InlineDescription({
  task,
  canEdit,
  saving,
  onSave,
}: {
  task: Task;
  canEdit: boolean;
  saving: boolean;
  onSave: (description: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  if (draft === null) {
    return (
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>
          <span className={styles.sectionIcon} aria-hidden="true">
            <Icon name="backlog" size={14} />
          </span>
          Description
        </h2>
        {canEdit ? (
          <button
            type="button"
            className={styles.descriptionButton}
            onClick={() => setDraft(task.description)}
            aria-label="Edit description"
          >
            {task.description ? (
              <span className={styles.description}>{task.description}</span>
            ) : (
              <span className={styles.muted}>Add a description…</span>
            )}
          </button>
        ) : task.description ? (
          <p className={styles.description}>{task.description}</p>
        ) : (
          <p className={styles.muted}>No description</p>
        )}
      </section>
    );
  }

  return (
    <section className={styles.section}>
      <form
        className={styles.inlineForm}
        onSubmit={async (event) => {
          event.preventDefault();
          const value = draft.trim();
          if (value === task.description) return setDraft(null);
          if (await onSave(value)) setDraft(null);
        }}
      >
        <TextArea
          label="Description"
          rows={8}
          autoFocus
          value={draft}
          maxLength={TASK_LIMITS.DESCRIPTION_MAX}
          hint={`${draft.length}/${TASK_LIMITS.DESCRIPTION_MAX}`}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") setDraft(null);
          }}
        />
        <div className={styles.inlineActions}>
          <Button type="submit" size="sm" loading={saving}>
            Save
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setDraft(null)}>
            Cancel
          </Button>
        </div>
      </form>
    </section>
  );
}

// hours, committed on blur / Enter; empty clears the estimate
function EstimateField({
  task,
  disabled,
  onSave,
}: {
  task: Task;
  disabled: boolean;
  onSave: (hours: number | null) => void;
}) {
  const initial = task.estimateHours == null ? "" : String(task.estimateHours);
  const [value, setValue] = useState(initial);
  const [error, setError] = useState("");
  const commit = () => {
    if (value.trim() === initial) return;
    if (value.trim() === "") return onSave(null);
    const hours = Number(value);
    if (
      !Number.isFinite(hours) ||
      hours < ESTIMATE_LIMITS.MIN_HOURS ||
      hours > ESTIMATE_LIMITS.TASK_MAX_HOURS
    ) {
      setError(`Enter ${ESTIMATE_LIMITS.MIN_HOURS}–${ESTIMATE_LIMITS.TASK_MAX_HOURS} hours`);
      return;
    }
    onSave(hours);
  };
  return (
    <TextField
      label="Estimate (hours)"
      type="number"
      inputMode="decimal"
      step={0.25}
      min={ESTIMATE_LIMITS.MIN_HOURS}
      max={ESTIMATE_LIMITS.TASK_MAX_HOURS}
      placeholder="Hours"
      className={styles.hiddenLabel}
      value={value}
      error={error}
      disabled={disabled}
      onChange={(event) => {
        setValue(event.target.value);
        setError("");
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") commit();
      }}
    />
  );
}

interface CriterionDraft {
  id: string;
  text: string;
}
let criterionSeq = 0;
const toDraft = (text: string): CriterionDraft => ({ id: `c${++criterionSeq}`, text });

function InlineCriteria({
  task,
  canEdit,
  saving,
  onSave,
}: {
  task: Task;
  canEdit: boolean;
  saving: boolean;
  onSave: (criteria: string[]) => Promise<boolean>;
}) {
  const criteria = task.acceptanceCriteria ?? [];
  // each row keeps a stable id so removing one never shifts focus or input
  // state onto its neighbour
  const [draft, setDraft] = useState<CriterionDraft[] | null>(null);

  if (draft === null) {
    if (!canEdit && criteria.length === 0) return null;
    return (
      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon} aria-hidden="true">
              <Icon name="checkCircle" size={14} />
            </span>
            Acceptance criteria
            {criteria.length > 0 && <span className={styles.count}>{criteria.length}</span>}
          </h2>
          {canEdit && (
            <button
              type="button"
              className={styles.inlineLink}
              onClick={() => setDraft((criteria.length ? criteria : [""]).map(toDraft))}
            >
              {criteria.length ? "Edit" : "Add"}
            </button>
          )}
        </div>
        {criteria.length > 0 ? (
          <ul className={styles.criteria}>
            {criteria.map((item, i) => (
              <li key={i} className={styles.criterion}>
                <span className={styles.criterionIcon} aria-hidden="true">
                  <Icon name="check" size={12} />
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.muted}>No acceptance criteria</p>
        )}
      </section>
    );
  }

  return (
    <section className={styles.section}>
      <form
        className={styles.inlineForm}
        aria-label="Edit acceptance criteria"
        onSubmit={async (event) => {
          event.preventDefault();
          const next = draft.map((item) => item.text.trim()).filter(Boolean);
          if (await onSave(next)) setDraft(null);
        }}
      >
        <h2 className={styles.sectionTitle}>Acceptance criteria</h2>
        {draft.map((item, i) => (
          <div key={item.id} className={styles.criterionRow}>
            <TextField
              label={`Criterion ${i + 1}`}
              className={styles.hiddenLabel}
              value={item.text}
              autoFocus={i === draft.length - 1}
              maxLength={ESTIMATE_LIMITS.CRITERION_MAX}
              onChange={(event) =>
                setDraft(
                  draft.map((row) =>
                    row.id === item.id ? { ...row, text: event.target.value } : row
                  )
                )
              }
            />
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              aria-label={`Remove criterion ${i + 1}`}
              onClick={() => setDraft(draft.filter((row) => row.id !== item.id))}
            >
              <Icon name="x" size={16} />
            </Button>
          </div>
        ))}
        {draft.length < ESTIMATE_LIMITS.CRITERIA_MAX && (
          <button
            type="button"
            className={styles.inlineLink}
            onClick={() => setDraft([...draft, toDraft("")])}
          >
            + Add criterion
          </button>
        )}
        <div className={styles.inlineActions}>
          <Button type="submit" size="sm" loading={saving}>
            Save
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setDraft(null)}>
            Cancel
          </Button>
        </div>
      </form>
    </section>
  );
}
