"use client";

import { useActionState, useEffect, useRef } from "react";
import { LoaderCircle, Plus } from "@/components/ui/icons";
import {
  addQuizQuestionAction,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast-provider";
import QuestionOptionEditor from "@/components/quiz/question-option-editor";
import ImageFilePicker from "@/components/ui/image-file-picker";

type AddQuestionFormProps = {
  quizId: string;
  onAdded?: () => void;
};

const initialState: QuizActionState = { error: null, success: null };

export default function AddQuestionForm({
  quizId,
  onAdded,
}: AddQuestionFormProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState(
    addQuizQuestionAction,
    initialState
  );
  const lastHandledState = useRef(state);
  const { showToast } = useToast();

  useEffect(() => {
    if (lastHandledState.current === state) return;
    lastHandledState.current = state;

    if (state.success) {
      formRef.current?.reset();
      showToast(state.success);
      onAdded?.();
    } else if (state.error) {
      showToast(state.error, "error");
    }
  }, [onAdded, showToast, state]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Plus className="size-4" aria-hidden="true" />
          Add a question
        </CardTitle>
        <CardDescription>
          Add question text or an image, then choose 2–6 answer options and mark
          the correct one.
        </CardDescription>
      </CardHeader>
      <form ref={formRef} action={formAction}>
        <CardContent className="space-y-5">
          <input type="hidden" name="quizId" value={quizId} />
          {state.error ? (
            <p
              role="alert"
              className="animate-update rounded-lg border border-border bg-muted p-3 text-sm font-medium"
            >
              {state.error}
            </p>
          ) : null}
          <div className="space-y-2">
            <Label htmlFor="question-text">Question</Label>
            <textarea
              id="question-text"
              name="questionText"
              maxLength={2000}
              rows={3}
              placeholder="Write the question here, or add an image below"
              className="w-full resize-y rounded-lg border border-input bg-transparent px-3 py-2.5 text-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="question-image">Question image (optional)</Label>
            <ImageFilePicker
              id="question-image"
              name="questionImage"
              buttonLabel="Upload image"
              compressImage
            />
            <p className="text-xs leading-5 text-muted-foreground">
              JPG, PNG, or WebP up to 5 MB. Images are compressed before upload
              and private to authorized quiz participants.
            </p>
          </div>

          <QuestionOptionEditor
            initialOptions={["", "", "", ""]}
            initialCorrectIndex={0}
            idPrefix="new-question"
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="question-points">Points</Label>
              <Input
                id="question-points"
                type="number"
                name="points"
                min="0.1"
                step="0.1"
                defaultValue="1"
                required
                className="h-11"
              />
            </div>
          </div>

          <Button
            type="submit"
            className="h-11 w-full gap-2"
            disabled={pending}
            aria-busy={pending}
          >
            {pending ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="size-4" aria-hidden="true" />
            )}
            {pending ? "Adding question..." : "Add question"}
          </Button>
        </CardContent>
      </form>
    </Card>
  );
}
