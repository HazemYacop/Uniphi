"use client";

import { useActionState, useEffect, useRef } from "react";
import { LoaderCircle, Send, X } from "@/components/ui/icons";
import {
  publishQuizAction,
  type QuizActionState,
} from "@/lib/actions/quizzes";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast-provider";

type PublishQuizFormProps = {
  quizId: string;
  className: string;
};

const initialState: QuizActionState = { error: null, success: null };

export default function PublishQuizForm({
  quizId,
  className,
}: PublishQuizFormProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [state, formAction, pending] = useActionState(
    publishQuizAction,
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
      <input type="hidden" name="quizId" value={quizId} />
      <Button
        type="button"
        className="h-10 gap-2"
        aria-haspopup="dialog"
        onClick={() => dialogRef.current?.showModal()}
      >
        <Send className="size-4" aria-hidden="true" />
        Publish quiz
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby="publish-quiz-title"
        aria-describedby="publish-quiz-description"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/50"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            dialogRef.current?.close();
          }
        }}
      >
        <div className="p-5 sm:p-6">
          <header className="flex items-start justify-between gap-4">
            <div>
              <h2 id="publish-quiz-title" className="text-lg font-semibold">
                Publish this quiz?
              </h2>
              <p
                id="publish-quiz-description"
                className="mt-2 text-sm leading-6 text-muted-foreground"
              >
                Publishing makes “{className}” visible to every student enrolled
                in this class. Students will be able to see the quiz and its
                schedule.
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Close publish confirmation"
              onClick={() => dialogRef.current?.close()}
            >
              <X className="size-5" aria-hidden="true" />
            </Button>
          </header>
          <div className="mt-6 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => dialogRef.current?.close()}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending} aria-busy={pending}>
              {pending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="size-4" aria-hidden="true" />
              )}
              {pending ? "Publishing..." : "Publish to students"}
            </Button>
          </div>
        </div>
      </dialog>
    </form>
  );
}
