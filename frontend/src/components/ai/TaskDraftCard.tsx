import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { AI_LIMITS } from "../../constants/ai.constant";
import { taskPath } from "../../constants/route.constant";
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
} from "../../constants/task.constant";
import type { BreakdownTaskFields } from "../../types/taskBreakdown.types";
import { formatHours } from "../../utils/breakdown.helper";
import {
  draftTaskSchema,
  fieldErrors,
  type DraftTaskForm,
} from "../../validation/taskBreakdown.schemas";
import { PriorityIcon, StatusLozenge } from "../tasks/TaskMeta";
import { ActionMenu, type ActionMenuItem } from "../ui/ActionMenu";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";
import { Spinner } from "../ui/Spinner";
import { TextArea } from "../ui/TextArea";
import { TextField } from "../ui/TextField";
import type { DraftTask } from "./breakdown.state";
import styles from "./AiPlanner.module.css";

const options = <T extends string>(values: readonly T[], labels: Record<T, string>) =>
  values.map((value) => ({ value, label: labels[value] }));

interface TaskDraftCardProps {
  task: DraftTask;
  index: number;
  editing: boolean;
  regenerating: boolean;
  // another operation (generate / save) is running
  busy: boolean;
  onEdit: () => void;
  onCancelEdit: () => void;
  onSave: (fields: BreakdownTaskFields) => void;
  onDelete: () => void;
  onRegenerate: () => void;
}

