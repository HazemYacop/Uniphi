import Link from "next/link";
import Image from "next/image";
import { useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock3,
  Info,
  ShieldAlert,
  X,
} from "@/components/ui/icons";
import { Card, CardContent } from "@/components/ui/card";
import ExtraTimeForm from "@/components/quiz/extra-time-form";
import LocalDateTime from "@/components/ui/local-date-time";
import NotFound from "@/components/layout/not-found";
import { PageLoading } from "@/components/layout/loading";
import { usePageData } from "@/lib/use-page-data";
import { describeAttemptEvent } from "@/lib/anticheat/describe-event";
import { seedForQuestion, shuffleWithSeed } from "@/lib/quiz-shuffle";

type ReviewQuestion = {
  id: string;
  text: string;
  points: number;
  position: number;
  imageUrl: string | null;
  cancelled_at: string | null;
  options: Array<{
    id: string;
    text: string;
    position: number;
    imageUrl: string | null;
  }>;
  chosenOptionId: string | null;
  correctOptionId: string | null;
};

type ReviewData = {
  quiz: { id: string; title: string; shuffle_options: boolean };
  attempt: {
    id: string;
    student_id: string;
    started_at: string;
    ends_at: string;
    extra_minutes: number;
    submitted_at: string | null;
    score: number | null;
    shuffle_seed: string;
  };
  student: { full_name: string | null; student_id: string | null };
  questions: ReviewQuestion[];
  totalPoints: number;
  events: Array<{
    id: string;
    type: string;
    details: Record<string, unknown>;
    created_at: string;
  }>;
};

const numberFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

