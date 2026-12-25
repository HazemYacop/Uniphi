import Link from "next/link";
import Image from "next/image";
import { useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  BookOpen,
  ChartNoAxesColumnIncreasing,
  Check,
  LockKeyhole,
  PlayCircle,
} from "@/components/ui/icons";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import AddQuestionDialog from "@/components/quiz/add-question-dialog";
import DeleteQuestionForm from "@/components/quiz/delete-question-form";
import DeleteQuizForm from "@/components/quiz/delete-quiz-form";
import EditQuestionForm from "@/components/quiz/edit-question-form";
import PublishQuizForm from "@/components/quiz/publish-quiz-form";
import QuizSettingsDialog from "@/components/quiz/quiz-settings-dialog";
import UpdateNotice from "@/components/dashboard/update-notice";
import QuestionSearch from "@/components/quiz/question-search";
import QuestionsDragList from "@/components/quiz/questions-drag-list";
import QuestionActions from "@/components/quiz/question-actions";
import ImportQuestionsDialog, { type ImportSource } from "@/components/quiz/import-questions-dialog";
import LocalDateTime from "@/components/ui/local-date-time";
import NotFound from "@/components/layout/not-found";
import { PageLoading } from "@/components/layout/loading";
import { usePageData } from "@/lib/use-page-data";
import { useSession } from "@/lib/session";
import { isQuizFinished, isQuizInProgress } from "@/lib/quiz-time";
import type { QuizSettingsInitialValues } from "@/components/quiz/quiz-settings-fields";
import type { ClassStudent } from "@/lib/quiz-audience";

type QuestionView = {
  id: string;
  text: string;
  points: number;
  position: number;
  imagePath: string | null;
  imageUrl: string | null;
  cancelled_at: string | null;
  options: Array<{
    id: string;
    text: string;
    position: number;
    imagePath: string | null;
    imageUrl: string | null;
  }>;
  correctOptionId: string | null;
};

type QuizDetailData = {
  quiz: {
    id: string;
    class_id: string;
    title: string;
    start_at: string;
    join_window_minutes: number;
    duration_minutes: number;
    shuffle_questions: boolean;
    shuffle_options: boolean;
    one_per_page: boolean;
    show_answers_to_students: boolean;
    status: string;
    grade_release: string;
    audience: string;
  };
  className: string;
  questions: QuestionView[];
  searchItems?: Array<{ id: string; number: number; text: string }>;
  classStudents: ClassStudent[];
  selectedStudentIds: string[];
  hasAttempts: boolean;
  canEditQuiz: boolean;
  hasActiveAttempts: boolean;
  importSources: ImportSource[];
  settingsInitial: QuizSettingsInitialValues;
};

