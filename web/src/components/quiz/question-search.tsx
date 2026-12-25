"use client";

import { useMemo, useState } from "react";
import { Search, X } from "@/components/ui/icons";

export type QuestionSearchItem = {
  id: string;
  number: number;
  text: string;
};

export default function QuestionSearch({
  questions,
  placeholder = "Search questions",
  emptyLabel = "No matching questions",
}: {
  questions: QuestionSearchItem[];
  placeholder?: string;
  emptyLabel?: string;
}) {
  const [query, setQuery] = useState("");

  const matches = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return [];
    return questions
      .filter(
        (question) =>
          question.text.toLowerCase().includes(normalized) ||
          String(question.number) === normalized
      )
      .slice(0, 8);
  }, [query, questions]);

  const jumpTo = (id: string) => {
    const element = document.getElementById(`question-${id}`);
    if (!element) return;
    element.scrollIntoView({ behavior: "smooth", block: "center" });
    element.classList.remove("question-search-highlight");
    // Restart the animation when the same result is clicked twice.
    void element.offsetWidth;
    element.classList.add("question-search-highlight");
    window.setTimeout(() => {
      element.classList.remove("question-search-highlight");
    }, 2200);
    setQuery("");
  };

  return (
    <div className="relative">
      <label htmlFor="question-search" className="sr-only">
        {placeholder}
      </label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          id="question-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={placeholder}
          className="h-11 w-full rounded-xl border border-input bg-background ps-9 pe-9 text-sm shadow-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none"
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Clear question search"
            className="absolute end-2 top-1/2 grid size-7 -translate-y-1/2 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {query.trim() ? (
        <ul className="absolute inset-x-0 top-full z-30 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-border bg-popover p-1 shadow-xl">
          {matches.length ? (
            matches.map((question) => (
              <li key={question.id}>
                <button
                  type="button"
                  onClick={() => jumpTo(question.id)}
                  className="flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 text-start text-sm transition-colors hover:bg-muted"
                >
                  <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md bg-muted text-xs font-semibold tabular-nums">
                    {question.number}
                  </span>
                  <span className="line-clamp-2 min-w-0 leading-5">
                    {question.text || `Image question #${question.number}`}
                  </span>
                </button>
              </li>
            ))
          ) : (
            <li className="px-3 py-3 text-sm text-muted-foreground">{emptyLabel}</li>
          )}
        </ul>
      ) : null}
    </div>
  );
}
