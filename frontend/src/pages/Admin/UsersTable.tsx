import { useState } from "react";
import { userService } from "../../api/services/user.service";
import { Alert } from "../../components/ui/Alert";
import { Avatar } from "../../components/ui/Avatar";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog";
import { Lozenge } from "../../components/ui/Lozenge";
import { Pagination } from "../../components/ui/Pagination";
import { RoleBadge } from "../../components/ui/RoleBadge";
import { Select, type SelectOption } from "../../components/ui/Select";
import { Spinner } from "../../components/ui/Spinner";
import { TextField } from "../../components/ui/TextField";
import { ROLE_LABELS, ROLES } from "../../constants/auth.constant";
import { useAuth } from "../../hooks/useAuth";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { useUsers } from "../../hooks/useUsers";
import type { Role, User } from "../../types/auth.types";
import styles from "./UsersTable.module.css";

const PAGE_SIZE = 20;

const ROLE_OPTIONS: SelectOption[] = Object.values(ROLES).map((role) => ({
  value: role,
  label: ROLE_LABELS[role],
}));

const STATUS_OPTIONS: SelectOption[] = [
  { value: "all", label: "All people" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
];

type StatusFilter = "all" | "active" | "inactive";

// a change waiting for confirmation
type PendingChange =
  { kind: "role"; user: User; role: Role } | { kind: "status"; user: User; isActive: boolean };

const ROLE_EFFECTS: Record<Role, string> = {
  admin: "Admins can manage every project and every person in the workspace.",
  manager: "Managers can create projects and manage the teams of projects they lead.",
  member: "Members only see the projects they belong to.",
};

// Admin-only user management (the API enforces it with authorize(admin))
export function UsersTable() {
  const { user: me } = useAuth();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);
  const [pending, setPending] = useState<PendingChange | null>(null);
  const [notice, setNotice] = useState("");
  const debouncedSearch = useDebouncedValue(search.trim(), 300);

  const { data, error, loading, reload, setData } = useUsers({
    page,
    limit: PAGE_SIZE,
    search: debouncedSearch,
    isActive: status === "all" ? undefined : status === "active",
  });

  const replaceUser = (updated: User) => {
    if (!data) return;
    setData({ ...data, users: data.users.map((u) => (u.id === updated.id ? updated : u)) });
  };

  const confirm = async () => {
    if (!pending) return;
    const updated =
      pending.kind === "role"
        ? await userService.updateRole(pending.user.id, pending.role)
        : await userService.updateStatus(pending.user.id, pending.isActive);
    replaceUser(updated);
    setNotice(
      pending.kind === "role"
        ? `${updated.name}'s role is now ${ROLE_LABELS[updated.role]}.`
        : `${updated.name} was ${updated.isActive ? "reactivated" : "deactivated"}.`
    );
    setPending(null);
    // the row may no longer match the active/inactive filter
    if (pending.kind === "status" && status !== "all") reload();
  };

  return (
    <Card
      title="People"
      meta={
        data ? (
          <span className={styles.meta}>
            {data.pagination.total} {data.pagination.total === 1 ? "person" : "people"}
          </span>
        ) : undefined
      }
      flush
    >
      <div className={styles.filters}>
        <TextField
          label="Search people"
          type="search"
          placeholder="Name or email"
          value={search}
          maxLength={100}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
        />
        <Select
          label="Status"
          options={STATUS_OPTIONS}
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as StatusFilter);
            setPage(1);
          }}
        />
      </div>

      {notice && (
        <div className={styles.notice} role="status">
          <Alert variant="success">{notice}</Alert>
        </div>
      )}
      {error && (
        <div className={styles.notice}>
          <Alert variant="error" title="Couldn't load people">
            {error.message}{" "}
            <button type="button" className={styles.inlineLink} onClick={reload}>
              Try again
            </button>
          </Alert>
        </div>
      )}

      {!data && loading ? (
        <div className={styles.loading}>
          <Spinner label="Loading people…" />
        </div>
      ) : data && data.users.length === 0 ? (
        <p className={styles.empty}>No one matches these filters.</p>
      ) : data ? (
        <div className={styles.scroll} aria-busy={loading || undefined}>
          <table className={styles.table}>
            <caption className="visually-hidden">Workspace people</caption>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Role</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.users.map((person) => {
                const self = person.id === me?.id;
                return (
                  <tr key={person.id}>
                    <td>
                      <span className={styles.person}>
                        <Avatar name={person.name} inactive={!person.isActive} />
                        <span className={styles.personText}>
                          <strong>
                            {person.name}
                            {self && <span className={styles.muted}> (you)</span>}
                          </strong>
                          <span className={styles.muted}>{person.email}</span>
                        </span>
                      </span>
                    </td>
                    <td className={styles.roleCell}>
                      {self ? (
                        <RoleBadge role={person.role} />
                      ) : (
                        <Select
                          label={`Role for ${person.name}`}
                          hideLabel
                          options={ROLE_OPTIONS}
                          value={person.role}
                          onChange={(event) => {
                            setNotice("");
                            setPending({
                              kind: "role",
                              user: person,
                              role: event.target.value as Role,
                            });
                          }}
                        />
                      )}
                    </td>
                    <td>
                      <Lozenge appearance={person.isActive ? "success" : "removed"}>
                        {person.isActive ? "Active" : "Inactive"}
                      </Lozenge>
                    </td>
                    <td className={styles.actions}>
                      {!self && (
                        <Button
                          size="sm"
                          variant={person.isActive ? "ghost" : "secondary"}
                          onClick={() => {
                            setNotice("");
                            setPending({
                              kind: "status",
                              user: person,
                              isActive: !person.isActive,
                            });
                          }}
                        >
                          {person.isActive ? "Deactivate" : "Reactivate"}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {data && data.pagination.totalPages > 1 && (
        <div className={styles.pagination}>
          <Pagination
            page={data.pagination.page}
            totalPages={data.pagination.totalPages}
            total={data.pagination.total}
            limit={data.pagination.limit}
            onPageChange={setPage}
            noun="people"
          />
        </div>
      )}

      {pending && (
        <ConfirmDialog
          title={
            pending.kind === "role"
              ? `Change ${pending.user.name}'s role to ${ROLE_LABELS[pending.role]}?`
              : `${pending.isActive ? "Reactivate" : "Deactivate"} ${pending.user.name}?`
          }
          confirmLabel={
            pending.kind === "role" ? "Change role" : pending.isActive ? "Reactivate" : "Deactivate"
          }
          appearance={pending.kind === "status" && !pending.isActive ? "danger" : "primary"}
          onClose={() => setPending(null)}
          onConfirm={confirm}
        >
          <p>
            {pending.kind === "role"
              ? ROLE_EFFECTS[pending.role]
              : pending.isActive
                ? "They'll be able to sign in again and rejoin their projects."
                : "They'll be signed out everywhere and can't sign in until reactivated. Their projects and tasks stay as they are."}
          </p>
        </ConfirmDialog>
      )}
    </Card>
  );
}
