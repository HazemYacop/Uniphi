"use client";

import { useEffect, useMemo, useState, useActionState } from "react";
import { createPortal } from "react-dom";
import {
  Download,
  ListChecks,
  Loader2,
  Search,
  X,
} from "@/components/ui/icons";
import {
  importQuizQuestionsAction,
  type QuizActionState,
} from "@/lib/actions/quizzes";
import { Button } from "@/components/ui/button";
import Select from "@/components/ui/select";
import { useToast } from "@/components/ui/toast-provider";

export type ImportSource = {
  id: string;
  title: string;
  classId: string;
  className: string;
  questions: Array<{ id: string; text: string; points: number }>;
};

const EMPTY_STATE: QuizActionState = { error: null, success: null };
const MAX_IMPORT = 100;
const PAGE_SIZE = 40;

export default function ImportQuestionsDialog({
  quizId,
  sources,
}: {
  quizId: string;
  sources: ImportSource[];
}) {
  const [open, setOpen] = useState(false);
  const [classId, setClassId] = useState(sources[0]?.classId ?? "");
  const [sourceId, setSourceId] = useState(sources[0]?.id ?? "");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [search, setSearch] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [limitError, setLimitError] = useState<string | null>(null);
  const [state, formAction, pending] = useActionState(
    importQuizQuestionsAction,
    EMPTY_STATE
  );
  const { showToast } = useToast();

  useEffect(() => {
    if (state.success) showToast(state.success);
    else if (state.error) showToast(state.error, "error");
  }, [showToast, state.error, state.success]);

  const classOptions = useMemo(() => {
    const byId = new Map<string, string>();
    for (const source of sources) {
      if (!byId.has(source.classId)) byId.set(source.classId, source.className);
    }
    return [...byId.entries()].map(([value, label]) => ({ value, label }));
  }, [sources]);

  const quizzesInClass = useMemo(
    () => sources.filter((source) => source.classId === classId),
    [classId, sources]
  );

  const quizOptions = useMemo(
    () =>
      quizzesInClass.map((item) => ({
        value: item.id,
        label: item.title,
      })),
    [quizzesInClass]
  );

  if (!sources.length) return null;

  const source =
    quizzesInClass.find((item) => item.id === sourceId) ?? quizzesInClass[0];

  const normalizedSearch = search.trim().toLowerCase();
  const indexedQuestions = source
    ? source.questions.map((question, index) => ({
        question,
        index: index + 1,
      }))
    : [];
  const filteredQuestions = normalizedSearch
    ? indexedQuestions.filter(({ question, index }) =>
        (
          question.text || `image question #${index}`
        )
          .toLowerCase()
          .includes(normalizedSearch)
      )
    : indexedQuestions;
  const shownQuestions = filteredQuestions.slice(0, visibleCount);
  const allShownSelected =
    shownQuestions.length > 0 &&
    shownQuestions.every(({ question }) => selectedIds.has(question.id));

  function resetSelectionFor(nextQuizId: string) {
    setSourceId(nextQuizId);
    setSelectedIds(new Set());
    setSearch("");
    setVisibleCount(PAGE_SIZE);
    setLimitError(null);
  }

  function changeClass(nextClassId: string) {
    setClassId(nextClassId);
    const firstQuiz = sources.find((item) => item.classId === nextClassId);
    resetSelectionFor(firstQuiz?.id ?? "");
  }

  function toggleQuestion(id: string) {
    setLimitError(null);
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        if (next.size >= MAX_IMPORT) {
          setLimitError(`You can import up to ${MAX_IMPORT} questions at a time.`);
          return current;
        }
        next.add(id);
      }
      return next;
    });
  }

  function toggleShown() {
    setLimitError(null);
    setSelectedIds((current) => {
      const next = new Set(current);
      if (allShownSelected) {
        for (const { question } of shownQuestions) next.delete(question.id);
      } else {
        for (const { question } of shownQuestions) {
          if (next.size >= MAX_IMPORT) {
            setLimitError(`You can import up to ${MAX_IMPORT} questions at a time.`);
            break;
          }
          next.add(question.id);
        }
      }
      return next;
    });
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="h-10 w-full gap-2"
        onClick={() => {
          setSelectedIds(new Set());
          setSearch("");
          setVisibleCount(PAGE_SIZE);
          setLimitError(null);
          setOpen(true);
        }}
      >
        <Download className="size-4" aria-hidden="true" />
        Import questions
      </Button>

      {open
        ? createPortal(
            <div
              className="fixed inset-0 z-50 grid min-h-dvh place-items-center bg-black/45 p-4 backdrop-blur-md"
              role="dialog"
              aria-modal="true"
              aria-labelledby="import-dialog-title"
              onClick={(event) => {
                if (event.target === event.currentTarget) setOpen(false);
              }}
            >
              <div className="profile-menu-enter flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-border bg-background shadow-2xl">
                <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
                  <div>
                    <h2
                      id="import-dialog-title"
                      className="text-lg font-semibold"
                    >
                      Import questions
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Copy questions from another quiz. Images are reused, not
                      duplicated in storage.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Close import dialog"
                    onClick={() => setOpen(false)}
                  >
                    <X className="size-5" aria-hidden="true" />
                  </Button>
                </div>

                <form
                  action={formAction}
                  className="flex min-h-0 flex-1 flex-col"
                >
                  <input type="hidden" name="quizId" value={quizId} />
                  <input
                    type="hidden"
                    name="sourceQuizId"
                    value={source?.id ?? ""}
                  />
                  {[...selectedIds].map((id) => (
                    <input key={id} type="hidden" name="questionIds" value={id} />
                  ))}

                  <div className="grid gap-4 border-b border-border px-5 py-4 sm:grid-cols-2 sm:px-6">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="import-class"
                        className="text-sm font-medium"
                      >
                        Class
                      </label>
                      <Select
                        id="import-class"
                        value={classId}
                        onChange={changeClass}
                        options={classOptions}
                        ariaLabel="Choose a class to import from"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="import-source"
                        className="text-sm font-medium"
                      >
                        Quiz
                      </label>
                      <Select
                        id="import-source"
                        value={source?.id ?? ""}
                        onChange={resetSelectionFor}
                        options={quizOptions}
                        placeholder="Choose a quiz"
                        disabled={!quizOptions.length}
                        ariaLabel="Choose a quiz to import from"
                      />
                    </div>
                  </div>

                  <div className="flex min-h-0 flex-1 flex-col gap-3 px-5 py-4 sm:px-6">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="relative min-w-0 flex-1 sm:max-w-xs">
                        <Search
                          className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <input
                          type="search"
                          value={search}
                          onChange={(event) => {
                            setSearch(event.target.value);
                            setVisibleCount(PAGE_SIZE);
                          }}
                          placeholder="Search questions"
                          aria-label="Search questions in this quiz"
                          className="h-10 w-full rounded-xl border border-input bg-card ps-9 pe-3 text-sm shadow-sm outline-none transition-all placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs tabular-nums text-muted-foreground">
                          {selectedIds.size} selected
                          {source ? ` / ${source.questions.length}` : ""}
                        </span>
                        {source?.questions.length ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-9 gap-1.5"
                            disabled={!shownQuestions.length}
                            onClick={toggleShown}
                          >
                            <ListChecks className="size-3.5" aria-hidden="true" />
                            {allShownSelected ? "Clear shown" : "Select all shown"}
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    {limitError ? (
                      <p role="alert" className="text-sm text-destructive">
                        {limitError}
                      </p>
                    ) : null}

                    <div className="min-h-40 flex-1 overflow-y-auto rounded-xl border border-border">
                      {source && filteredQuestions.length ? (
                        <ul className="divide-y divide-border">
                          {shownQuestions.map(({ question, index }) => {
                            const checked = selectedIds.has(question.id);
                            return (
                              <li key={question.id}>
                                <label className="flex cursor-pointer items-start gap-2.5 px-3 py-2.5 text-sm transition-colors hover:bg-muted/60">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleQuestion(question.id)}
                                    className="mt-0.5 size-4 shrink-0 cursor-pointer accent-primary"
                                  />
                                  <span className="flex min-w-0 flex-1 items-start gap-2">
                                    <span className="grid min-w-6 shrink-0 place-items-center rounded bg-muted px-1 py-0.5 text-[0.65rem] font-semibold tabular-nums">
                                      {index}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                      <span className="line-clamp-2 leading-5">
                                        {question.text ||
                                          `Image question #${index}`}
                                      </span>
                                      <span className="mt-0.5 block text-xs text-muted-foreground">
                                        {question.points}{" "}
                                        {question.points === 1
                                          ? "point"
                                          : "points"}
                                      </span>
                                    </span>
                                  </span>
                                </label>
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                          {source && source.questions.length
                            ? "No questions match this search."
                            : "This quiz has no questions to import."}
                        </p>
                      )}
                    </div>

                    {filteredQuestions.length > shownQuestions.length ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-9 self-center"
                        onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                      >
                        Show {Math.min(PAGE_SIZE, filteredQuestions.length - shownQuestions.length)}{" "}
                        more ({filteredQuestions.length - shownQuestions.length} left)
                      </Button>
                    ) : null}

                    {state.error ? (
                      <p role="alert" className="text-sm text-destructive">
                        {state.error}
                      </p>
                    ) : null}
                    {state.success ? (
                      <p
                        role="status"
                        className="rounded-xl bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300"
                      >
                        {state.success}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-4 sm:px-6">
                    <Button
                      type="button"
                      variant="outline"
                      className="h-10"
                      onClick={() => setOpen(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      className="h-10 gap-2"
                      disabled={
                        pending ||
                        !source?.questions.length ||
                        selectedIds.size === 0
                      }
                    >
                      {pending ? (
                        <Loader2
                          className="size-4 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <Download className="size-4" aria-hidden="true" />
                      )}
                      {pending
                        ? "Importing..."
                        : `Import selected${selectedIds.size ? ` (${selectedIds.size})` : ""}`}
                    </Button>
                  </div>
                </form>
              </div>
            </div>,
            document.body
          )
        : null}
    </>
  );
}
