import Link from "next/link";
import Image from "next/image";
import { useParams } from "react-router-dom";
import { ArrowLeft, Check, ClipboardList, MessageSquareWarning, X } from "@/components/ui/icons";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import GradeReveal from "@/components/quiz/grade-reveal";
import ComplaintForm from "@/components/complaints/complaint-form";
import { createTranslator, getLocaleSync } from "@/lib/i18n";
import NotFound from "@/components/layout/not-found";
import { PageLoading } from "@/components/layout/loading";
import { usePageData } from "@/lib/use-page-data";

const numberFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

type ReviewOption = { id: string; text: string; image_url: string; position: number };
type ReviewQuestion = {
  id: string;
  text: string;
  points: number;
  position: number;
  image_url: string;
  cancelled_at: string | null;
  options: ReviewOption[];
  correct_option_id: string | null;
  chosen_option_id: string | null;
};

type ResultData = {
  attempt: {
    id: string;
    quiz_id: string;
    started_at: string;
    ends_at: string;
    submitted_at: string | null;
    score: number | null;
    submitted: boolean;
  };
  quiz: {
    id: string;
    title: string;
    grade_release: string;
    grades_released_at: string | null;
    show_answers_to_students: boolean;
  };
  totalPoints: number;
  gradeVisible: boolean;
  showAnswers: boolean;
  score: number | null;
  percentage: number | null;
  phiEarned: number | null;
  existingComplaint: { id: string; status: string } | null;
  canShowReview: boolean;
  questions: ReviewQuestion[];
};

