"use client";

import { useActionState, useEffect } from "react";
import { LoaderCircle, LogOut } from "@/components/ui/icons";
import { leaveClassAction } from "@/lib/actions/classes";
import { useToast } from "@/components/ui/toast-provider";
import ConfirmSubmitButton from "@/components/ui/confirm-submit-button";

const initialState = { error: null as string | null };

export default function LeaveClassButton({
  classId,
}: {
  classId: string;
}) {
  const [state, formAction, pending] = useActionState(
    leaveClassAction,
    initialState
  );
  const { showToast } = useToast();

  useEffect(() => {
    if (state.error) {
      showToast(state.error, "error");
    }
  }, [showToast, state.error]);

  return (
    <form action={formAction}>
      <input type="hidden" name="classId" value={classId} />
      <ConfirmSubmitButton
        label="Leave class"
        title="Leave this class?"
        description="You will lose access to this class and its upcoming quizzes."
        confirmLabel="Leave class"
        pendingLabel="Leaving..."
        showLabel
        disabled={pending}
        pending={pending}
        icon={
          pending ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
          <LogOut className="size-4" aria-hidden="true" />
          )
        }
      />
    </form>
  );
}