export default function InstructorReviewPage() {
  const { quizId, attemptId } = useParams();
  const { data, loading, error, reload } = usePageData<ReviewData>(
    quizId && attemptId ? `/api/instructor/quizzes/${quizId}/review/${attemptId}` : null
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

  const { quiz, attempt, student, questions, totalPoints, events } = data;
  const eventTimeline = [...events].reverse();

  return (
    <div className="mx-auto max-w-5xl space-y-7">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link
            href={`/instructor/quizzes/${quiz.id}/results`}
            className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
            Quiz results
          </Link>
          <p className="mt-4 text-sm font-medium text-primary">{quiz.title}</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
            Attempt review
          </h1>
          <p className="mt-2 text-muted-foreground">
            {student?.full_name?.trim() || "Student"}
            {student?.student_id ? ` · Student ID ${student.student_id}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-border bg-muted px-3 py-1.5 text-sm font-semibold">
            {attempt.submitted_at ? "Submitted" : "In progress"}
          </span>
          {attempt.submitted_at ? (
            <span className="text-sm font-semibold tabular-nums">
              {attempt.score === null
                ? "Score unavailable"
                : `${numberFormat.format(Number(attempt.score))} / ${numberFormat.format(totalPoints)}`}
            </span>
          ) : (
            <ExtraTimeForm
              quizId={quiz.id}
              attemptId={attempt.id}
              extraMinutes={Number(attempt.extra_minutes)}
            />
          )}
        </div>
      </header>

      <Card>
        <CardContent className="grid gap-4 p-5 sm:grid-cols-3 sm:p-6">
          <div>
            <p className="text-sm text-muted-foreground">Started</p>
            <p className="mt-1 font-medium">
              <LocalDateTime value={attempt.started_at} />
            </p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">Deadline</p>
            <p className="mt-1 font-medium">
              <LocalDateTime value={attempt.ends_at} />
            </p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">Submitted</p>
            <p className="mt-1 font-medium">
              {attempt.submitted_at ? (
                <LocalDateTime value={attempt.submitted_at} />
              ) : (
                "Not submitted"
              )}
            </p>
          </div>
        </CardContent>
      </Card>

      <section className="space-y-3">
        <div>
          <p className="text-sm font-medium text-primary">Answer review</p>
          <h2 className="mt-1 text-xl font-semibold sm:text-2xl">
            {questions.length} {questions.length === 1 ? "question" : "questions"}
          </h2>
        </div>
        {questions.map((question, index) => {
          const questionOptions = quiz.shuffle_options
            ? shuffleWithSeed(question.options, seedForQuestion(Number(attempt.shuffle_seed ?? 0), question.id))
            : question.options;
          const chosenId = question.chosenOptionId;
          const correctId = question.correctOptionId;
          const isCancelled = Boolean(question.cancelled_at);
          const isCorrect = Boolean(!isCancelled && chosenId && chosenId === correctId);

          return (
            <Card key={question.id} className={isCancelled ? "opacity-60" : undefined}>
              <CardContent className="space-y-4 p-5 sm:p-6">
                <div className="flex items-start gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-sm font-semibold tabular-nums">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold leading-6" dir="auto">
                      {question.text || `Image question #${index + 1}`}
                    </h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {question.points} {Number(question.points) === 1 ? "point" : "points"}
                      {isCancelled ? " · Cancelled — does not count" : ""}
                    </p>
                  </div>
                  {isCancelled ? null : isCorrect ? (
                    <Check className="size-5 shrink-0 text-emerald-600" aria-label="Correct" />
                  ) : (
                    <X className="size-5 shrink-0 text-destructive" aria-label="Incorrect" />
                  )}
                </div>

                {question.imageUrl ? (
                  <Image
                    src={question.imageUrl}
                    alt={`Image for question ${index + 1}`}
                    width={960}
                    height={540}
                    unoptimized
                    className="max-h-80 w-full rounded-xl border border-border object-contain"
                  />
                ) : null}

                <ul className="grid gap-2 sm:grid-cols-2">
                  {questionOptions.map((option, optionIndex) => {
                    const isChosen = option.id === chosenId;
                    const isCorrectOption = option.id === correctId;
                    return (
                      <li
                        key={option.id}
                        className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${
                          isCorrectOption && !isCancelled
                            ? "border-emerald-600/40 bg-emerald-50 font-medium dark:bg-emerald-950/30"
                            : isChosen
                              ? "border-destructive/40 bg-destructive/10 dark:bg-destructive/15"
                              : "border-border"
                        }`}
                      >
                        {isCorrectOption && !isCancelled ? (
                          <Check
                            className="mt-0.5 size-4 shrink-0 text-emerald-600"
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
                            <Image
                              src={option.imageUrl}
                              alt={`Option ${String.fromCharCode(65 + optionIndex)} image`}
                              width={480}
                              height={270}
                              unoptimized
                              className="max-h-32 w-auto rounded-lg border border-border object-contain"
                            />
                          ) : null}
                          <span className="flex flex-wrap gap-1.5">
                            {isChosen ? (
                              <span className="rounded-full border border-border bg-background px-2 py-0.5 text-xs font-semibold">
                                Student selected
                              </span>
                            ) : null}
                            {isCorrectOption && !isCancelled ? (
                              <span className="rounded-full border border-emerald-600/30 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                                Correct answer
                              </span>
                            ) : null}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          );
        })}
      </section>

      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-primary">Activity log</p>
            <h2 className="mt-1 text-xl font-semibold">Attempt timeline</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              Events are review signals only and never trigger automatic
              penalties. Showing up to the 500 most recent events.
            </p>
          </div>
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <Clock3 className="size-4" aria-hidden="true" />
            {eventTimeline.length} events
          </span>
        </div>
        {eventTimeline.length ? (
          <Card>
            <div className="divide-y divide-border">
              {eventTimeline.map((event) => {
                const described = describeAttemptEvent(event.type, event.details);
                const tone =
                  described.severity === "alert"
                    ? "border-destructive/30 bg-destructive/10 text-destructive"
                    : described.severity === "notice"
                      ? "border-primary/30 bg-primary/10 text-primary"
                      : "border-border bg-muted text-muted-foreground";
                const Icon =
                  described.severity === "alert"
                    ? ShieldAlert
                    : described.severity === "notice"
                      ? AlertTriangle
                      : Info;
                return (
                  <div
                    key={event.id}
                    className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5 sm:px-6"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border ${tone}`}>
                        <Icon className="size-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="font-medium">{described.title}</p>
                        <p className="mt-0.5 text-sm leading-6 text-muted-foreground">
                          {described.description}
                        </p>
                      </div>
                    </div>
                    <LocalDateTime
                      value={event.created_at}
                      className="shrink-0 text-xs text-muted-foreground"
                    />
                  </div>
                );
              })}
            </div>
          </Card>
        ) : (
          <Card className="border-dashed">
            <CardContent className="py-6 text-sm text-muted-foreground">
              No activity events were recorded for this attempt.
            </CardContent>
          </Card>
        )}
      </section>
    </div>
  );
}
