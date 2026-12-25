"use client";

import { useActionState, useEffect, useRef } from "react";
import { LoaderCircle } from "@/components/ui/icons";
import {
  updateQuizSettingsAction,
  type QuizActionState,
} from "@/lib/actions/quizzes";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import QuizSettingsFields, {
  type QuizSettingsInitialValues,
} from "@/components/quiz/quiz-settings-fields";
import { useToast } from "@/components/ui/toast-provider";
import type { Locale } from "@/lib/i18n";
import type { ClassStudent } from "@/lib/quiz-audience";

type QuizSettingsFormProps = {
  quizId: string;
  initial: QuizSettingsInitialValues;
  students?: ClassStudent[];
  lockOtherFields?: boolean;
  onSaved?: () => void;
  locale?: Locale;
  bare?: boolean;
};

const initialState: QuizActionState = { error: null, success: null };

export default function QuizSettingsForm({
  quizId,
  initial,
  students,
  lockOtherFields = false,
  onSaved,
  locale = "en",
  bare = false,
}: QuizSettingsFormProps) {
  const [state, formAction, pending] = useActionState(
    updateQuizSettingsAction,
    initialState
  );
  const { showToast } = useToast();
  const handledRef = useRef<QuizActionState | null>(null);

  useEffect(() => {
    if (handledRef.current === state) return;
    handledRef.current = state;
    if (state.success) {
      showToast(state.success);
      onSaved?.();
    } else if (state.error) {
      showToast(state.error, "error");
    }
  }, [onSaved, showToast, state]);

  const form = (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="quizId" value={quizId} />
      {state.error ? (
        <p
          role="alert"
          className="animate-update rounded-lg border border-border bg-muted p-3 text-sm font-medium"
        >
          {state.error}
        </p>
      ) : null}
      <QuizSettingsFields
        initial={initial}
        students={students}
        lockOtherFields={lockOtherFields}
        locale={locale}
      />
      <Button
        type="submit"
        className="h-11 w-full gap-2"
        disabled={pending}
        aria-busy={pending}
      >
        {pending ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        ) : null}
        {pending ? "Saving settings..." : "Save settings"}
      </Button>
    </form>
  );

  if (bare) return form;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Schedule and display</CardTitle>
        <CardDescription>
          Published quizzes can be adjusted until the first attempt begins.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">{form}</CardContent>
    </Card>
  );
}
