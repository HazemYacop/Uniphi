"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Loader2, Send } from "@/components/ui/icons";
import {
  createComplaintAction,
  type ComplaintActionState,
} from "@/lib/actions/complaints";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import Select from "@/components/ui/select";
import { useToast } from "@/components/ui/toast-provider";
import type { ComplaintQuizOption } from "@/lib/complaints";
import type { Locale } from "@/lib/i18n";
import { getComplaintCopy } from "@/lib/complaint-copy";

const EMPTY: ComplaintActionState = { error: null, success: null, complaintId: null };

export default function ComplaintForm({
  quizzes,
  fixedQuizId,
  fixedAttemptId,
  compact = false,
  locale = "en",
  onSuccess,
}: {
  quizzes: ComplaintQuizOption[];
  fixedQuizId?: string;
  fixedAttemptId?: string;
  compact?: boolean;
  locale?: Locale;
  onSuccess?: (complaintId: string | null) => void;
}) {
  const [state, action, pending] = useActionState(createComplaintAction, EMPTY);
  const { showToast } = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const handledRef = useRef<ComplaintActionState | null>(null);
  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;
  const [classId, setClassId] = useState("");
  const [quizId, setQuizId] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const copy = getComplaintCopy(locale);

  useEffect(() => {
    if (handledRef.current === state) return;
    handledRef.current = state;
    if (state.error) showToast(state.error, "error");
    else if (state.success) {
      showToast(state.success, "success");
      formRef.current?.reset();
      setClassId("");
      setQuizId("");
      setAcknowledged(false);
      onSuccessRef.current?.(state.complaintId ?? null);
    }
  }, [showToast, state]);

  const classOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const quiz of quizzes) {
      if (!seen.has(quiz.class_id)) seen.set(quiz.class_id, quiz.class_name);
    }
    return Array.from(seen, ([value, label]) => ({ value, label }));
  }, [quizzes]);

  const quizOptions = useMemo(
    () =>
      quizzes
        .filter((quiz) => quiz.class_id === classId)
        .map((quiz) => ({
          value: quiz.quiz_id,
          label: quiz.quiz_title,
        })),
    [classId, quizzes]
  );

  return (
    <form ref={formRef} action={action} className="space-y-4">
      {state.error ? (
        <p
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {state.error}
        </p>
      ) : null}
      {state.success ? (
        <p
          role="status"
          className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-800 dark:text-emerald-200"
        >
          {state.success}
        </p>
      ) : null}

      {fixedQuizId ? (
        <input type="hidden" name="quizId" value={fixedQuizId} />
      ) : (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="complaint-class">{copy.class}</Label>
              <Select
                id="complaint-class"
                value={classId}
                onChange={(value) => {
                  setClassId(value);
                  setQuizId("");
                }}
                options={classOptions}
                placeholder={copy.pickClass}
                ariaLabel={copy.class}
              />
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="complaint-quiz">{copy.quiz}</Label>
              <Select
                id="complaint-quiz"
                name="quizId"
                value={quizId}
                onChange={setQuizId}
                options={quizOptions}
                disabled={!classId}
                placeholder={copy.pickQuiz}
                ariaLabel={copy.quiz}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {copy.onePerQuiz}
          </p>
        </div>
      )}
      {fixedAttemptId ? (
        <input type="hidden" name="attemptId" value={fixedAttemptId} />
      ) : null}

      <div className="space-y-2">
        <Label htmlFor={`complaint-message-${fixedQuizId ?? "new"}`}>
          {copy.issueLabel}
        </Label>
        <textarea
          id={`complaint-message-${fixedQuizId ?? "new"}`}
          name="message"
          required
          minLength={10}
          maxLength={2000}
          rows={compact ? 3 : 5}
          placeholder={copy.issuePlaceholder}
          className="w-full rounded-xl border border-input bg-card px-3 py-2.5 text-sm outline-none transition-shadow focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25"
        />
      </div>

      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-primary/30 bg-primary/[0.06] p-3 text-sm leading-6 text-foreground">
        <input
          type="checkbox"
          name="trollWarning"
          required
          checked={acknowledged}
          onChange={(event) => setAcknowledged(event.target.checked)}
          className="mt-1 size-4 shrink-0 cursor-pointer accent-[var(--primary)]"
        />
        <span>
          <span className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="size-4" aria-hidden="true" />
            {copy.warningTitle}
          </span>
          {copy.warningBody}
        </span>
      </label>

      <Button
        type="submit"
        className="h-11 w-full gap-2 sm:w-auto"
        disabled={pending || !acknowledged || (!fixedQuizId && !quizId)}
      >
        {pending ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <Send className="size-4" aria-hidden="true" />
        )}
        {pending ? copy.submitting : copy.submit}
      </Button>
    </form>
  );
}
