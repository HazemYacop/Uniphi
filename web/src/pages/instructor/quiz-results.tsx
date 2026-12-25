import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, ChartNoAxesColumnIncreasing, Search } from "@/components/ui/icons";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import NotFound from "@/components/layout/not-found";
import { PageLoading } from "@/components/layout/loading";
import { usePageData } from "@/lib/use-page-data";
import LocalDateTime from "@/components/ui/local-date-time";
import SendGradesButton from "@/components/quiz/send-grades-button";
import ExportCsvDialog from "@/components/quiz/export-csv-dialog";
import ExtraTimeForm from "@/components/quiz/extra-time-form";
import PaginationControls from "@/components/dashboard/pagination-controls";

type Analytics = {
  totalPoints: number;
  attemptCount: number;
  submittedCount: number;
  inProgressCount: number;
  averageScore: number | null;
  averagePercentage: number | null;
  hardestQuestions: Array<{
    id: string;
    text: string;
    points: number;
    position: number;
    correctRate: number | null;
  }>;
};

type AttemptRow = {
  id: string;
  student_id: string;
  started_at: string;
  ends_at: string;
  extra_minutes: number;
  submitted_at: string | null;
  score: number | null;
  student: { full_name: string | null; student_id: string | null };
};

type QuizResultsData = {
  quiz: {
    id: string;
    class_id: string;
    title: string;
    start_at: string;
    duration_minutes: number;
    join_window_minutes: number;
    status: string;
    grade_release: string;
    grades_released_at: string | null;
    show_answers_to_students: boolean;
  };
  className: string;
  analytics: Analytics;
  attempts: AttemptRow[];
  totalCount: number;
  currentPage: number;
  pageCount: number;
  search: string;
  pageSize: number;
};