export default function StudentResultDetailPage() {
  const { attemptId } = useParams();
  const { data, loading, error, reload } = usePageData<ResultData>(
    attemptId ? `/api/student/results/${attemptId}` : null
  );
  const locale = getLocaleSync();
  const t = createTranslator(locale);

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

  const { attempt, quiz, totalPoints, gradeVisible, showAnswers, score, percentage, phiEarned } =
    data;
  const existingComplaint = data.existingComplaint;
  const canShowReview = data.canShowReview;
  const reviewQuestions = data.questions ?? [];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <Link
          href="/student/results"
          className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
          {t("nav.results")}
        </Link>
      </header>

      {attempt.submitted_at ? (
        <GradeReveal
          quizTitle={quiz.title ?? "Quiz"}
          score={score}
          totalPoints={totalPoints}
          percentage={percentage}
          scoreVisible={gradeVisible}
          pendingLabel={t("grade.pending")}
          congratsLabel={t("grade.congrats")}
          goodLabel={t("grade.good")}
          lowLabel={t("grade.low")}
          phiEarned={phiEarned}
          phiLabel={t("grade.phiEarned")}
        />
      ) : (
        <Card>
          <CardContent className="flex items-start gap-4 p-6">
            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-muted">
              <ClipboardList className="size-6" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm text-muted-foreground">{t("grade.title")}</p>
              <h1 className="mt-1 text-xl font-semibold">{quiz.title}</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                This attempt is still in progress.
              </p>
              <Link href={`/quiz/${attempt.quiz_id}/take`} className={buttonVariants({ className: "mt-4 h-10" })}>
                Return to attempt
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      {attempt.submitted_at && !gradeVisible ? (
        <p className="rounded-2xl border border-border bg-card p-4 text-sm leading-6 text-muted-foreground">
          {t("results.reviewPending")}
        </p>
      ) : null}

      {attempt.submitted_at && gradeVisible && !showAnswers ? (
        <p className="rounded-2xl border border-border bg-muted/40 p-4 text-sm leading-6 text-muted-foreground">
          Your instructor has not enabled answer review for this quiz. You can still see your score
          above.
        </p>
      ) : null}

      {canShowReview ? (
        <section className="space-y-4">
          <h2 className="text-xl font-semibold">{t("results.reviewTitle")}</h2>
          {reviewQuestions.map((question, index) => {
            const isCancelled = Boolean(question.cancelled_at);
            const options = question.options ?? [];
            const chosenId = question.chosen_option_id ?? undefined;
            const correctId = question.correct_option_id ?? undefined;
            const isCorrect = Boolean(chosenId && chosenId === correctId);
            const questionImage = question.image_url || null;
            const questionNumber = Math.floor(Number(question.position)) + 1 || index + 1;

            return (
              <Card key={question.id} className={isCancelled ? "opacity-60" : undefined}>
                <CardContent className="space-y-4 p-5 sm:p-6">
                  <div className="flex items-start gap-3">
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-sm font-semibold tabular-nums">
                      {questionNumber}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold leading-6" dir="auto">
                        {question.text || `Image question #${questionNumber}`}
                      </h3>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {Number(question.points) === 1
                          ? "1 point"
                          : `${numberFormat.format(Number(question.points))} points`}
                        {isCancelled ? ` · ${t("results.cancelled")}` : ""}
                      </p>
                    </div>
                    {isCancelled ? null : isCorrect ? (
                      <Check className="size-5 shrink-0 text-emerald-600" aria-label={t("results.correct")} />
                    ) : (
                      <X className="size-5 shrink-0 text-destructive" aria-label={t("results.incorrect")} />
                    )}
                  </div>

                  {questionImage ? (
                    <Image
                      src={questionImage}
                      alt=""
                      width={960}
                      height={540}
                      unoptimized
                      className="max-h-80 w-full rounded-xl border border-border object-contain"
                    />
                  ) : null}

                  <ul className="grid gap-2 border-t border-border pt-4 sm:grid-cols-2">
                    {options.map((option, optionIndex) => {
                      const isCorrectOption = !isCancelled && option.id === correctId;
                      const isWrongChoice =
                        !isCancelled && option.id === chosenId && option.id !== correctId;
                      const optionImage = option.image_url || null;
                      return (
                        <li
                          key={option.id}
                          className={`flex items-start gap-3 rounded-xl border-2 p-3 text-sm ${
                            isCorrectOption
                              ? "border-emerald-500 bg-emerald-500/10"
                              : isWrongChoice
                                ? "border-red-500 bg-red-500/10"
                                : "border-border bg-card"
                          }`}
                        >
                          <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md bg-background text-xs font-semibold">
                            {String.fromCharCode(65 + optionIndex)}
                          </span>
                          <span className="min-w-0 flex-1 space-y-2">
                            <span className="block break-words font-medium" dir="auto">
                              {option.text || `Image option ${String.fromCharCode(65 + optionIndex)}`}
                            </span>
                            {optionImage ? (
                              <Image
                                src={optionImage}
                                alt=""
                                width={480}
                                height={270}
                                unoptimized
                                className="max-h-40 w-auto rounded-lg border border-border object-contain"
                              />
                            ) : null}
                            <span className="flex flex-wrap gap-1.5">
                              {isCorrectOption ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-semibold text-white">
                                  <Check className="size-3" aria-hidden="true" />
                                  Correct answer
                                </span>
                              ) : null}
                              {option.id === chosenId ? (
                                <span
                                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                                    isCorrectOption
                                      ? "bg-emerald-600/15 text-emerald-800 dark:text-emerald-200"
                                      : "bg-red-600 text-white"
                                  }`}
                                >
                                  {isCorrectOption ? "Your answer" : "Your answer (wrong)"}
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
      ) : null}

      {attempt.submitted_at ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2.5 text-lg">
              <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary">
                <MessageSquareWarning className="size-4" aria-hidden="true" />
              </span>
              {t("complaints.complainAboutGrade")}
            </CardTitle>
            <CardDescription>{t("complaints.complainDescription")}</CardDescription>
          </CardHeader>
          <CardContent>
            {existingComplaint ? (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-muted/35 p-4">
                <div>
                  <p className="text-sm font-semibold">{t("complaints.alreadySubmitted")}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {existingComplaint.status === "closed"
                      ? t("complaints.closed")
                      : t("complaints.open")}
                  </p>
                </div>
                <Link
                  href={`/student/complaints/${existingComplaint.id}`}
                  className={buttonVariants({ variant: "outline", className: "h-10" })}
                >
                  {t("complaints.openComplaint")}
                </Link>
              </div>
            ) : (
              <ComplaintForm
                quizzes={[]}
                fixedQuizId={String(attempt.quiz_id)}
                fixedAttemptId={String(attempt.id)}
                locale={locale}
              />
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
