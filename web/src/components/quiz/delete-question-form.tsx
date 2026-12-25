"use client";

import { useActionState, useEffect } from "react";
import { LoaderCircle, Trash2 } from "@/components/ui/icons";
import {
  deleteQuizQuestionAction,
  type QuizActionState,
} from "@/lib/actions/quizzes";
import { useToast } from "@/components/ui/toast-provider";
import ConfirmSubmitButton from "@/components/ui/confirm-submit-button";

type DeleteQuestionFormProps = {
  quizId: string;
  questionId: string;
};

const initialState: QuizActionState = { error: null, success: null };

export default function DeleteQuestionForm({
  quizId,
  questionId,
}: DeleteQuestionFormProps) {
  const [state, formAction, pending] = useActionState(
    deleteQuizQuestionAction,
    initialState
  );
  const { showToast } = useToast();

  useEffect(() => {
    if (state.success) {
      showToast(state.success);
    } else if (state.error) {
      showToast(state.error, "error");
    }
  }, [showToast, state.error, state.success]);

  return (
    <form action={formAction}>
      <input type="hidden" name="quizId" value={quizId} />
      <input type="hidden" name="questionId" value={questionId} />
      <ConfirmSubmitButton
        label="Delete question"
        title="Delete this question?"
        description="This deletes the question and its answer options from the quiz."
        confirmLabel="Delete question"
        pendingLabel="Deleting..."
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
