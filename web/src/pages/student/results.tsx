import Link from "next/link";
import { useSearchParams } from "react-router-dom";
import { ArrowUpRight, CheckCircle2, ClipboardList } from "@/components/ui/icons";
import { Card, CardContent } from "@/components/ui/card";
import PaginationControls from "@/components/dashboard/pagination-controls";
import LocalDateTime from "@/components/ui/local-date-time";
import { studentResultsPageSize } from "@/lib/student-quizzes";
import { createTranslator, getLocaleSync } from "@/lib/i18n";
import Odometer from "@/components/ui/odometer";
import { PageLoading } from "@/components/layout/loading";
import { usePageData } from "@/lib/use-page-data";

const numberFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

type HistoryItem = {
  id: string;
  quiz_id: string;
  started_at: string;
  submitted_at: string | null;
  score: number | null;
  scoreVisible: boolean;
  totalPoints: number;
  quiz: {
    id: string;
    class_id: string;
    title: string;
    start_at: string;
    duration_minutes: number;
  } | null;
};

type ResultsData = {
  history: HistoryItem[];
  totalCount: number;
  currentPage: number;
  pageCount: number;
  pageSize: number;
  classNameById: Record<string, string>;
};

export default function StudentResultsPage() {
  const [searchParams] = useSearchParams();
  const parsed = Number.parseInt(searchParams.get("page") ?? "1", 10);
  const page = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  const { data, loading, error, reload } = usePageData<ResultsData>(
    `/api/student/results?page=${page}`
  );
  const locale = getLocaleSync();
  const t = createTranslator(locale);

  if (loading) return <PageLoading />;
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
  if (!data) return <PageLoading />;

  const { history, totalCount, currentPage, pageCount, classNameById } = data;

  return (
    <div className="mx-auto max-w-6xl space-y-7">
      <header>
        <h1 className="display-title text-[2.2rem] sm:text-[2.75rem]">{t("results.title")}</h1>
        <p className="mt-3 max-w-xl text-[0.98rem] leading-7 text-muted-foreground">
          {t("results.subtitle")}
        </p>
      </header>

      {history.length ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {history.map((attempt) => (
              <Link
                key={attempt.id}
                href={`/student/results/${attempt.id}`}
                className="group block h-full rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <Card className="flex h-full min-h-60 flex-col transition-all duration-200 group-hover:-translate-y-0.5 group-hover:border-primary/45 group-hover:shadow-md motion-reduce:transition-none">
                  <CardContent className="flex flex-1 flex-col gap-4 p-5">
                    <div className="flex items-start justify-between gap-3">
                      <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                        {attempt.submitted_at ? (
                          <CheckCircle2 className="size-5" aria-hidden="true" />
                        ) : (
                          <ClipboardList className="size-5" aria-hidden="true" />
                        )}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                          attempt.submitted_at
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : "border-primary/30 bg-primary/10 text-primary"
                        }`}
                      >
                        {attempt.submitted_at ? "Submitted" : "In progress"}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <h2 className="break-words text-lg font-semibold leading-snug">
                        {attempt.quiz?.title ?? "Quiz attempt"}
                      </h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {attempt.quiz
                          ? classNameById[attempt.quiz.class_id] ?? "Class"
                          : "Quiz attempt"}
                      </p>
                    </div>
                    <dl className="mt-auto space-y-2 border-t border-border/70 pt-3 text-sm">
                      {attempt.quiz ? (
                        <>
                          <div className="flex items-center justify-between gap-2">
                            <dt className="text-muted-foreground">Starts</dt>
                            <dd className="font-medium">
                              <LocalDateTime value={attempt.quiz.start_at} />
                            </dd>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <dt className="text-muted-foreground">Duration</dt>
                            <dd className="font-medium tabular-nums">
                              {attempt.quiz.duration_minutes} min
                            </dd>
                          </div>
                        </>
                      ) : null}
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-muted-foreground">
                          {attempt.submitted_at ? "Submitted" : "Started"}
                        </dt>
                        <dd className="font-medium">
                          <LocalDateTime value={attempt.submitted_at ?? attempt.started_at} />
                        </dd>
                      </div>
                    </dl>
                    <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-3">
                      <span className="text-sm font-semibold tabular-nums">
                        {attempt.submitted_at
                          ? attempt.scoreVisible
                            ? attempt.score === null
                              ? "Score pending"
                              : attempt.totalPoints > 0
                                ? Number.isInteger(attempt.score) &&
                                  Number.isInteger(attempt.totalPoints)
                                  ? (
                                      <>
                                        <Odometer
                                          value={attempt.score}
                                          locale={locale === "ar" ? "ar-EG" : "en"}
                                          durationMs={560}
                                        />
                                        <span className="mx-1 text-muted-foreground">/</span>
                                        <Odometer
                                          value={attempt.totalPoints}
                                          locale={locale === "ar" ? "ar-EG" : "en"}
                                          durationMs={560}
                                        />
                                      </>
                                    )
                                  : `${numberFormat.format(attempt.score)} / ${numberFormat.format(attempt.totalPoints)}`
                                : numberFormat.format(attempt.score)
                            : t("results.awaitingGrades")
                          : t("results.inProgress")}
                      </span>
                      <ArrowUpRight
                        className="size-4 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 rtl:rotate-[-90deg]"
                        aria-hidden="true"
                      />
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
          {pageCount > 1 ? (
            <PaginationControls
              basePath="/student/results"
              currentPage={currentPage}
              totalPages={pageCount}
            />
          ) : null}
          <p className="text-center text-sm text-muted-foreground">
            Showing {Math.min(totalCount, (currentPage - 1) * studentResultsPageSize + 1)}–
            {Math.min(totalCount, currentPage * studentResultsPageSize)} of {totalCount}
          </p>
        </>
      ) : (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center px-6 py-10 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-muted">
              <ClipboardList className="size-5" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-semibold">{t("results.noResults")}</h2>
            <p className="mt-1 max-w-md text-sm leading-6 text-muted-foreground">
              {t("results.noResultsBody")}
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
