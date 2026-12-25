"use client";

import { useActionState, useEffect } from "react";
import { LoaderCircle, Trash2 } from "@/components/ui/icons";
import {
  deleteQuizAction,
  type QuizActionState,
} from "@/lib/actions/quizzes";
import { useToast } from "@/components/ui/toast-provider";
import ConfirmSubmitButton from "@/components/ui/confirm-submit-button";

type DeleteQuizFormProps = {
  quizId: string;
  hasAttempts: boolean;
  isFinished: boolean;
  hasActiveAttempts: boolean;
};

const initialState: QuizActionState = { error: null, success: null };

export default function DeleteQuizForm({
  quizId,
  hasAttempts,
  isFinished,
  hasActiveAttempts,
}: DeleteQuizFormProps) {
  const [state, formAction, pending] = useActionState(
    deleteQuizAction,
    initialState
  );
  const { showToast } = useToast();
  const canDelete =
    !hasAttempts || (isFinished && !hasActiveAttempts);
  const description = hasAttempts
    ? "Deleting this finished quiz permanently removes all student attempts, answers, scores, and anti-cheat events. This action cannot be undone."
    : "This removes the quiz and all of its questions. This action cannot be undone.";

  useEffect(() => {
    if (state.error) {
      showToast(state.error, "error");
    }
  }, [showToast, state.error]);

  return (
    <form action={formAction}>
      <input type="hidden" name="quizId" value={quizId} />
      <ConfirmSubmitButton
        label="Delete quiz"
        title="Delete this quiz?"
        description={description}
        confirmLabel="Delete quiz"
        pendingLabel="Deleting..."
        disabled={pending || !canDelete}
        pending={pending}
        icon={
          pending ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
          <Trash2 className="size-4" aria-hidden="true" />
          )
        }
      />
    </form>
  );
}