export default function InstructorQuizResultsPage() {
  const { quizId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const search = searchParams.get("search") ?? "";
  const page = searchParams.get("page") ?? "1";
  const [searchInput, setSearchInput] = useState(search);
  const query = new URLSearchParams({ page, ...(search ? { search } : {}) }).toString();
  const { data, loading, error, reload } = usePageData<QuizResultsData>(
    quizId ? `/api/instructor/quizzes/${quizId}/results?${query}` : null
  );

  if (error === "not_found") return <NotFound />;
  if (error) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center">
        <p className="font-semibold text-destructive">{error}</p>
        <button
          type="button"
          className="mt-4 h-10 cursor-pointer rounded-xl border border-border bg-background px-4 text-sm font-medium hover:bg-muted"
          onClick={reload}
        >
          Try again
        </button>
      </div>
    );
  }
  if (loading || !data) return <PageLoading />;

  const { quiz, analytics, attempts } = data;

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = new URLSearchParams();
    if (searchInput.trim()) next.set("search", searchInput.trim());
    navigate(`/instructor/quizzes/${quizId}/results${next.toString() ? `?${next.toString()}` : ""}`);
  }

  const metrics = [
    { label: "Attempts", value: analytics.attemptCount ?? 0 },
    { label: "Submitted", value: analytics.submittedCount ?? 0 },
    { label: "In progress", value: analytics.inProgressCount ?? 0 },
    {
      label: "Average score",
      value:
        analytics.averageScore === null || analytics.averageScore === undefined
          ? "—"
          : `${Number(analytics.averageScore).toFixed(1)} / ${analytics.totalPoints}`,
    },
    {
      label: "Average percent",
      value:
        analytics.averagePercentage === null || analytics.averagePercentage === undefined
          ? "—"
          : `${Math.round(Number(analytics.averagePercentage))}%`,
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-7">
      <Link
        href={`/instructor/quizzes/${quiz.id}`}
        className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
        Back to quiz
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {data.className || "Class"}
          </p>
          <h1 className="display-title mt-1 break-words text-[2.1rem] sm:text-[2.6rem]">
            {quiz.title}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            <LocalDateTime value={quiz.start_at} /> · {quiz.duration_minutes} min ·{" "}
            <span className="capitalize">{quiz.status}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SendGradesButton
            quizId={quiz.id}
            submittedCount={analytics.submittedCount ?? 0}
            releasedAt={quiz.grades_released_at}
            showAnswers={quiz.show_answers_to_students}
          />
          <ExportCsvDialog quizId={quiz.id} />
        </div>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {metrics.map((metric) => (
          <Card key={metric.label}>
            <CardContent className="p-5">
              <p className="text-sm text-muted-foreground">{metric.label}</p>
              <p className="mt-2 text-2xl font-semibold tabular-nums">{metric.value}</p>
            </CardContent>
          </Card>
        ))}
      </section>

      {analytics.hardestQuestions?.length ? (
        <Card>
          <CardContent className="space-y-3 p-5">
            <h2 className="flex items-center gap-2 font-semibold">
              <ChartNoAxesColumnIncreasing className="size-4 text-primary" />
              Hardest questions
            </h2>
            <ul className="space-y-2">
              {analytics.hardestQuestions.map((question) => (
                <li
                  key={question.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border p-3 text-sm"
                >
                  <span className="min-w-0 truncate">
                    Q{Number(question.position) + 1}: {question.text || "Image question"}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">
                    {question.correctRate === null
                      ? "—"
                      : `${Math.round(Number(question.correctRate))}% correct`}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">Attempts</h2>
          <form onSubmit={submitSearch} className="flex w-full max-w-sm items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search student name, ID, or email"
                aria-label="Search attempts"
                className="h-10 w-full rounded-xl border border-input bg-card ps-9 pe-3 text-sm"
              />
            </div>
            <button type="submit" className={buttonVariants({ variant: "outline", className: "h-10" })}>
              Search
            </button>
          </form>
        </div>

        {attempts.length ? (
          <div className="overflow-x-auto rounded-2xl border border-border bg-card">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Student</th>
                  <th className="px-4 py-3 font-medium">Started</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Score</th>
                  <th className="px-4 py-3 font-medium">Extra time</th>
                  <th className="px-4 py-3 font-medium" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {attempts.map((attempt) => (
                  <tr key={attempt.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium">{attempt.student.full_name || "Student"}</p>
                      {attempt.student.student_id ? (
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {attempt.student.student_id}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      <LocalDateTime value={attempt.started_at} />
                    </td>
                    <td className="px-4 py-3">
                      {attempt.submitted_at ? (
                        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                          Submitted
                        </span>
                      ) : (
                        <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                          In progress
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold tabular-nums">
                      {attempt.score === null || attempt.score === undefined
                        ? "—"
                        : `${Number(attempt.score)} / ${analytics.totalPoints}`}
                    </td>
                    <td className="px-4 py-3">
                      {attempt.submitted_at ? (
                        <span className="text-muted-foreground tabular-nums">
                          {attempt.extra_minutes > 0 ? `+${attempt.extra_minutes} min` : "—"}
                        </span>
                      ) : (
                        <ExtraTimeForm
                          quizId={quiz.id}
                          attemptId={attempt.id}
                          extraMinutes={attempt.extra_minutes}
                        />
                      )}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <Link
                        href={`/instructor/quizzes/${quiz.id}/review/${attempt.id}`}
                        className={buttonVariants({ variant: "outline", className: "h-9" })}
                      >
                        Review
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Card className="border-dashed">
            <CardContent className="px-6 py-10 text-center text-sm text-muted-foreground">
              {search ? "No attempts match that search." : "No attempts yet."}
            </CardContent>
          </Card>
        )}

        {data.pageCount > 1 ? (
          <PaginationControls
            basePath={`/instructor/quizzes/${quiz.id}/results`}
            currentPage={data.currentPage}
            totalPages={data.pageCount}
            query={search ? `search=${encodeURIComponent(search)}` : undefined}
          />
        ) : null}
      </section>
    </div>
  );
}
