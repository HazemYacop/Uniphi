"use client";

import { useActionState, useEffect, useRef } from "react";
import { CopyPlus, Loader2 } from "@/components/ui/icons";
import {
  duplicateQuizAction,
  type QuizActionState,
} from "@/lib/actions/quizzes";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast-provider";

const EMPTY_STATE: QuizActionState = { error: null, success: null };

export default function DuplicateQuizButton({ quizId }: { quizId: string }) {
  const [state, formAction, pending] = useActionState(
    duplicateQuizAction,
    EMPTY_STATE
  );
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { showToast } = useToast();

  useEffect(() => {
    if (state.error) showToast(state.error, "error");
  }, [showToast, state.error]);

  return (
    <>
      <button
        type="button"
        aria-label="Duplicate quiz as a draft"
        title="Duplicate quiz as a draft"
        className="grid size-9 cursor-pointer place-items-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
        onClick={() => dialogRef.current?.showModal()}
      >
        <CopyPlus className="size-4" aria-hidden="true" />
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby="duplicate-quiz-title"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/50"
        onClick={(event) => {
          if (event.target === event.currentTarget) dialogRef.current?.close();
        }}
      >
        <form action={formAction} className="p-5 sm:p-6">
          <input type="hidden" name="quizId" value={quizId} />
          <input type="hidden" name="returnTo" value="list" />
          <h2 id="duplicate-quiz-title" className="text-lg font-semibold">
            Duplicate this quiz?
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            A copy is made with the same questions as a draft. It stays
            unpublished until you publish it.
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => dialogRef.current?.close()}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className="gap-2"
              disabled={pending}
              onClick={() => dialogRef.current?.close()}
            >
              {pending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <CopyPlus className="size-4" aria-hidden="true" />
              )}
              {pending ? "Duplicating..." : "Duplicate"}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
