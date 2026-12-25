"use client";

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { Ban, Check, LoaderCircle, Pencil, Undo2, X } from "@/components/ui/icons";
import {
  changeCorrectOptionAction,
  setQuizQuestionCancelledAction,
  type QuizActionState,
} from "@/lib/actions/quizzes";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast-provider";

const EMPTY_STATE: QuizActionState = { error: null, success: null };

type QuestionActionsProps = {
  quizId: string;
  questionId: string;
  correctOptionId: string | undefined;
  options: Array<{ id: string; label: string; text: string }>;
  cancelled: boolean;
};

export default function QuestionActions({
  quizId,
  questionId,
  correctOptionId,
  options,
  cancelled,
}: QuestionActionsProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [changeOpen, setChangeOpen] = useState(false);
  const [pendingChange, startChangeTransition] = useTransition();
  const { showToast } = useToast();
  const menuRef = useRef<HTMLDivElement>(null);
  const changeDialogRef = useRef<HTMLDialogElement>(null);
  const cancelDialogRef = useRef<HTMLDialogElement>(null);

  const [cancelState, cancelFormAction, cancelPending] = useActionState(
    setQuizQuestionCancelledAction,
    EMPTY_STATE
  );

  useEffect(() => {
    if (changeOpen) changeDialogRef.current?.showModal();
  }, [changeOpen]);

  useEffect(() => {
    if (cancelState.success) showToast(cancelState.success);
    else if (cancelState.error) showToast(cancelState.error, "error");
  }, [showToast, cancelState.error, cancelState.success]);

  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(event: MouseEvent) {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const choose = (optionId: string) => {
    if (optionId === correctOptionId) {
      setChangeOpen(false);
      return;
    }
    const formData = new FormData();
    formData.set("quizId", quizId);
    formData.set("questionId", questionId);
    formData.set("optionId", optionId);
    startChangeTransition(async () => {
      const result = await changeCorrectOptionAction(EMPTY_STATE, formData);
      if (result.error) {
        showToast(result.error, "error");
      } else if (result.success) {
        showToast(result.success);
        setChangeOpen(false);
      } else {
        setChangeOpen(false);
      }
    });
  };

  return (
    <>
      <div ref={menuRef} className="relative shrink-0">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-8"
          aria-label="Edit question"
          title="Edit question"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <Pencil className="size-4" aria-hidden="true" />
        </Button>
        {menuOpen ? (
          <div
            role="menu"
            aria-label="Question actions"
            className="absolute right-0 top-full z-30 mt-1.5 min-w-56 rounded-xl border border-border bg-background p-1.5 shadow-lg"
          >
            <button
              type="button"
              role="menuitem"
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-muted"
              onClick={() => {
                setMenuOpen(false);
                setChangeOpen(true);
              }}
            >
              <Check className="size-4 shrink-0" aria-hidden="true" />
              Change correct answer
            </button>
            <div className="my-1.5 border-t border-border" role="separator" />
            <button
              type="button"
              role="menuitem"
              className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-muted ${
                cancelled ? "" : "text-destructive hover:text-destructive"
              }`}
              onClick={() => {
                setMenuOpen(false);
                cancelDialogRef.current?.showModal();
              }}
            >
              {cancelled ? (
                <Undo2 className="size-4 shrink-0" aria-hidden="true" />
              ) : (
                <Ban className="size-4 shrink-0" aria-hidden="true" />
              )}
              {cancelled ? "Restore question" : "Cancel question"}
            </button>
          </div>
        ) : null}
      </div>

      <dialog
        ref={changeDialogRef}
        aria-label="Change the correct answer"
        className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/50"
        onClose={() => setChangeOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setChangeOpen(false);
        }}
      >
        <div className="p-5 sm:p-6">
          <div className="mb-1 flex items-center justify-between gap-4">
            <h2 className="text-lg font-semibold">Change the correct answer</h2>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Close"
              onClick={() => setChangeOpen(false)}
            >
              <X className="size-5" aria-hidden="true" />
            </Button>
          </div>
          <p className="mb-4 text-sm leading-6 text-muted-foreground">
            Scores for students who already submitted will be recalculated.
            Students who are still taking the quiz will be graded with the
            new answer when they submit.
          </p>
          <div className="space-y-2">
            {options.map((option) => {
              const isCorrect = option.id === correctOptionId;
              return (
                <button
                  key={option.id}
                  type="button"
                  disabled={pendingChange || isCorrect}
                  onClick={() => choose(option.id)}
                  className={`flex w-full items-center gap-2 rounded-lg border p-3 text-left text-sm transition-colors ${
                    isCorrect
                      ? "cursor-default border-foreground/40 bg-muted font-medium"
                      : "border-border hover:border-foreground/40"
                  }`}
                >
                  {isCorrect ? (
                    <Check className="size-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <span className="w-4 shrink-0 text-center text-xs text-muted-foreground">
                      {option.label}
                    </span>
                  )}
                  <span className="min-w-0 flex-1 break-words">{option.text}</span>
                  {pendingChange && !isCorrect ? (
                    <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true" />
                  ) : null}
                  {isCorrect ? (
                    <span className="shrink-0 text-xs text-muted-foreground">
                      Correct now
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      </dialog>

      <form action={cancelFormAction}>
        <input type="hidden" name="quizId" value={quizId} />
        <input type="hidden" name="questionId" value={questionId} />
        <input
          type="hidden"
          name="cancelled"
          value={cancelled ? "0" : "1"}
        />
        <dialog
          ref={cancelDialogRef}
          aria-label={cancelled ? "Restore this question?" : "Cancel this question entirely?"}
          className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/50"
          onClick={(event) => {
            if (event.target === event.currentTarget)
              cancelDialogRef.current?.close();
          }}
        >
          <div className="p-5 sm:p-6">
            <h2 className="text-lg font-semibold">
              {cancelled
                ? "Restore this question?"
                : "Cancel this question entirely?"}
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {cancelled
                ? "The question will count toward scores again. Submitted scores will be recalculated."
                : "This question will no longer count toward any score. Students will not see it, and submitted scores will be recalculated. You can restore it later."}
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => cancelDialogRef.current?.close()}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={cancelPending}
                className={
                  cancelled
                    ? undefined
                    : "bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-600"
                }
                onClick={() => cancelDialogRef.current?.close()}
              >
                {cancelPending ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : cancelled ? (
                  <Undo2 className="size-4" aria-hidden="true" />
                ) : (
                  <Ban className="size-4" aria-hidden="true" />
                )}
                {cancelPending
                  ? cancelled
                    ? "Restoring..."
                    : "Cancelling..."
                  : cancelled
                    ? "Restore question"
                    : "Cancel question"}
              </Button>
            </div>
          </div>
        </dialog>
      </form>
    </>
  );
}
