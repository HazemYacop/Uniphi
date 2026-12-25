"use client";

import { useActionState, useEffect } from "react";
import { Loader2, Trash2 } from "@/components/ui/icons";
import {
  removeStudentFromClassAction,
  type RosterActionState,
} from "@/lib/actions/class-roster";
import ConfirmSubmitButton from "@/components/ui/confirm-submit-button";
import { useToast } from "@/components/ui/toast-provider";

const EMPTY_STATE: RosterActionState = { error: null, success: null };

export default function RemoveStudentButton({
  classId,
  studentId,
  studentName,
}: {
  classId: string;
  studentId: string;
  studentName: string;
}) {
  const [state, formAction, pending] = useActionState(
    removeStudentFromClassAction,
    EMPTY_STATE
  );
  const { showToast } = useToast();

  useEffect(() => {
    if (state.error) showToast(state.error, "error");
    else if (state.success) showToast(state.success);
  }, [showToast, state.error, state.success]);

  return (
    <form action={formAction}>
      <input type="hidden" name="classId" value={classId} />
      <input type="hidden" name="studentId" value={studentId} />
      <ConfirmSubmitButton
        label="Remove"
        title={`Remove ${studentName}?`}
        description="The student leaves this class. Their submitted attempts stay in the results."
        confirmLabel="Remove student"
        pendingLabel="Removing..."
        showLabel={false}
        disabled={pending}
        pending={pending}
        icon={
          pending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Trash2 className="size-4" aria-hidden="true" />
          )
        }
      />
    </form>
  );
}
