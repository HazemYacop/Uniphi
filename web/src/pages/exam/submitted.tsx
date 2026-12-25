import Link from "next/link";
import { Navigate, useParams, useSearchParams } from "react-router-dom";
import { buttonVariants } from "@/components/ui/button";
import GradeReveal from "@/components/quiz/grade-reveal";
import NotFound from "@/components/layout/not-found";
import { PageLoading } from "@/components/layout/loading";
import { createTranslator, getLocaleSync } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { usePageData } from "@/lib/use-page-data";

type SubmittedData =
  | { redirect: string }
  | {
      attemptId: string;
      quizId: string;
      quizTitle: string;
      submittedAt: string;
      score: number | null;
      totalPoints: number;
      percentage: number | null;
      phiEarned: number | null;
      scoreVisible: boolean;
    };

export default function QuizSubmittedPage() {
  const { quizId } = useParams();
  const [searchParams] = useSearchParams();
  const attemptId = searchParams.get("attemptId") ?? "";
  const { session, loading: sessionLoading } = useSession();
  const { data, loading, error, reload } = usePageData<SubmittedData>(
    quizId && attemptId && session?.authenticated
      ? `/api/exam/quiz/${quizId}/submitted?attemptId=${encodeURIComponent(attemptId)}`
      : null
  );
  const locale = getLocaleSync();
  const t = createTranslator(locale);

  if (sessionLoading) return <PageLoading />;
  if (!session?.authenticated) {
    return <Navigate to="/login" replace />;
  }
  if (!attemptId) return <NotFound />;

  if (error === "not_found") return <NotFound />;
  if (error) {
    return (
      <main className="grid min-h-dvh place-items-center bg-background px-4 py-10">
        <div className="w-full max-w-xl rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center">
          <p className="font-semibold text-destructive">{error}</p>
          <button
            type="button"
            className="mt-4 h-10 cursor-pointer rounded-xl border border-border bg-background px-4 text-sm font-medium hover:bg-muted"
            onClick={reload}
          >
            Try again
          </button>
        </div>
      </main>
    );
  }
  if (loading || !data) return <PageLoading />;
  if ("redirect" in data) return <Navigate to={data.redirect} replace />;

  return (
    <main className="grid min-h-dvh place-items-center bg-background px-4 py-10 text-foreground">
      <div className="w-full max-w-xl space-y-4">
        <p className="text-center text-sm font-medium text-primary">Attempt submitted</p>
        <GradeReveal
          compact
          quizTitle={data.quizTitle}
          score={data.score}
          totalPoints={data.totalPoints}
          percentage={data.percentage}
          scoreVisible={data.scoreVisible}
          pendingLabel={t("grade.pending")}
          congratsLabel={t("grade.congrats")}
          goodLabel={t("grade.good")}
          lowLabel={t("grade.low")}
          phiEarned={data.phiEarned}
          phiLabel={t("grade.phiEarned")}
        />
        <p className="text-center text-sm leading-6 text-muted-foreground">
          Your answers have been saved and graded.
        </p>
        <Link href={`/student/results/${data.attemptId}`} className={buttonVariants({ className: "h-11 w-full" })}>
          View result
        </Link>
      </div>
    </main>
  );
}
