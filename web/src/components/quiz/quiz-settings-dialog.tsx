"use client";

import { useCallback, useRef } from "react";
import { Settings, X } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import QuizSettingsForm from "@/components/quiz/quiz-settings-form";
import type { QuizSettingsInitialValues } from "@/components/quiz/quiz-settings-fields";
import type { Locale } from "@/lib/i18n";
import type { ClassStudent } from "@/lib/quiz-audience";

type QuizSettingsDialogProps = {
  quizId: string;
  initial: QuizSettingsInitialValues;
  students?: ClassStudent[];
  lockOtherFields?: boolean;
  locale?: Locale;
};

export default function QuizSettingsDialog({
  quizId,
  initial,
  students,
  lockOtherFields = false,
  locale = "en",
}: QuizSettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeDialog = useCallback(() => dialogRef.current?.close(), []);

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-10 text-muted-foreground hover:text-foreground"
        aria-label="Quiz settings"
        title="Quiz settings"
        aria-haspopup="dialog"
        onClick={() => dialogRef.current?.showModal()}
      >
        <Settings className="size-4" aria-hidden="true" />
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby="quiz-settings-title"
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
              <h2 id="quiz-settings-title" className="text-xl font-semibold">
                Quiz settings
              </h2>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                Update the schedule, duration, and question display options.
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Close quiz settings"
              onClick={() => dialogRef.current?.close()}
            >
              <X className="size-5" aria-hidden="true" />
            </Button>
          </header>
          <QuizSettingsForm
            quizId={quizId}
            initial={initial}
            students={students}
            lockOtherFields={lockOtherFields}
            locale={locale}
            bare
            onSaved={closeDialog}
          />
        </div>
      </dialog>
    </>
  );
}
