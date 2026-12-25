"use client";

import { useActionState } from "react";
import { Trash2 } from "@/components/ui/icons";
import {
  deleteClassAction,
  type ClassSettingsActionState,
} from "@/lib/actions/class-settings";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import ConfirmSubmitButton from "@/components/ui/confirm-submit-button";

const EMPTY_STATE: ClassSettingsActionState = { error: null, success: null };

export default function ClassDeleteCard({
  classId,
  className,
}: {
  classId: string;
  className: string;
}) {
  const [deleteState, deleteClass, deletePending] = useActionState(
    deleteClassAction,
    EMPTY_STATE
  );

  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-destructive">
          <Trash2 className="size-4" aria-hidden="true" />
          Delete class
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Permanently delete this class, its enrollments, quizzes, attempts, and
          results. This action cannot be undone.
        </p>
      </CardHeader>
      <form action={deleteClass}>
        <CardContent className="space-y-4">
          <input type="hidden" name="classId" value={classId} />
          {deleteState.error ? (
            <p role="alert" className="text-sm text-destructive">
              {deleteState.error}
            </p>
          ) : null}
          <ConfirmSubmitButton
            label="Delete class"
            title={`Delete “${className}”?`}
            description="This removes the class, its enrollments, quizzes, attempts, and results. This action cannot be undone."
            confirmLabel="Delete class"
            pendingLabel="Deleting class..."
            showLabel
            disabled={deletePending}
            pending={deletePending}
            icon={<Trash2 className="size-4" aria-hidden="true" />}
          />
        </CardContent>
      </form>
    </Card>
  );
}
