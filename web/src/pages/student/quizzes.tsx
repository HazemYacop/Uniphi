import { useSearchParams } from "react-router-dom";
import StudentQuizzesView from "@/components/dashboard/student-quizzes-view";
import { PageLoading } from "@/components/layout/loading";
import { usePageData } from "@/lib/use-page-data";
import type { StudentQuiz } from "@/lib/student-quizzes";

type QuizzesData = {
  upcomingQuizzes: StudentQuiz[];
  pastQuizzes: StudentQuiz[];
  classNameById: Record<string, string>;
};

export default function StudentQuizzesPage() {
  const [searchParams] = useSearchParams();
  const { data, loading, error, reload } = usePageData<QuizzesData>("/api/student/quizzes");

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

  return (
    <StudentQuizzesView
      initialView={searchParams.get("view") === "past" ? "past" : "upcoming"}
      upcomingQuizzes={data.upcomingQuizzes ?? []}
      pastQuizzes={data.pastQuizzes ?? []}
      classNameById={data.classNameById ?? {}}
    />
  );
}
