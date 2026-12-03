import { useState } from "react";
import { getErrorMessage } from "../../api/api.helper";
import { taskBreakdownService } from "../../api/services/taskBreakdown.service";
import { useAuth } from "../../hooks/useAuth";
import { useProjects } from "../../hooks/useProjects";
import type { Project } from "../../types/project.types";
import type { ImportBreakdownResult, TaskBreakdown } from "../../types/taskBreakdown.types";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { Select } from "../ui/Select";
import { Spinner } from "../ui/Spinner";
import styles from "./AiPlanner.module.css";

// projects the user can add tasks to (UI hint only; the API re-checks)
const canAddTasks = (project: Project, userId: string | undefined, isAdmin: boolean) =>
  isAdmin ||
  project.members.some((member) => (typeof member === "string" ? member : member.id) === userId);

// Creates real issues in a project from a saved breakdown. Tasks that already
// exist as issues are listed but can't be chosen again.
export function ImportToProjectModal({
  breakdown,
  onClose,
  onImported,
}: {
  breakdown: TaskBreakdown;
  onClose: () => void;
  onImported: (result: ImportBreakdownResult) => void;
}) {
  const { user, hasRole } = useAuth();
  const { data, error, loading } = useProjects({
    status: "active",
    limit: 100,
    sort: "name",
    order: "asc",
  });
  const projects = (data?.projects ?? []).filter((p) => canAddTasks(p, user?.id, hasRole("admin")));

  const pending = breakdown.tasks.filter((task) => !task.taskKey);
  const [projectKey, setProjectKey] = useState(breakdown.importedProject?.key ?? "");
  const [selected, setSelected] = useState<Set<string>>(() => new Set(pending.map((t) => t.id)));
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const chosenKey = projectKey || projects[0]?.key || "";
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const submit = async () => {
    if (!chosenKey || selected.size === 0 || submitting) return;
    setSubmitting(true);
    setSubmitError("");
    try {
      onImported(
        await taskBreakdownService.importTaskBreakdown(breakdown.id, {
          projectKey: chosenKey,
          taskIds: [...selected],
        })
      );
    } catch (err) {
      setSubmitError(getErrorMessage(err));
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title="Create issues in a project"
      description="Each selected task becomes a To Do issue with its estimate and acceptance criteria."
      onClose={onClose}
      dismissible={!submitting}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            onClick={submit}
            loading={submitting}
            disabled={!chosenKey || selected.size === 0}
          >
            {`Create ${selected.size} ${selected.size === 1 ? "issue" : "issues"}`}
          </Button>
        </>
      }
    >
      <div className={styles.importBody}>
        {submitError && <Alert variant="error">{submitError}</Alert>}
        {error && <Alert variant="error">{error.message}</Alert>}
        {loading && !data ? (
          <Spinner label="Loading projects…" />
        ) : projects.length === 0 ? (
          <Alert variant="info">
            You aren't a member of any active project yet. Ask a project lead to add you, then try
            again.
          </Alert>
        ) : (
          <Select
            label="Project"
            value={chosenKey}
            options={projects.map((p) => ({ value: p.key, label: `${p.name} (${p.key})` }))}
            onChange={(event) => setProjectKey(event.target.value)}
          />
        )}

        <fieldset className={styles.importList}>
          <legend>Tasks</legend>
          {breakdown.tasks.map((task) => (
            <label key={task.id} className={styles.importItem}>
              <input
                type="checkbox"
                checked={task.taskKey ? false : selected.has(task.id)}
                disabled={Boolean(task.taskKey) || submitting}
                onChange={() => toggle(task.id)}
              />
              <span className={styles.importTitle}>{task.title}</span>
              {task.taskKey && <span className={styles.muted}>Already {task.taskKey}</span>}
            </label>
          ))}
        </fieldset>
      </div>
    </Modal>
  );
}
