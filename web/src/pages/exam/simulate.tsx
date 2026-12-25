import { Navigate, useParams } from "react-router-dom";
import QuizSimulation, { type SimulationQuestion } from "@/components/quiz/quiz-simulation";
import NotFound from "@/components/layout/not-found";
import { PageLoading } from "@/components/layout/loading";
import { useSession } from "@/lib/session";
import { usePageData } from "@/lib/use-page-data";

type SimulateData = {
  title: string;
  className: string;
  durationMinutes: number;
  joinWindowMinutes: number;
  startAt: string;
  serverTime: string;
  onePerPage: boolean;
  questions: SimulationQuestion[];
};

export default function QuizSimulatePage() {
  const { quizId } = useParams();
  const { session, loading: sessionLoading } = useSession();
  const { data, loading, error, reload } = usePageData<SimulateData>(
    quizId && session?.authenticated ? `/api/exam/quiz/${quizId}/simulate` : null
  );

  if (sessionLoading) return <PageLoading />;
  if (!session?.authenticated) {
    return <Navigate to={`/login?next=${encodeURIComponent(`/simulate/${quizId}`)}`} replace />;
  }
  if (session.profile?.role !== "instructor") return <Navigate to="/student" replace />;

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

  return (
    <QuizSimulation
      title={data.title}
      className={data.className}
      durationMinutes={Number(data.durationMinutes ?? 30)}
      joinWindowMinutes={Number(data.joinWindowMinutes ?? 10)}
      onePerPage={Boolean(data.onePerPage)}
      startAt={data.startAt}
      serverTime={data.serverTime}
      questions={data.questions ?? []}
    />
  );
}
