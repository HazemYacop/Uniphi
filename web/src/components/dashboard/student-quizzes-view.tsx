"use client";

import { useEffect, useMemo, useState } from "react";
import StudentQuizList from "@/components/dashboard/student-quiz-list";
import type { StudentQuiz } from "@/lib/student-quizzes";

type View = "upcoming" | "past";

const views: Array<{ value: View; label: string; href: string }> = [
  { value: "upcoming", label: "Upcoming", href: "/student/quizzes" },
  { value: "past", label: "Past", href: "/student/quizzes?view=past" },
];

function readView(): View {
  return new URLSearchParams(window.location.search).get("view") === "past"
    ? "past"
    : "upcoming";
}

export default function StudentQuizzesView({
  initialView,
  upcomingQuizzes,
  pastQuizzes,
  classNameById,
}: {
  initialView: View;
  upcomingQuizzes: StudentQuiz[];
  pastQuizzes: StudentQuiz[];
  classNameById: Record<string, string>;
}) {
  const [view, setView] = useState<View>(initialView);
  const classes = useMemo(() => new Map(Object.entries(classNameById)), [classNameById]);

  useEffect(() => {
    const sync = () => {
      const next = readView();
      setView((current) => (current === next ? current : next));
    };
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  const selectView = (next: View) => {
    if (next === view) return;
    setView(next);
    const url = new URL(window.location.href);
    if (next === "past") url.searchParams.set("view", "past");
    else url.searchParams.delete("view");
    window.history.pushState(null, "", `${url.pathname}${url.search}${url.hash}`);
  };

  const quizzes = view === "past" ? pastQuizzes : upcomingQuizzes;

  return (
    <div className="mx-auto max-w-6xl space-y-7">
      <header>
        <p className="text-sm font-medium text-primary">Student workspace</p>
        <h1
          key={view}
          className="quizHeadingSwap mt-2 text-3xl font-semibold tracking-tight sm:text-4xl"
        >
          {view === "past" ? "Past quizzes" : "Quizzes"}
        </h1>
        <p className="mt-2 text-muted-foreground">
          Check what is coming up, join an active quiz, or look back at past quizzes.
        </p>
      </header>

      <nav aria-label="Quiz views" className="quizTabs" data-view={view}>
        <span aria-hidden="true" className="quizTabIndicator" />
        {views.map((item) => {
          const selected = item.value === view;
          return (
            <a
              key={item.value}
              href={item.href}
              data-no-transition
              aria-current={selected ? "page" : undefined}
              onClick={(event) => {
                if (
                  event.button !== 0 ||
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey
                ) {
                  return;
                }
                event.preventDefault();
                selectView(item.value);
              }}
              className="quizTab"
            >
              {item.label}
            </a>
          );
        })}
      </nav>

      <div
        key={view}
        className="quizPane"
        role="region"
        aria-label={view === "past" ? "Past quizzes" : "Upcoming quizzes"}
      >
        <StudentQuizList
          quizzes={quizzes}
          classNameById={classes}
          emptyView={view}
        />
      </div>
    </div>
  );
}