export function TaskDraftCard({
  task,
  index,
  editing,
  regenerating,
  busy,
  onEdit,
  onCancelEdit,
  onSave,
  onDelete,
  onRegenerate,
}: TaskDraftCardProps) {
  const label = task.title || `task ${index + 1}`;

  if (editing) {
    return (
      <li className={`${styles.taskCard} ${styles.taskCardEditing}`}>
        <TaskEditor task={task} index={index} onCancel={onCancelEdit} onSave={onSave} />
      </li>
    );
  }

  const menu: ActionMenuItem[] = [
    { label: "Edit", icon: "edit", onSelect: onEdit },
    // a task that already exists as an issue keeps its content; regenerate would orphan it
    ...(task.taskKey
      ? []
      : [{ label: "Regenerate with AI", icon: "sparkle" as const, onSelect: onRegenerate }]),
    { label: "Delete", icon: "trash", danger: true, onSelect: onDelete },
  ];

  return (
    <li
      className={`${styles.taskCard} ${styles[`priority_${task.priority}`] ?? ""}`}
      aria-busy={regenerating}
    >
      <div className={styles.taskHeader}>
        <span className={styles.taskIndex} aria-hidden="true">
          {index + 1}
        </span>
        <h3 className={styles.taskTitle}>{task.title}</h3>
        {regenerating ? (
          <Spinner size="sm" label={`Regenerating ${label}…`} />
        ) : (
          !busy && <ActionMenu label={`Actions for ${label}`} items={menu} />
        )}
      </div>

      <div className={styles.taskMeta}>
        <PriorityIcon priority={task.priority} withLabel />
        <span className={styles.hours} title="Estimated hours">
          <Icon name="clock" size={14} /> {formatHours(task.estimatedHours)}
        </span>
        <StatusLozenge status={task.status} />
        {task.taskKey && (
          <Link to={taskPath(task.taskKey)} className={styles.issueLink}>
            {task.taskKey}
          </Link>
        )}
      </div>

      <p className={styles.taskDescription}>{task.description}</p>

      {task.acceptanceCriteria.length > 0 && (
        <div className={styles.criteria}>
          <h4 className={styles.criteriaTitle}>Acceptance criteria</h4>
          <ul>
            {task.acceptanceCriteria.map((item, i) => (
              <li key={i}>
                <Icon name="check" size={14} className={styles.criteriaIcon} />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

// Edits a private copy of one task: nothing reaches the draft (or any other task)
// until Save, and Cancel simply throws the copy away.
function TaskEditor({
  task,
  index,
  onCancel,
  onSave,
}: {
  task: DraftTask;
  index: number;
  onCancel: () => void;
  onSave: (fields: BreakdownTaskFields) => void;
}) {
  const [form, setForm] = useState<DraftTaskForm>(() => ({
    title: task.title,
    description: task.description,
    priority: task.priority,
    status: task.status,
    estimatedHours: String(task.estimatedHours),
    acceptanceCriteria: task.acceptanceCriteria.length ? [...task.acceptanceCriteria] : [""],
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const prefix = `task-${task.uid}`;

  const set = <K extends keyof DraftTaskForm>(key: K, value: DraftTaskForm[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: "" }));
  };

  const criteria = form.acceptanceCriteria;
  const setCriterion = (i: number, value: string) =>
    set(
      "acceptanceCriteria",
      criteria.map((item, j) => (j === i ? value : item))
    );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const result = draftTaskSchema.safeParse(form);
    if (!result.success) {
      setErrors(fieldErrors(result.error));
      return;
    }
    onSave(result.data);
  };

  return (
    <form
      className={styles.editor}
      onSubmit={submit}
      noValidate
      aria-label={`Edit task ${index + 1}`}
    >
      <TextField
        id={`${prefix}-title`}
        label="Title"
        value={form.title}
        maxLength={AI_LIMITS.TASK_TITLE_MAX}
        error={errors.title}
        autoFocus
        onChange={(event) => set("title", event.target.value)}
      />
      <TextArea
        id={`${prefix}-description`}
        label="Description"
        rows={4}
        value={form.description}
        maxLength={AI_LIMITS.TASK_DESCRIPTION_MAX}
        error={errors.description}
        hint={`${form.description.length}/${AI_LIMITS.TASK_DESCRIPTION_MAX}`}
        onChange={(event) => set("description", event.target.value)}
      />
      <div className={styles.editorRow}>
        <Select
          id={`${prefix}-priority`}
          label="Priority"
          value={form.priority}
          options={options(TASK_PRIORITIES, TASK_PRIORITY_LABELS)}
          onChange={(event) => set("priority", event.target.value as DraftTaskForm["priority"])}
        />
        <TextField
          id={`${prefix}-hours`}
          label="Estimated hours"
          type="number"
          inputMode="decimal"
          min={AI_LIMITS.HOURS_MIN}
          max={AI_LIMITS.HOURS_MAX}
          step={0.25}
          value={String(form.estimatedHours)}
          error={errors.estimatedHours}
          onChange={(event) => set("estimatedHours", event.target.value)}
        />
        <Select
          id={`${prefix}-status`}
          label="Status"
          value={form.status}
          options={options(TASK_STATUSES, TASK_STATUS_LABELS)}
          onChange={(event) => set("status", event.target.value as DraftTaskForm["status"])}
        />
      </div>

      <fieldset className={styles.criteriaEditor}>
        <legend>Acceptance criteria</legend>
        {criteria.map((item, i) => (
          <div key={i} className={styles.criterionRow}>
            <TextField
              id={`${prefix}-criterion-${i}`}
              label={`Criterion ${i + 1}`}
              className={styles.hiddenLabel}
              value={item}
              maxLength={AI_LIMITS.CRITERION_MAX}
              placeholder="e.g. Rejects passwords shorter than 8 characters"
              onChange={(event) => setCriterion(i, event.target.value)}
            />
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              aria-label={`Remove criterion ${i + 1}`}
              onClick={() =>
                set(
                  "acceptanceCriteria",
                  criteria.filter((_, j) => j !== i)
                )
              }
            >
              <Icon name="x" size={16} />
            </Button>
          </div>
        ))}
        {errors.acceptanceCriteria && (
          <p className={styles.fieldError} role="alert">
            {errors.acceptanceCriteria}
          </p>
        )}
        {criteria.length < AI_LIMITS.CRITERIA_MAX && (
          <Button
            variant="secondary"
            size="sm"
            iconBefore={<Icon name="plus" size={14} />}
            onClick={() => set("acceptanceCriteria", [...criteria, ""])}
          >
            Add criterion
          </Button>
        )}
      </fieldset>

      {task.taskKey && (
        <p className={styles.editorNote}>
          Already created as {task.taskKey}. Changes here don't update that issue.
        </p>
      )}

      <div className={styles.editorActions}>
        <Button type="submit" size="sm">
          Save task
        </Button>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