export default function InstructorQuizDetailPage() {
  const { quizId } = useParams();
  const [searchParams] = useSearchParams();
  const created = searchParams.get("created");
  const published = searchParams.get("published");
  const duplicated = searchParams.get("duplicated");
  const { session } = useSession();
  const locale = session?.locale === "ar" ? "ar" : "en";
  const { data, loading, error, reload } = usePageData<QuizDetailData>(
    quizId ? `/api/instructor/quizzes/${quizId}` : null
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

  const {
    quiz,
    className,
    questions,
    classStudents,
    selectedStudentIds,
    hasAttempts,
    canEditQuiz,
    hasActiveAttempts,
    importSources,
    settingsInitial,
  } = data;

  const now = Date.now();
  const finished =
    quiz.status === "published" &&
    isQuizFinished(quiz.start_at, quiz.join_window_minutes, quiz.duration_minutes, now);
  const inProgress =
    quiz.status === "published" &&
    isQuizInProgress(quiz.start_at, quiz.join_window_minutes, quiz.duration_minutes, now);

  const statusLabel = finished
    ? "Finished"
    : inProgress
      ? "In progress"
      : quiz.status === "cancelled"
        ? "Cancelled"
        : quiz.status === "published"
          ? "Published"
          : "Draft";
  const statusClass = finished
    ? "border-border bg-muted text-muted-foreground"
    : inProgress
      ? "border-primary/30 bg-primary/10 text-primary"
      : quiz.status === "cancelled"
        ? "border-muted-foreground/25 bg-muted text-muted-foreground"
        : quiz.status === "published"
          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          : "border-border bg-muted text-muted-foreground";

  const searchItems =
    data.searchItems ??
    questions.map((question, index) => ({
      id: question.id,
      number: index + 1,
      text: question.text ?? "",
    }));

  return (
    <div className="mx-auto max-w-6xl space-y-7">
      {created === "1" ? (
        <UpdateNotice
          queryParam="created"
          message="Quiz draft created. Add your questions and publish when it's ready."
        />
      ) : null}
      {published === "1" ? (
        <UpdateNotice
          queryParam="published"
          message="Quiz published. Enrolled students can now see it."
        />
      ) : null}
      {duplicated === "1" ? (
        <UpdateNotice
          queryParam="duplicated"
          message="Quiz duplicated as a new draft with the same questions."
        />
      ) : null}

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link
            href="/instructor/quizzes"
            className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
            All quizzes
          </Link>
          <p className="mt-4 text-sm font-medium text-primary">
            {className || "Class"}
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
            {quiz.title}
          </h1>
          <p className="mt-2 text-muted-foreground">
            <LocalDateTime value={quiz.start_at} /> · {quiz.duration_minutes} minutes
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${statusClass}`}>
            {statusLabel}
          </span>
          {quiz.audience === "selected" ? (
            <span className="rounded-full border border-border bg-muted px-3 py-1.5 text-sm font-semibold text-muted-foreground">
              Selected students only ({selectedStudentIds.length})
            </span>
          ) : null}
          <a
            href={`/simulate/${quiz.id}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Preview quiz"
            title="Preview quiz"
            className={buttonVariants({ variant: "ghost", size: "icon", className: "size-10" })}
          >
            <PlayCircle className="size-[18px]" aria-hidden="true" />
          </a>
          <DeleteQuizForm
            quizId={quiz.id}
            hasAttempts={hasAttempts}
            isFinished={finished}
            hasActiveAttempts={hasActiveAttempts}
          />
          <QuizSettingsDialog
            quizId={quiz.id}
            initial={settingsInitial}
            students={classStudents}
            lockOtherFields={!canEditQuiz}
            locale={locale}
          />
          {!canEditQuiz ? (
            <Link
              href={`/instructor/quizzes/${quiz.id}/results`}
              aria-label="View results"
              title="View quiz results"
              className={buttonVariants({ variant: "ghost", size: "icon", className: "size-10" })}
            >
              <ChartNoAxesColumnIncreasing className="size-[18px]" aria-hidden="true" />
            </Link>
          ) : null}
          {quiz.status === "draft" ? (
            <PublishQuizForm quizId={quiz.id} className={className || "this class"} />
          ) : null}
        </div>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.18fr)_minmax(18rem,0.82fr)]">
        <section className="order-1 space-y-5 lg:order-1">
          <div className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-primary">Question set</p>
                <h2 className="mt-1 text-xl font-semibold sm:text-2xl">
                  {questions.length} {questions.length === 1 ? "question" : "questions"}
                </h2>
              </div>
              {questions.length ? (
                <div className="w-full sm:w-72">
                  <QuestionSearch
                    questions={searchItems}
                    placeholder="Search questions"
                    emptyLabel="No matching questions"
                  />
                </div>
              ) : null}
            </div>
            {!quiz.shuffle_questions && canEditQuiz && questions.length > 1 ? (
              <p className="text-xs text-muted-foreground">
                Shuffle is off. Drag questions to set the order.
              </p>
            ) : null}
          </div>

          {questions.length ? (
            <QuestionsDragList
              quizId={quiz.id}
              canDrag={canEditQuiz && !quiz.shuffle_questions && questions.length > 1}
              items={questions.map((question, index) => {
                const isCancelled = Boolean(question.cancelled_at);
                return {
                  id: question.id,
                  node: (
                    <Card
                      key={question.id}
                      id={`question-${question.id}`}
                      className={`question-enter scroll-mt-24 transition-colors hover:border-foreground/25 ${
                        isCancelled ? "opacity-60" : ""
                      }`}
                    >
                      <CardHeader>
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex min-w-0 items-start gap-3">
                            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-sm font-semibold tabular-nums">
                              {index + 1}
                            </span>
                            <div className="min-w-0">
                              <CardTitle className="text-base leading-6" dir="auto">
                                {question.text || `Image question #${index + 1}`}
                              </CardTitle>
                              <p className="mt-1 text-xs text-muted-foreground">
                                {question.points}{" "}
                                {Number(question.points) === 1 ? "point" : "points"}
                                {isCancelled ? " · Cancelled — excluded from scores" : ""}
                              </p>
                            </div>
                          </div>
                          {canEditQuiz ? (
                            <div className="flex shrink-0 items-center gap-1">
                              <EditQuestionForm
                                quizId={quiz.id}
                                questionId={question.id}
                                text={question.text}
                                points={question.points}
                                imageUrl={question.imageUrl}
                                imagePath={question.imagePath}
                                options={question.options}
                                correctOptionId={question.correctOptionId ?? undefined}
                              />
                              <DeleteQuestionForm
                                quizId={quiz.id}
                                questionId={question.id}
                              />
                            </div>
                          ) : (
                            <div className="flex shrink-0 items-center gap-2">
                              <QuestionActions
                                quizId={quiz.id}
                                questionId={question.id}
                                cancelled={isCancelled}
                                correctOptionId={question.correctOptionId ?? ""}
                                options={question.options.map((opt, optIdx) => ({
                                  id: opt.id,
                                  label: String.fromCharCode(65 + optIdx),
                                  text: opt.text,
                                }))}
                              />
                              <LockKeyhole
                                className="size-4 shrink-0 text-muted-foreground"
                                aria-label="Question text and options are locked after an attempt"
                              />
                            </div>
                          )}
                        </div>
                      </CardHeader>
                      <CardContent>
                        {question.imageUrl ? (
                          <Image
                            src={question.imageUrl}
                            alt={`Image for question ${index + 1}`}
                            width={960}
                            height={540}
                            unoptimized
                            className="mb-4 max-h-80 w-full rounded-xl border border-border object-contain"
                          />
                        ) : null}
                        <ul className="grid gap-2 sm:grid-cols-2">
                          {question.options.map((option, optionIndex) => {
                            const isCorrect = option.id === question.correctOptionId;
                            return (
                              <li
                                key={option.id}
                                className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${
                                  isCorrect
                                    ? "border-foreground/40 bg-muted font-medium"
                                    : "border-border"
                                }`}
                              >
                                {isCorrect ? (
                                  <Check
                                    className="mt-0.5 size-4 shrink-0"
                                    aria-label="Correct answer"
                                  />
                                ) : (
                                  <span className="mt-0.5 w-4 shrink-0 text-center text-xs text-muted-foreground">
                                    {String.fromCharCode(65 + optionIndex)}
                                  </span>
                                )}
                                <span className="min-w-0 flex-1 space-y-2">
                                  <span className="block break-words" dir="auto">
                                    {option.text || "Image option"}
                                  </span>
                                  {option.imageUrl ? (
                                    <img
                                      src={option.imageUrl}
                                      alt={`Option ${String.fromCharCode(65 + optionIndex)} image`}
                                      className="max-h-32 w-auto rounded-lg border border-border object-contain"
                                    />
                                  ) : null}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      </CardContent>
                    </Card>
                  ),
                };
              })}
            />
          ) : (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center px-6 py-10 text-center">
                <span className="grid size-12 place-items-center rounded-2xl bg-muted">
                  <BookOpen className="size-5" aria-hidden="true" />
                </span>
                <h3 className="mt-4 font-semibold">Add the first question</h3>
                <p className="mt-1 max-w-md text-sm leading-6 text-muted-foreground">
                  Draft questions stay private to instructors until the quiz is
                  published.
                </p>
              </CardContent>
            </Card>
          )}
        </section>

        <aside className="order-2 space-y-3 lg:order-2 lg:pt-[4.25rem]">
          {hasAttempts ? (
            <p className="rounded-xl border border-border bg-muted/70 p-4 text-sm leading-6">
              Question text and options are locked after a student starts an
              attempt. You can still change which option is correct on each
              question. Submitted scores are recalculated when you do.
            </p>
          ) : null}
          {canEditQuiz ? <AddQuestionDialog quizId={quiz.id} /> : null}
          {canEditQuiz ? (
            <ImportQuestionsDialog quizId={quiz.id} sources={importSources} />
          ) : null}
        </aside>
      </div>
    </div>
  );
}
