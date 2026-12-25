"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { ImagePlus, LoaderCircle, Pencil, X } from "@/components/ui/icons";
import {
  updateQuizQuestionAction,
  type QuizActionState,
} from "@/lib/actions/quizzes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast-provider";
import QuestionOptionEditor from "@/components/quiz/question-option-editor";

type EditableOption = {
  id: string;
  text: string;
  position: number;
  imagePath?: string | null;
  imageUrl?: string | null;
};

type EditQuestionFormProps = {
  quizId: string;
  questionId: string;
  text: string;
  points: number;
  imageUrl: string | null;
  imagePath?: string | null;
  options: EditableOption[];
  correctOptionId: string | undefined;
};

const initialState: QuizActionState = { error: null, success: null };

export default function EditQuestionForm({
  quizId,
  questionId,
  text,
  points,
  imageUrl,
  imagePath = null,
  options,
  correctOptionId,
}: EditQuestionFormProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const [mounted, setMounted] = useState(false);
  const [removeImage, setRemoveImage] = useState(false);
  const [pendingPreview, setPendingPreview] = useState<string | null>(null);
  const [state, formAction, pending] = useActionState(
    updateQuizQuestionAction,
    initialState
  );
  const { showToast } = useToast();
  const hasImage = !removeImage && Boolean(imageUrl || imagePath);
  const previewSrc = pendingPreview ?? imageUrl;

  useEffect(() => {
    if (state.success) {
      showToast(state.success);
      dialogRef.current?.close();
    } else if (state.error) {
      showToast(state.error, "error");
    }
  }, [showToast, state.error, state.success]);

  useEffect(() => {
    if (!mounted) return;
    dialogRef.current?.showModal();
  }, [mounted]);

  useEffect(() => {
    return () => {
      if (pendingPreview) URL.revokeObjectURL(pendingPreview);
    };
  }, [pendingPreview]);

  const clearPending = () => {
    if (replaceInputRef.current) replaceInputRef.current.value = "";
    setPendingPreview(null);
  };

  const chooseFile = () => replaceInputRef.current?.click();

  const handleFileChange = (file: File | null) => {
    setPendingPreview(file ? URL.createObjectURL(file) : null);
    if (file) setRemoveImage(false);
  };

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-10"
        aria-label="Edit question"
        title="Edit question"
        aria-haspopup="dialog"
        onClick={() => setMounted(true)}
      >
        <Pencil className="size-4" aria-hidden="true" />
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby={`edit-question-title-${questionId}`}
        className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/50"
        onClose={() => setMounted(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            dialogRef.current?.close();
          }
        }}
      >
        {mounted ? (
          <form action={formAction} className="p-4 sm:p-6">
            <input type="hidden" name="quizId" value={quizId} />
            <input type="hidden" name="questionId" value={questionId} />
            <header className="mb-5 flex items-center justify-between gap-4">
              <h2
                id={`edit-question-title-${questionId}`}
                className="text-xl font-semibold"
              >
                Edit question
              </h2>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Close question editor"
                onClick={() => dialogRef.current?.close()}
              >
                <X className="size-5" aria-hidden="true" />
              </Button>
            </header>
            {state.error ? (
              <p
                role="alert"
                className="animate-update mb-4 rounded-lg border border-red-500/30 bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-100"
              >
                {state.error}
              </p>
            ) : null}

            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor={`question-text-${questionId}`}>Question</Label>
                <textarea
                  id={`question-text-${questionId}`}
                  name="questionText"
                  maxLength={2000}
                  rows={3}
                  defaultValue={text}
                  placeholder="Write the question here, or add an image below"
                  className="w-full resize-y rounded-lg border border-input bg-transparent px-3 py-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                />
              </div>

              <QuestionOptionEditor
                initialOptions={options.map((option) => option.text)}
                initialImages={options.map((option) =>
                  option.imagePath
                    ? { path: option.imagePath, url: option.imageUrl ?? "" }
                    : null
                )}
                initialCorrectIndex={Math.max(
                  0,
                  options.findIndex((option) => option.id === correctOptionId)
                )}
                idPrefix={`edit-${questionId}`}
              />

              <div className="space-y-2">
                <Label htmlFor={`question-points-${questionId}`}>Points</Label>
                <Input
                  id={`question-points-${questionId}`}
                  type="number"
                  name="points"
                  min="0.1"
                  step="0.1"
                  defaultValue={points}
                  required
                  className="h-11"
                />
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium">Question image</p>
                {removeImage ? (
                  <input type="hidden" name="removeQuestionImage" value="1" />
                ) : null}
                {hasImage ? (
                  <div className="relative w-fit">
                    {previewSrc ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={previewSrc}
                        alt="Current question image"
                        className="max-h-40 rounded-xl border border-border object-contain"
                      />
                    ) : (
                      <div className="grid h-28 w-44 place-items-center rounded-xl border border-dashed border-border bg-muted/50 px-3 text-center text-xs text-muted-foreground">
                        Image saved
                      </div>
                    )}
                    <button
                      type="button"
                      aria-label="Remove the question image"
                      title="Remove the question image"
                      onClick={() => {
                        clearPending();
                        setRemoveImage(true);
                      }}
                      className="absolute -end-2 -top-2 grid size-6 cursor-pointer place-items-center rounded-full border border-border bg-card text-muted-foreground shadow-sm transition-colors hover:bg-destructive hover:text-white"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={replaceInputRef}
                    id={`replace-question-image-${questionId}`}
                    type="file"
                    name="questionImage"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={(event) =>
                      handleFileChange(event.target.files?.[0] ?? null)
                    }
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 cursor-pointer gap-2"
                    onClick={chooseFile}
                  >
                    <ImagePlus className="size-4" aria-hidden="true" />
                    {hasImage ? "Replace image" : "Upload image"}
                  </Button>
                  {removeImage ? (
                    <button
                      type="button"
                      className="text-link text-xs"
                      onClick={() => setRemoveImage(false)}
                    >
                      Keep the current image
                    </button>
                  ) : null}
                </div>
                <p className="text-xs leading-5 text-muted-foreground">
                  JPG, PNG, or WebP up to 5 MB. Use the X to remove the image.
                </p>
              </div>
            </div>

            <Button
              type="submit"
              className="mt-5 h-11 w-full gap-2 sm:w-auto"
              disabled={pending}
              aria-busy={pending}
            >
              {pending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : null}
              {pending ? "Saving question..." : "Save question"}
            </Button>
          </form>
        ) : null}
      </dialog>
    </>
  );
}
