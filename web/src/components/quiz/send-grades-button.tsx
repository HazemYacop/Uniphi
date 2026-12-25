"use client";

import { useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, Send, X } from "@/components/ui/icons";
import {
  releaseQuizGradesAction,
  type QuizActionState,
} from "@/lib/actions/quizzes";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast-provider";

const EMPTY_STATE: QuizActionState = { error: null, success: null };

export default function SendGradesButton({
  quizId,
  submittedCount,
  releasedAt,
  showAnswers = false,
}: {
  quizId: string;
  submittedCount: number;
  releasedAt: string | null;
  showAnswers?: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [state, formAction, pending] = useActionState(
    releaseQuizGradesAction,
    EMPTY_STATE
  );
  const { showToast } = useToast();
  const released = Boolean(releasedAt);

  useEffect(() => {
    if (state.error) showToast(state.error, "error");
    else if (state.success) {
      showToast(state.success);
      dialogRef.current?.close();
      router.refresh();
    }
  }, [router, showToast, state.error, state.success]);

  if (released) {
    return (
      <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="size-4" aria-hidden="true" />
        Grades sent
      </span>
    );
  }

  return (
    <>
      <Button
        type="button"
        className="h-10 gap-2"
        disabled={submittedCount === 0 || pending}
        aria-haspopup="dialog"
        onClick={() => dialogRef.current?.showModal()}
      >
        <Send className="size-4" aria-hidden="true" />
        Send grades
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby="send-grades-title"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/45"
        onClick={(event) => {
          if (event.target === event.currentTarget) dialogRef.current?.close();
        }}
      >
        <div className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <h2 id="send-grades-title" className="text-lg font-semibold">
              Send grades now?
            </h2>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Close"
              onClick={() => dialogRef.current?.close()}
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            {submittedCount} {submittedCount === 1 ? "student" : "students"} will
            see their score immediately. You cannot hide the grades again.
          </p>
          <form action={formAction} className="mt-5 space-y-4">
            <input type="hidden" name="quizId" value={quizId} />
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-card p-3.5 transition-colors hover:bg-muted/60">
              <input
                type="checkbox"
                name="showAnswersToStudents"
                defaultChecked={showAnswers}
                className="mt-1 size-4 shrink-0 cursor-pointer accent-primary"
              />
              <span>
                <span className="block text-sm font-semibold">
                  Let students see their answers
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                  Students can review each question after the grades appear.
                  The correct option shows in green, and a wrong chosen answer
                  shows in red.
                </span>
              </span>
            </label>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => dialogRef.current?.close()}
              >
                Cancel
              </Button>
              <Button type="submit" className="gap-2" disabled={pending}>
                {pending ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="size-4" aria-hidden="true" />
                )}
                {pending ? "Sending..." : "Send grades"}
              </Button>
            </div>
          </form>
        </div>
      </dialog>
    </>
  );
}
