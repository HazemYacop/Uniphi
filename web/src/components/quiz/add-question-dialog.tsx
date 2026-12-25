"use client";

import { useCallback, useRef } from "react";
import { Plus, X } from "@/components/ui/icons";
import AddQuestionForm from "@/components/quiz/add-question-form";
import { Button } from "@/components/ui/button";

export default function AddQuestionDialog({ quizId }: { quizId: string }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeDialog = useCallback(() => dialogRef.current?.close(), []);

  return (
    <>
      <Button
        type="button"
        className="h-11 w-full gap-2"
        aria-haspopup="dialog"
        onClick={() => dialogRef.current?.showModal()}
      >
        <Plus className="size-4" aria-hidden="true" />
        Add a question
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby="add-question-dialog-title"
        className="m-auto max-h-[92dvh] w-[calc(100%-1rem)] max-w-3xl overflow-y-auto rounded-2xl border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/50 sm:w-[calc(100%-2rem)]"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            dialogRef.current?.close();
          }
        }}
      >
        <div className="p-3 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2
              id="add-question-dialog-title"
              className="text-xl font-semibold"
            >
              Question details
            </h2>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Close question form"
              onClick={closeDialog}
            >
              <X className="size-5" aria-hidden="true" />
            </Button>
          </div>
          <AddQuestionForm quizId={quizId} onAdded={closeDialog} />
        </div>
      </dialog>
    </>
  );
}
