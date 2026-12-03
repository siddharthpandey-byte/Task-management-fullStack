import { useState } from "react";
import { useParams } from "react-router";
import { projectService } from "../../api/services/project.service";
import { ProjectPageShell } from "../../components/projects/ProjectPageShell";
import { ActionMenu } from "../../components/ui/ActionMenu";
import { Alert } from "../../components/ui/Alert";
import { Avatar } from "../../components/ui/Avatar";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog";
import { Icon } from "../../components/ui/Icon";
import { Lozenge } from "../../components/ui/Lozenge";
import { RoleBadge } from "../../components/ui/RoleBadge";
import { Spinner } from "../../components/ui/Spinner";
import { useAuth } from "../../hooks/useAuth";
import { useProjectMembers } from "../../hooks/useProjects";
import type { ProjectDetail, ProjectMember } from "../../types/project.types";
import { canManageProject } from "../../utils/project.helper";
import { AddMembersModal } from "./AddMembersModal";
import styles from "./ProjectTeam.module.css";

export default function ProjectTeamPage() {
  const { key = "" } = useParams();
  return (
    <ProjectPageShell projectKey={key.toUpperCase()} view="team">
      {({ project }) => <TeamPanel project={project} />}
    </ProjectPageShell>
  );
}

function TeamPanel({ project }: { project: ProjectDetail }) {
  const { user } = useAuth();
  const { data, error, loading, reload, setData } = useProjectMembers(project.key);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<ProjectMember | null>(null);
  const [notice, setNotice] = useState("");

  // UI hint only; the API re-checks every change
  const canManage = canManageProject(user, project) && project.status === "active";

  if (!data) {
    return error ? (
      <Alert variant="error" title="Couldn't load the team">
        {error.message}{" "}
        <button type="button" className={styles.inlineLink} onClick={reload}>
          Try again
        </button>
      </Alert>
    ) : (
      <div className={styles.loading}>
        <Spinner size="lg" label="Loading team…" />
      </div>
    );
  }

  const remaining = data.limit - data.total;

  return (
    <>
      {notice && (
        <div role="status">
          <Alert variant="success">{notice}</Alert>
        </div>
      )}

      <Card
        title="Team"
        meta={
          <span className={styles.meta}>
            {data.total} of {data.limit} people
          </span>
        }
        actions={
          canManage ? (
            <Button
              iconBefore={<Icon name="plus" size={16} />}
              onClick={() => {
                setNotice("");
                setAdding(true);
              }}
              disabled={remaining <= 0 || loading}
            >
              Add people
            </Button>
          ) : undefined
        }
        flush
      >
        <table className={styles.table}>
          <caption className="visually-hidden">People on {project.name}</caption>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col" className={styles.hideSm}>
                Email
              </th>
              <th scope="col">Role</th>
              <th scope="col" className={styles.num}>
                Open tasks
              </th>
              {canManage && (
                <th scope="col">
                  <span className="visually-hidden">Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {data.members.map((member) => (
              <tr key={member.id}>
                <td>
                  <span className={styles.person}>
                    <Avatar name={member.name} inactive={!member.isActive} />
                    <span className={styles.name}>
                      {member.name}
                      {member.id === user?.id && <span className={styles.you}> (you)</span>}
                    </span>
                    {member.isLead && <Lozenge appearance="inprogress">Lead</Lozenge>}
                    {!member.isActive && <Lozenge appearance="removed">Inactive</Lozenge>}
                  </span>
                </td>
                <td className={`${styles.muted} ${styles.hideSm}`}>{member.email}</td>
                <td>
                  <RoleBadge role={member.role} />
                </td>
                <td className={styles.num}>
                  <span className={member.openTasks === 0 ? styles.muted : undefined}>
                    {member.openTasks}
                  </span>
                </td>
                {canManage && (
                  <td className={styles.actions}>
                    {!member.isLead && (
                      <ActionMenu
                        label={`Actions for ${member.name}`}
                        items={[
                          {
                            label: "Remove from project",
                            icon: "trash",
                            danger: true,
                            onSelect: () => setRemoving(member),
                          },
                        ]}
                      />
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {!canManage && project.status === "active" && (
        <p className={styles.hint}>Only the project lead or an admin can change the team.</p>
      )}

      {adding && (
        <AddMembersModal
          projectKey={project.key}
          projectName={project.name}
          memberIds={data.members.map((m) => m.id)}
          remaining={remaining}
          onClose={() => setAdding(false)}
          onAdded={(team) => {
            const added = team.total - data.total;
            setData(team);
            setAdding(false);
            setNotice(
              added > 0
                ? `Added ${added} ${added === 1 ? "person" : "people"} to the team.`
                : "Everyone you chose was already on the team."
            );
          }}
        />
      )}

      {removing && (
        <ConfirmDialog
          title={`Remove ${removing.name}?`}
          confirmLabel="Remove"
          appearance="danger"
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            const team = await projectService.removeMember(project.key, removing.id);
            setData(team);
            setNotice(`${removing.name} was removed from the team.`);
            setRemoving(null);
          }}
        >
          <p>
            They'll lose access to {project.name}.
            {removing.openTasks > 0 &&
              ` Their ${removing.openTasks} open task${
                removing.openTasks === 1 ? "" : "s"
              } will become unassigned.`}{" "}
            Completed work keeps its assignee.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
