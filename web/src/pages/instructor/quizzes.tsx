import Link from "next/link";
import { useSearchParams } from "react-router-dom";
import { ClipboardList, Plus } from "@/components/ui/icons";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import UpdateNotice from "@/components/dashboard/update-notice";
import NewQuizForm from "@/components/quiz/new-quiz-form";
import PaginationControls from "@/components/dashboard/pagination-controls";
import QuizListSearch from "@/components/quiz/quiz-list-search";
import DuplicateQuizButton from "@/components/quiz/duplicate-quiz-button";
import LocalDateTime from "@/components/ui/local-date-time";
import Odometer from "@/components/ui/odometer";
import { usePageData } from "@/lib/use-page-data";
import { useSession } from "@/lib/session";
import { createTranslator } from "@/lib/i18n";
import { getDefaultQuizStart, isQuizFinished, isQuizInProgress } from "@/lib/quiz-time";
import { PageLoading } from "@/components/layout/loading";

type InstructorQuiz = {
  id: string;
  class_id: string;
  title: string;
  start_at: string;
  join_window_minutes: number;
  duration_minutes: number;
  status: string;
  created_at: string;
  questionCount: number;
};

type QuizzesData = {
  classes: Array<{ id: string; name: string }>;
  quizzes: InstructorQuiz[];
  totalQuizCount: number;
  publishedQuizCount: number;
  draftQuizCount: number;
  pageCount: number;
  currentPage: number;
  classNameById: Record<string, string>;
  search: string;
};

