import Link from "next/link";
import { useSearchParams } from "react-router-dom";
import { ArrowUpRight, ChartNoAxesColumnIncreasing } from "@/components/ui/icons";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import PaginationControls from "@/components/dashboard/pagination-controls";
import LocalDateTime from "@/components/ui/local-date-time";
import Odometer from "@/components/ui/odometer";
import { isQuizFinished, isQuizInProgress } from "@/lib/quiz-time";
import { usePageData } from "@/lib/use-page-data";
import { PageLoading } from "@/components/layout/loading";

type ResultQuiz = {
  id: string;
  class_id: string;
  title: string;
  start_at: string;
  join_window_minutes: number;
  duration_minutes: number;
  status: string;
};

type ResultsData = {
  quizzes: ResultQuiz[];
  totalQuizCount: number;
  publishedCount: number;
  draftCount: number;
  pageCount: number;
  currentPage: number;
  classNameById: Record<string, string>;
};

const statusStyles = {
  finished: "border-border bg-secondary text-secondary-foreground",
  live: "border-primary/30 bg-primary/10 text-primary",
  published:
    "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  cancelled: "border-muted-foreground/25 bg-muted text-muted-foreground",
  draft: "border-border bg-muted text-muted-foreground",
} as const;

export default function InstructorResultsPage() {
  const [searchParams] = useSearchParams();
  const page = searchParams.get("page") ?? "1";
  const { data, loading, error, reload } = usePageData<ResultsData>(
    `/api/instructor/results?page=${encodeURIComponent(page)}`
  );

  if (loading) return <PageLoading />;
  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center">
        <p className="font-semibold text-destructive">{error ?? "Could not load results."}</p>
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

  const quizzes = data.quizzes ?? [];
  const classNames = data.classNameById ?? {};
  const totalQuizCount = data.totalQuizCount ?? 0;
  const publishedCount = data.publishedCount ?? 0;
  const draftCount = data.draftCount ?? 0;
  const now = Date.now();

  return (
    <div className="mx-auto max-w-6xl space-y-7">
      <header>
        <h1 className="display-title text-[2.2rem] sm:text-[2.75rem]">Results</h1>
        <p className="mt-3 max-w-xl text-[0.98rem] leading-7 text-muted-foreground">
          Open a quiz report to review scores, submissions, and question
          analytics. Live reports refresh on their own once a quiz opens.
        </p>
      </header>

      {totalQuizCount > 0 ? (
        <dl className="flex flex-wrap items-center gap-x-8 gap-y-3 border-y border-border py-4">
          <div className="flex items-baseline gap-2.5">
            <dt className="order-2 text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
              Quizzes
            </dt>
            <dd className="text-2xl font-semibold tracking-tight">
              <Odometer value={totalQuizCount} durationMs={560} />
            </dd>
          </div>
          <div className="flex items-baseline gap-2.5">
            <dt className="order-2 text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
              Published
            </dt>
            <dd className="text-2xl font-semibold tracking-tight">
              <Odometer value={publishedCount} durationMs={560} />
            </dd>
          </div>
          <div className="flex items-baseline gap-2.5">
            <dt className="order-2 text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
              Drafts
            </dt>
            <dd className="text-2xl font-semibold tracking-tight">
              <Odometer value={draftCount} durationMs={560} />
            </dd>
          </div>
        </dl>
      ) : null}

      {quizzes.length ? (
        <div className="grid gap-3">
          {quizzes.map((quiz) => {
            const finished =
              quiz.status === "published" &&
              isQuizFinished(
                quiz.start_at,
                Number(quiz.join_window_minutes ?? 10),
                Number(quiz.duration_minutes ?? 0),
                now
              );
            const live =
              quiz.status === "published" &&
              isQuizInProgress(
                quiz.start_at,
                Number(quiz.join_window_minutes ?? 10),
                Number(quiz.duration_minutes ?? 0),
                now
              );
            const status = live
              ? { label: "In progress", tone: statusStyles.live }
              : finished
                ? { label: "Finished", tone: statusStyles.finished }
                : quiz.status === "published"
                  ? { label: "Published", tone: statusStyles.published }
                  : quiz.status === "cancelled"
                    ? { label: "Cancelled", tone: statusStyles.cancelled }
                    : { label: "Draft", tone: statusStyles.draft };

            return (
              <Card
                key={quiz.id}
                className="premium-card transition-colors duration-200 hover:border-primary/35"
              >
                <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
                  <div className="flex min-w-0 items-start gap-4">
                    <span className="hidden size-11 shrink-0 place-items-center rounded-xl bg-secondary text-primary sm:grid">
                      <ChartNoAxesColumnIncreasing className="size-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
                        {classNames[quiz.class_id] ?? "Class"}
                      </p>
                      <h2 className="mt-1 truncate text-lg font-semibold tracking-tight sm:text-xl">
                        {quiz.title}
                      </h2>
                      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                        <LocalDateTime value={quiz.start_at} />
                        <span aria-hidden="true">·</span>
                        <span>{quiz.duration_minutes} min</span>
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                    <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${status.tone}`}>
                      {status.label}
                    </span>
                    <Link
                      href={`/instructor/quizzes/${quiz.id}/results`}
                      className={buttonVariants({
                        variant: "outline",
                        className: "h-10 gap-2",
                      })}
                    >
                      View results
                      <ArrowUpRight className="size-4" aria-hidden="true" />
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center px-6 py-12 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
              <ChartNoAxesColumnIncreasing className="size-5" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-semibold">No quiz results yet</h2>
            <p className="mt-1 max-w-md text-sm leading-6 text-muted-foreground">
              Once you create quizzes, their reports and student results will
              appear here.
            </p>
            <Link href="/instructor/quizzes" className={buttonVariants({ className: "mt-5 h-10" })}>
              Open quizzes
            </Link>
          </CardContent>
        </Card>
      )}

      {data.pageCount > 1 ? (
        <PaginationControls
          basePath="/instructor/results"
          currentPage={data.currentPage}
          totalPages={data.pageCount}
        />
      ) : null}
    </div>
  );
}
