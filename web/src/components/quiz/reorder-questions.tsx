"use client";

import { useTransition } from "react";
import { ArrowDown, ArrowUp, Loader2 } from "@/components/ui/icons";
import { reorderQuizQuestionsAction, type QuizActionState } from "@/lib/actions/quizzes";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast-provider";

const EMPTY_STATE: QuizActionState = { error: null, success: null };

export default function ReorderQuestions({
  quizId,
  questionId,
  isFirst,
  isLast,
}: {
  quizId: string;
  questionId: string;
  isFirst: boolean;
  isLast: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const { showToast } = useToast();

  const move = (direction: "up" | "down") => {
    const formData = new FormData();
    formData.set("quizId", quizId);
    formData.set("questionId", questionId);
    formData.set("direction", direction);
    startTransition(async () => {
      const result = await reorderQuizQuestionsAction(EMPTY_STATE, formData);
      if (result.error) showToast(result.error, "error");
    });
  };

  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8"
        aria-label="Move question up"
        title="Move up"
        disabled={pending || isFirst}
        onClick={() => move("up")}
      >
        {pending ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <ArrowUp className="size-3.5" aria-hidden="true" />
        )}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8"
        aria-label="Move question down"
        title="Move down"
        disabled={pending || isLast}
        onClick={() => move("down")}
      >
        <ArrowDown className="size-3.5" aria-hidden="true" />
      </Button>
    </div>
  );
}
