"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ChangeEvent, PointerEvent as ReactPointerEvent } from "react";
import { GripVertical, ImagePlus, Plus, Trash2, X } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type AnswerOption = {
  id: string;
  text: string;
  imagePath: string | null;
  imagePreview: string | null;
};

type ExitingOption = {
  option: AnswerOption;
  index: number;
};

type InitialImage = { path: string; url: string } | null;

type QuestionOptionEditorProps = {
  initialOptions: string[];
  initialCorrectIndex: number;
  initialImages?: InitialImage[];
  idPrefix: string;
};

export default function QuestionOptionEditor({
  initialOptions,
  initialCorrectIndex,
  initialImages = [],
  idPrefix,
}: QuestionOptionEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const initialOptionsRef = useRef(initialOptions);
  const initialImagesRef = useRef(initialImages);
  const nextOptionIdRef = useRef(initialOptions.length);
  const removalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const objectUrlsRef = useRef<string[]>([]);
  const [options, setOptions] = useState<AnswerOption[]>(() =>
    initialOptions.map((text, index) => ({
      id: `${idPrefix}-option-${index}`,
      text,
      imagePath: initialImages[index]?.path ?? null,
      imagePreview: initialImages[index]?.url ?? null,
    }))
  );
  const optionsRef = useRef(options);
  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  const fileInputRefs = useRef(new Map<string, HTMLInputElement>());
  const draggedOptionIdRef = useRef<string | null>(null);
  const flipRectsRef = useRef<Map<string, number> | null>(null);
  const [correctIndex, setCorrectIndex] = useState(initialCorrectIndex);
  const [enteringOptionId, setEnteringOptionId] = useState<string | null>(null);
  const [exitingOption, setExitingOption] = useState<ExitingOption | null>(null);
  const [draggingOptionId, setDraggingOptionId] = useState<string | null>(null);

  useEffect(() => {
    const form = editorRef.current?.closest("form");
    if (!form) return;

    function resetEditor() {
      if (removalTimerRef.current) {
        clearTimeout(removalTimerRef.current);
        removalTimerRef.current = null;
      }
      objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      objectUrlsRef.current = [];
      const resetOptions = initialOptionsRef.current.map((text, index) => ({
        id: `${idPrefix}-option-${index}`,
        text,
        imagePath: initialImagesRef.current[index]?.path ?? null,
        imagePreview: initialImagesRef.current[index]?.url ?? null,
      }));
      optionsRef.current = resetOptions;
      setOptions(resetOptions);
      setCorrectIndex(initialCorrectIndex);
      setEnteringOptionId(null);
      setExitingOption(null);
      draggedOptionIdRef.current = null;
      setDraggingOptionId(null);
    }

    form.addEventListener("reset", resetEditor);
    return () => {
      form.removeEventListener("reset", resetEditor);
      if (removalTimerRef.current) {
        clearTimeout(removalTimerRef.current);
      }
      objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [idPrefix, initialCorrectIndex]);

  useLayoutEffect(() => {
    const before = flipRectsRef.current;
    if (!before) return;
    flipRectsRef.current = null;
    for (const option of options) {
      const element = rowRefs.current.get(option.id);
      const oldTop = before.get(option.id);
      if (!element || oldTop === undefined) continue;
      const delta = oldTop - element.getBoundingClientRect().top;
      if (Math.abs(delta) < 1) continue;
      element.style.transition = "none";
      element.style.transform = `translateY(${delta}px)`;
      requestAnimationFrame(() => {
        element.style.transition =
          "transform 200ms cubic-bezier(0.2, 0.7, 0.2, 1)";
        element.style.transform = "";
      });
    }
  }, [options]);

  function commit(next: AnswerOption[]) {
    optionsRef.current = next;
    setOptions(next);
  }

  function updateOption(id: string, text: string) {
    commit(
      optionsRef.current.map((option) =>
        option.id === id ? { ...option, text } : option
      )
    );
  }

  function setOptionImage(id: string, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    objectUrlsRef.current.push(url);
    commit(
      optionsRef.current.map((option) =>
        option.id === id
          ? { ...option, imagePreview: url, imagePath: null }
          : option
      )
    );
  }

  function clearOptionImage(id: string) {
    commit(
      optionsRef.current.map((option) =>
        option.id === id ? { ...option, imagePreview: null, imagePath: null } : option
      )
    );
  }

  function reorderOption(fromIndex: number, toIndex: number) {
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex === toIndex ||
      toIndex >= optionsRef.current.length
    ) {
      return;
    }

    const before = new Map<string, number>();
    for (const option of optionsRef.current) {
      const element = rowRefs.current.get(option.id);
      if (element) before.set(option.id, element.getBoundingClientRect().top);
    }

    const next = [...optionsRef.current];
    const [option] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, option);
    flipRectsRef.current = before;
    commit(next);
    setCorrectIndex((current) => {
      if (current === fromIndex) return toIndex;
      if (fromIndex < current && current <= toIndex) return current - 1;
      if (toIndex <= current && current < fromIndex) return current + 1;
      return current;
    });
  }

  function startDragging(
    id: string,
    event: ReactPointerEvent<HTMLDivElement>
  ) {
    if (exitingOption) return;
    const target = event.target as HTMLElement | null;
    // Let inputs, buttons, and labels keep their normal click behaviour.
    if (target?.closest("input, textarea, button, select, a, label")) return;
    event.preventDefault();
    draggedOptionIdRef.current = id;
    setDraggingOptionId(id);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function continueDragging(event: ReactPointerEvent<HTMLDivElement>) {
    const draggedId = draggedOptionIdRef.current;
    if (!draggedId) return;

    const currentOptions = optionsRef.current;
    const fromIndex = currentOptions.findIndex(
      (option) => option.id === draggedId
    );
    if (fromIndex < 0) return;

    for (let targetIndex = 0; targetIndex < currentOptions.length; targetIndex += 1) {
      const target = rowRefs.current.get(currentOptions[targetIndex].id);
      const bounds = target?.getBoundingClientRect();
      if (!bounds || event.clientY < bounds.top || event.clientY > bounds.bottom) {
        continue;
      }

      const midpoint = bounds.top + bounds.height / 2;
      if (
        (fromIndex < targetIndex && event.clientY > midpoint) ||
        (fromIndex > targetIndex && event.clientY < midpoint)
      ) {
        reorderOption(fromIndex, targetIndex);
      }
      return;
    }
  }

  function stopDragging(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    draggedOptionIdRef.current = null;
    setDraggingOptionId(null);
  }

  function removeOption(id: string) {
    const currentOptions = optionsRef.current;
    if (exitingOption || currentOptions.length <= 2) return;
    const index = currentOptions.findIndex((option) => option.id === id);
    if (index < 0) return;

    const option = currentOptions[index];
    setExitingOption({ option, index });
    const next = currentOptions.filter((item) => item.id !== id);
    commit(next);
    setCorrectIndex((current) => {
      if (current === index) return Math.min(index, currentOptions.length - 2);
      return current > index ? current - 1 : current;
    });
    removalTimerRef.current = setTimeout(() => {
      setExitingOption(null);
      removalTimerRef.current = null;
    }, 180);
  }

  function addOption() {
    if (exitingOption || optionsRef.current.length >= 6) return;
    const option: AnswerOption = {
      id: `${idPrefix}-option-${nextOptionIdRef.current++}`,
      text: "",
      imagePath: null,
      imagePreview: null,
    };
    commit([...optionsRef.current, option]);
    setEnteringOptionId(option.id);
  }

  const displayedOptions = options.map((option, index) => ({
    option,
    index,
    isExiting: false,
  }));
  if (exitingOption) {
    displayedOptions.splice(exitingOption.index, 0, {
      ...exitingOption,
      isExiting: true,
    });
  }

  return (
    <div ref={editorRef} className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium">Answer options</p>
        <span className="text-xs tabular-nums text-muted-foreground">
          {options.length} of 6
        </span>
      </div>
      {displayedOptions.map(({ option, index, isExiting }) => {
        const label = String.fromCharCode(65 + index);
        const inputId = option.id;
        const isEntering = enteringOptionId === option.id && !isExiting;
        const isDragging = draggingOptionId === option.id;

        return (
          <div
            key={option.id}
            ref={(element) => {
              if (element) rowRefs.current.set(option.id, element);
              else rowRefs.current.delete(option.id);
            }}
            data-option-row
            aria-hidden={isExiting || undefined}
            onPointerDown={(event) => startDragging(option.id, event)}
            onPointerMove={continueDragging}
            onPointerUp={stopDragging}
            onPointerCancel={stopDragging}
            onLostPointerCapture={() => {
              draggedOptionIdRef.current = null;
              setDraggingOptionId(null);
            }}
            className={`flex items-start gap-2 rounded-xl border border-border p-2.5 transition-colors sm:gap-3 sm:p-3 ${
              !isExiting && !isDragging ? "cursor-grab active:cursor-grabbing" : ""
            } ${
              isExiting
                ? "option-row-exit"
                : isEntering
                  ? "option-row-enter"
                  : isDragging
                    ? "border-primary bg-primary/5"
                    : ""
            }`}
            onAnimationEnd={() => {
              if (isEntering) setEnteringOptionId(null);
            }}
          >
            <span
              className="mt-2.5 flex size-5 shrink-0 items-center justify-center text-muted-foreground"
              aria-hidden="true"
            >
              <GripVertical className="size-4" />
            </span>
            <label
              htmlFor={`${inputId}-correct`}
              className="flex min-h-11 shrink-0 cursor-pointer items-center gap-2"
            >
              <input
                id={`${inputId}-correct`}
                type="radio"
                name={isExiting ? undefined : "correctOption"}
                value={index}
                checked={!isExiting && correctIndex === index}
                disabled={isExiting || Boolean(exitingOption)}
                onChange={() => setCorrectIndex(index)}
                className="size-4 cursor-pointer accent-primary"
                aria-label={`Mark option ${label} as correct`}
              />
              <span className="grid size-7 place-items-center rounded-lg bg-primary/10 text-xs font-semibold text-primary">
                {label}
              </span>
            </label>

            <div className="min-w-0 flex-1 space-y-1.5">
              <Input
                id={inputId}
                name={isExiting ? undefined : `option${index + 1}`}
                disabled={isExiting}
                maxLength={500}
                aria-label={`Option ${label}`}
                placeholder={`Option ${label}`}
                value={option.text}
                onChange={(event) => updateOption(option.id, event.target.value)}
                className="h-11 min-w-0"
              />
              <input
                type="hidden"
                name={isExiting ? undefined : `optionImagePath${index + 1}`}
                value={option.imagePath ?? ""}
              />
              <div className="flex flex-wrap items-center gap-2">
                {option.imagePreview ? (
                  <div className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={option.imagePreview}
                      alt={`Preview for option ${label}`}
                      className="h-14 w-20 rounded-lg border border-border object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => clearOptionImage(option.id)}
                      disabled={isExiting}
                      aria-label={`Remove the image for option ${label}`}
                      title="Remove image"
                      className="absolute -end-1.5 -top-1.5 grid size-5 cursor-pointer place-items-center rounded-full border border-border bg-card text-muted-foreground shadow-sm transition-colors hover:bg-destructive hover:text-white"
                    >
                      <X className="size-3" aria-hidden="true" />
                    </button>
                  </div>
                ) : null}
                <button
                  type="button"
                  disabled={isExiting}
                  onClick={() => fileInputRefs.current.get(option.id)?.click()}
                  className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-border px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <ImagePlus className="size-3.5" aria-hidden="true" />
                  {option.imagePreview ? "Replace image" : "Add image"}
                </button>
                <input
                  ref={(element) => {
                    if (element) fileInputRefs.current.set(option.id, element);
                    else fileInputRefs.current.delete(option.id);
                  }}
                  type="file"
                  name={isExiting ? undefined : `optionImage${index + 1}`}
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={isExiting}
                  onChange={(event) => setOptionImage(option.id, event)}
                />
                <span className="text-[0.68rem] text-muted-foreground">
                  Optional JPG, PNG, or WebP up to 5 MB
                </span>
              </div>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="mt-0.5 size-8 shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              aria-label={`Remove option ${label}`}
              title="Remove option"
              disabled={options.length <= 2 || Boolean(exitingOption)}
              onClick={() => removeOption(option.id)}
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </Button>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-2">
        {options.length < 6 ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 cursor-pointer gap-2 border-primary/40 text-primary hover:border-primary/70 hover:bg-primary/5"
            disabled={Boolean(exitingOption)}
            onClick={addOption}
          >
            <Plus className="size-4" aria-hidden="true" />
            Add option
          </Button>
        ) : null}
      </div>
      <p className="text-xs leading-5 text-muted-foreground">
        Drag an option to reorder it. Select the correct answer. Options need
        text, an image, or both. You can add images to answer choices so
        students can see them clearly.
      </p>
    </div>
  );
}
