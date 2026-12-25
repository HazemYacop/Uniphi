import { Navigate, useParams } from "react-router-dom";
import QuizLobby from "@/components/quiz/quiz-lobby";
import JoinClassDialog from "@/components/dashboard/join-class-dialog";
import NotFound from "@/components/layout/not-found";
import { PageLoading } from "@/components/layout/loading";
import { useSession } from "@/lib/session";
import { usePageData } from "@/lib/use-page-data";

type LobbyData =
  | { redirect: string }
  | {
      state: "join_class";
      quiz: { id: string; title: string };
      className: string;
      joinCode: string;
    }
  | { state: "not_selected"; quiz: { id: string; title: string } }
  | {
      state: "lobby";
      quiz: {
        id: string;
        title: string;
        start_at: string;
        join_window_minutes: number;
        duration_minutes: number;
      };
      serverTime: string;
    };

export default function QuizLobbyPage() {
  const { quizId } = useParams();
  const { session, loading: sessionLoading } = useSession();
  const { data, loading, error, reload } = usePageData<LobbyData>(
    quizId && session?.authenticated ? `/api/exam/quiz/${quizId}/lobby` : null
  );

  if (sessionLoading) return <PageLoading />;
  if (!session?.authenticated) {
    return <Navigate to={`/login?next=${encodeURIComponent(`/quiz/${quizId}/lobby`)}`} replace />;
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

  if ("redirect" in data) {
    return <Navigate to={data.redirect} replace />;
  }

  if (data.state === "join_class") {
    return (
      <main className="min-h-dvh bg-background px-4 py-8 text-foreground sm:px-6 sm:py-12">
        <section className="mx-auto max-w-3xl rounded-3xl border border-primary/25 bg-card p-5 shadow-sm sm:p-8">
          <p className="text-sm font-medium text-primary">Quiz</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
            {data.quiz.title}
          </h1>
          <div className="mt-5 rounded-2xl border border-primary/30 bg-primary/[0.06] p-4 text-sm leading-6 text-foreground">
            <p className="font-semibold">Join the class before you start</p>
            <p className="mt-1">
              This quiz belongs to <strong>{data.className}</strong>. You are not enrolled in that
              class yet, and enrollment is required before you can take the quiz. Confirm below to
              join with the class code already filled in, then come back to this quiz.
            </p>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <JoinClassDialog
              initialCode={data.joinCode}
              openOnMount
              nextPath={`/quiz/${data.quiz.id}/lobby`}
            />
            <a
              href="/student/quizzes"
              className="inline-flex h-11 items-center rounded-lg border-2 border-primary/45 bg-card px-5 text-sm font-medium"
            >
              Back to quizzes
            </a>
          </div>
        </section>
      </main>
    );
  }

  if (data.state === "not_selected") {
    return (
      <main className="min-h-dvh bg-background px-4 py-8 text-foreground sm:px-6 sm:py-12">
        <section className="mx-auto max-w-3xl rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-8">
          <p className="text-sm font-medium text-primary">Quiz</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
            {data.quiz.title}
          </h1>
          <p className="mt-5 rounded-2xl border border-border bg-muted/60 p-4 text-sm leading-6">
            This quiz is only for selected students. Ask your instructor if you think you should
            have access.
          </p>
          <div className="mt-6">
            <a
              href="/student/quizzes"
              className="inline-flex h-11 items-center rounded-lg border-2 border-primary/45 bg-card px-5 text-sm font-medium"
            >
              Back to quizzes
            </a>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-dvh bg-background px-4 py-8 text-foreground sm:px-6 sm:py-12">
      <QuizLobby
        quizId={data.quiz.id}
        title={data.quiz.title}
        startAt={data.quiz.start_at}
        joinWindowMinutes={data.quiz.join_window_minutes}
        durationMinutes={data.quiz.duration_minutes}
        serverTime={data.serverTime}
      />
    </main>
  );
}
