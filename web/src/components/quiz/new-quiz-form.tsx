"use client";

import { useActionState, useEffect, useRef } from "react";
import { LoaderCircle, Plus, X } from "@/components/ui/icons";
import {
  createQuizAction,
  type QuizActionState,
} from "@/lib/actions/quizzes";
import { Button } from "@/components/ui/button";
import QuizSettingsFields, {
  type QuizSettingsInitialValues,
} from "@/components/quiz/quiz-settings-fields";
import { useToast } from "@/components/ui/toast-provider";
import type { Locale } from "@/lib/i18n";

type NewQuizFormProps = {
  classes: Array<{ id: string; name: string }>;
  initial: QuizSettingsInitialValues;
  locale?: Locale;
};

const initialState: QuizActionState = { error: null, success: null };

export default function NewQuizForm({ classes, initial, locale = "en" }: NewQuizFormProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [state, formAction, pending] = useActionState(
    createQuizAction,
    initialState
  );
  const { showToast } = useToast();

  useEffect(() => {
    if (state.error) {
      showToast(state.error, "error");
    }
  }, [showToast, state.error]);

  return (
    <>
      <Button
        type="button"
        className="h-11 gap-2"
        aria-haspopup="dialog"
        onClick={() => dialogRef.current?.showModal()}
      >
        <Plus className="size-4" aria-hidden="true" />
        Create quiz
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby="create-quiz-title"
        className="m-auto max-h-[92dvh] w-[calc(100%-1rem)] max-w-3xl overflow-y-auto rounded-3xl border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/45 sm:w-[calc(100%-2rem)]"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            dialogRef.current?.close();
          }
        }}
      >
        <div className="p-4 sm:p-6">
          <header className="mb-5 flex items-start justify-between gap-4">
            <div>
              <h2 id="create-quiz-title" className="text-xl font-semibold">
                Quiz details
              </h2>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                Set the class, schedule, and question display options.
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Close create quiz"
              onClick={() => dialogRef.current?.close()}
            >
              <X className="size-5" aria-hidden="true" />
            </Button>
          </header>
          <form action={formAction} className="space-y-5">
            {state.error ? (
              <p
                role="alert"
                className="animate-update rounded-lg border border-border bg-muted p-3 text-sm font-medium"
              >
                {state.error}
              </p>
            ) : null}
            <QuizSettingsFields classes={classes} initial={initial} locale={locale} />
            <Button
              type="submit"
              className="h-11 w-full gap-2"
              disabled={pending}
              aria-busy={pending}
            >
              {pending ? (
                <LoaderCircle
                  className="size-4 animate-spin"
                  aria-hidden="true"
                />
              ) : null}
              {pending ? "Creating draft..." : "Create quiz draft"}
            </Button>
          </form>
        </div>
      </dialog>
    </>
  );
}
