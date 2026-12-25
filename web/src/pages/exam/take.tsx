import { Navigate, useParams } from "react-router-dom";
import QuizAttempt from "@/components/quiz/quiz-attempt";
import NotFound from "@/components/layout/not-found";
import { PageLoading } from "@/components/layout/loading";
import { useSession } from "@/lib/session";
import { usePageData } from "@/lib/use-page-data";

type TakeData =
  | { redirect: string }
  | {
      attemptId: string;
      quizId: string;
      title: string;
      endsAt: string;
      serverTime: string;
      onePerPage: boolean;
      questions: Array<{
        id: string;
        text: string;
        points: number;
        imageUrl: string;
        options: Array<{ id: string; text: string; imageUrl: string }>;
      }>;
      initialAnswers: Record<string, string>;
    };

export default function QuizTakePage() {
  const { quizId } = useParams();
  const { session, loading: sessionLoading } = useSession();
  const { data, loading, error, reload } = usePageData<TakeData>(
    quizId && session?.authenticated ? `/api/exam/quiz/${quizId}/take` : null
  );

  if (sessionLoading) return <PageLoading />;
  if (!session?.authenticated) {
    return <Navigate to={`/login?next=${encodeURIComponent(`/quiz/${quizId}/take`)}`} replace />;
  }
  if (session.profile?.role === "instructor") return <Navigate to="/instructor" replace />;
  if (session.profileComplete === false) return <Navigate to="/student/profile" replace />;

  if (error === "not_found") return <NotFound />;
  if (error) {
    return (
      <main className="min-h-dvh bg-background px-4 py-8 sm:px-6 sm:py-12">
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
      </main>
    );
  }
  if (loading || !data) return <PageLoading />;
  if ("redirect" in data) return <Navigate to={data.redirect} replace />;

  return (
    <main className="min-h-dvh bg-background text-foreground">
      <QuizAttempt
        attemptId={data.attemptId}
        quizId={data.quizId}
        title={data.title}
        endsAt={data.endsAt}
        serverTime={data.serverTime}
        questions={data.questions}
        initialAnswers={data.initialAnswers ?? {}}
        onePerPage={data.onePerPage}
      />
    </main>
  );
}