export default function InstructorQuizzesPage() {
  const [searchParams] = useSearchParams();
  const deleted = searchParams.get("deleted");
  const duplicated = searchParams.get("duplicated");
  const cancelled = searchParams.get("cancelled");
  const imageCleanup = searchParams.get("imageCleanup");
  const page = searchParams.get("page") ?? "1";
  const search = searchParams.get("search") ?? "";
  const query = new URLSearchParams({ page, search }).toString();
  const { session } = useSession();
  const locale = session?.locale === "ar" ? "ar" : "en";
  const t = createTranslator(locale);
  const { data, loading, error, reload } = usePageData<QuizzesData>(
    `/api/instructor/quizzes?${query}`
  );

  if (loading) return <PageLoading />;
  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center">
        <p className="font-semibold text-destructive">{error ?? "Could not load quizzes."}</p>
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

  const classes = data.classes ?? [];
  const quizzes = data.quizzes ?? [];
  const classNames = data.classNameById ?? {};
  const totalQuizCount = data.totalQuizCount ?? 0;
  const publishedQuizCount = data.publishedQuizCount ?? 0;
  const draftQuizCount = data.draftQuizCount ?? 0;
  const now = Date.now();

  return (
    <div className="mx-auto max-w-6xl space-y-7">
      {deleted === "1" ? (
        <UpdateNotice
          queryParam="deleted"
          message="Quiz deleted."
          variant="error"
        />
      ) : null}
      {duplicated === "1" ? (
        <UpdateNotice
          queryParam="duplicated"
          message="Quiz duplicated as a draft. It stays unpublished until you publish it."
        />
      ) : null}
      {cancelled === "1" ? (
        <UpdateNotice
          queryParam="cancelled"
          message="Quiz cancelled. Students now see it under their past quizzes."
          variant="info"
        />
      ) : null}
      {imageCleanup === "1" ? (
        <UpdateNotice
          queryParam="imageCleanup"
          message="The quiz was deleted, but an unused question image could not be removed."
          variant="info"
        />
      ) : null}

      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <h1 className="display-title text-[2.2rem] sm:text-[2.75rem]">
            {t("quizzes.title")}
          </h1>
          <p className="mt-3 max-w-xl text-[0.98rem] leading-7 text-muted-foreground">
            {t("quizzes.instructorSubtitle")}
          </p>
        </div>
        {classes.length ? (
          <NewQuizForm
            classes={classes}
            locale={locale}
            initial={{
              title: "",
              startAt: getDefaultQuizStart(now),
              durationMinutes: 30,
              joinWindowMinutes: 10,
              shuffleQuestions: false,
              shuffleOptions: false,
              onePerPage: false,
            }}
          />
        ) : (
          <Link
            href="/instructor/classes"
            className={buttonVariants({ className: "h-11 gap-2" })}
          >
            <Plus className="size-4" aria-hidden="true" />
            {t("quizzes.createClass")}
          </Link>
        )}
      </header>

      {classes.length && totalQuizCount > 0 ? (
        <dl className="flex flex-wrap items-center gap-x-8 gap-y-3 border-y border-border py-4">
          <div className="flex items-baseline gap-2.5">
            <dt className="order-2 text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
              {data.search ? "Matches" : "Quizzes"}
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
              <Odometer value={publishedQuizCount} durationMs={560} />
            </dd>
          </div>
          <div className="flex items-baseline gap-2.5">
            <dt className="order-2 text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
              Drafts
            </dt>
            <dd className="text-2xl font-semibold tracking-tight">
              <Odometer value={draftQuizCount} durationMs={560} />
            </dd>
          </div>
        </dl>
      ) : null}

      <QuizListSearch action="/instructor/quizzes" value={data.search ?? ""} />

      {quizzes.length ? (
        <div className="grid gap-3">
          {quizzes.map((quiz) => {
            const finished =
              quiz.status === "published" &&
              isQuizFinished(
                quiz.start_at,
                quiz.join_window_minutes,
                quiz.duration_minutes,
                now
              );
            const inProgress =
              quiz.status === "published" &&
              isQuizInProgress(
                quiz.start_at,
                quiz.join_window_minutes,
                quiz.duration_minutes,
                now
              );
            const statusLabel = finished
              ? t("quizzes.finished")
              : inProgress
                ? t("quizzes.inProgress")
                : quiz.status === "cancelled"
                  ? t("quizzes.cancelled")
                  : quiz.status === "published"
                    ? t("quizzes.published")
                    : t("quizzes.draft");
            const statusClass = finished
              ? "border-border bg-muted text-muted-foreground"
              : inProgress
                ? "border-primary/30 bg-primary/10 text-primary"
                : quiz.status === "cancelled"
                  ? "border-muted-foreground/25 bg-muted text-muted-foreground"
                  : quiz.status === "published"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-border bg-muted text-muted-foreground";
            const count = quiz.questionCount ?? 0;

            return (
              <div key={quiz.id} className="group relative">
                <Card className="premium-card transition-all duration-200 group-hover:border-primary/40 group-hover:shadow-md motion-reduce:transition-none">
                  <CardContent className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-6 sm:py-5">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        {classNames[quiz.class_id] ?? "Class"}
                      </p>
                      <h2 className="mt-1 text-xl font-semibold leading-7 group-hover:text-primary sm:text-2xl">
                        <Link
                          href={`/instructor/quizzes/${quiz.id}`}
                          className="outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:after:ring-2 focus-visible:after:ring-ring"
                        >
                          {quiz.title}
                        </Link>
                      </h2>
                      <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-muted-foreground">
                        <span>
                          {locale === "ar"
                            ? t("quizzes.questionsCount", { count })
                            : `${count} ${count === 1 ? "question" : "questions"}`}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{t("quizzes.minutes", { count: quiz.duration_minutes })}</span>
                        <span aria-hidden="true">·</span>
                        <LocalDateTime value={quiz.start_at} />
                      </div>
                    </div>
                    <div className="relative z-10 flex shrink-0 items-center gap-2">
                      <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusClass}`}>
                        {statusLabel}
                      </span>
                      <DuplicateQuizButton quizId={quiz.id} />
                    </div>
                  </CardContent>
                </Card>
              </div>
            );
          })}
        </div>
      ) : (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center px-6 py-12 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-muted">
              <ClipboardList className="size-5" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-semibold">
              {data.search
                ? t("quizzes.noMatches")
                : classes.length
                  ? t("quizzes.noQuizzes")
                  : t("quizzes.createClass")}
            </h2>
            <p className="mt-1 max-w-md text-sm leading-6 text-muted-foreground">
              {data.search
                ? "Try another title or class name."
                : classes.length
                  ? "Use the Create quiz button above to start your first draft."
                  : "Quizzes belong to a class. Set up a class before creating your first quiz."}
            </p>
            {!classes.length ? (
              <Link href="/instructor/classes" className={buttonVariants({ className: "mt-5 h-10" })}>
                Manage classes
              </Link>
            ) : null}
          </CardContent>
        </Card>
      )}

      {data.pageCount > 1 ? (
        <PaginationControls
          basePath="/instructor/quizzes"
          currentPage={data.currentPage}
          totalPages={data.pageCount}
          query={data.search ?? ""}
        />
      ) : null}
    </div>
  );
}
