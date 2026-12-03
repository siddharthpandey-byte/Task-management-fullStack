import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { HttpError, toHttpError } from "../../api/api.helper";
import { projectService } from "../../api/services/project.service";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { Modal } from "../../components/ui/Modal";
import { UserPicker } from "../../components/ui/UserPicker";
import { PROJECT_LIMITS } from "../../constants/project.constant";
import type { ProjectMembers } from "../../types/project.types";
import { applyServerErrors } from "../../utils/form.helper";
import { addMembersSchema, type AddMembersFormValues } from "../../validation/project.schemas";

const FORM_ID = "add-members-form";

// the API names the field `userIds`; the form holds full people as `people`
function toMembersFormError(error: unknown): HttpError {
  const httpError = toHttpError(error);
  return new HttpError(
    httpError.status,
    httpError.message,
    httpError.errors.map((e) => ({ ...e, field: e.field === "userIds" ? "people" : e.field }))
  );
}

interface AddMembersModalProps {
  projectKey: string;
  projectName: string;
  // already on the team; hidden from the picker
  memberIds: string[];
  // seats left before the team limit
  remaining: number;
  onAdded: (team: ProjectMembers) => void;
  onClose: () => void;
}

export function AddMembersModal({
  projectKey,
  projectName,
  memberIds,
  remaining,
  onAdded,
  onClose,
}: AddMembersModalProps) {
  const [serverError, setServerError] = useState("");
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<AddMembersFormValues>({
    resolver: zodResolver(addMembersSchema),
    mode: "onTouched",
    defaultValues: { people: [] },
  });
  const max = Math.min(remaining, PROJECT_LIMITS.MEMBERS_ADD_MAX);

  const onSubmit = handleSubmit(async ({ people }) => {
    setServerError("");
    try {
      onAdded(
        await projectService.addMembers(
          projectKey,
          people.map((p) => p.id)
        )
      );
    } catch (error) {
      setServerError(applyServerErrors(toMembersFormError(error), setError, ["people"]));
    }
  });

  return (
    <Modal
      title="Add people"
      description={`They'll be able to see ${projectName} and work on its tasks.`}
      onClose={onClose}
      dismissible={!isSubmitting}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" form={FORM_ID} loading={isSubmitting}>
            Add
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={onSubmit} noValidate>
        {serverError && <Alert variant="error">{serverError}</Alert>}
        <Controller
          control={control}
          name="people"
          render={({ field }) => (
            <UserPicker
              label="People"
              multiple
              required
              max={max}
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              excludeIds={memberIds}
              disabled={isSubmitting}
              placeholder="Search by name or email…"
              error={errors.people?.message}
              hint={`Up to ${max} at a time. Only active people can be added.`}
            />
          )}
        />
      </form>
    </Modal>
  );
}
