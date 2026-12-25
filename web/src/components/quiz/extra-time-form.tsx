"use client";

import { useActionState, useEffect, useRef } from "react";
import { LoaderCircle, Timer, X } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast-provider";
import {
  grantAttemptExtraTimeAction,
  type QuizActionState,
} from "@/lib/actions/quizzes";

const initialState: QuizActionState = { error: null, success: null };

export default function ExtraTimeForm({
  quizId,
  attemptId,
  extraMinutes,
}: {
  quizId: string;
  attemptId: string;
  extraMinutes: number;
}) {
  const [state, formAction, pending] = useActionState(
    grantAttemptExtraTimeAction,
    initialState
  );
  const { showToast } = useToast();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputId = `extra-minutes-${attemptId}`;

  useEffect(() => {
    if (state.success) {
      showToast(state.success);
      dialogRef.current?.close();
    } else if (state.error) {
      showToast(state.error, "error");
    }
  }, [showToast, state.error, state.success]);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-9 gap-1.5"
        aria-haspopup="dialog"
        onClick={() => dialogRef.current?.showModal()}
      >
        <Timer className="size-4" aria-hidden="true" />
        Extra time{extraMinutes > 0 ? ` (+${extraMinutes} min)` : ""}
      </Button>
      <dialog
        ref={dialogRef}
        aria-label="Give extra time"
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/50"
        onClick={(event) => {
          if (event.target === event.currentTarget) dialogRef.current?.close();
        }}
      >
        <form action={formAction} className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Extra time</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Add minutes to this student&apos;s deadline.
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Close extra time dialog"
              onClick={() => dialogRef.current?.close()}
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
          <input type="hidden" name="quizId" value={quizId} />
          <input type="hidden" name="attemptId" value={attemptId} />
          <div className="mt-4 space-y-1.5">
            <Label htmlFor={inputId} className="text-sm">
              Extra minutes
            </Label>
            <Input
              id={inputId}
              name="extraMinutes"
              type="number"
              inputMode="numeric"
              min={0}
              max={2_147_483_647}
              step={1}
              defaultValue={extraMinutes}
              required
              className="h-11"
              autoFocus
            />
            <p className="text-xs text-muted-foreground">
              Type 0 to remove extra time.
            </p>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => dialogRef.current?.close()}
            >
              Cancel
            </Button>
            <Button type="submit" className="gap-2" disabled={pending}>
              {pending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Timer className="size-4" aria-hidden="true" />
              )}
              {pending ? "Updating..." : "Save time"}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
