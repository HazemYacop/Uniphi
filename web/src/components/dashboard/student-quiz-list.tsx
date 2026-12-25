import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CalendarDays,
  UserCheck,
} from "@/components/ui/icons";
import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import LocalDateTime from "@/components/ui/local-date-time";
import type { StudentQuiz } from "@/lib/student-quizzes";

type StudentQuizListProps = {
  quizzes: StudentQuiz[];
  classNameById: Map<string, string>;
  emptyView: "upcoming" | "past";
};

const statusLabel: Record<StudentQuiz["status"], string> = {
  upcoming: "Upcoming",
  in_progress: "Active attempt",
  cancelled: "Cancelled",
  finished: "Finished",
};

const statusTone: Record<StudentQuiz["status"], string> = {
  upcoming: "border-primary/25 bg-primary/[0.06] text-primary",
  in_progress: "border-primary/45 bg-primary/10 text-primary",
  cancelled: "border-muted-foreground/25 bg-muted text-muted-foreground",
  finished: "border-border bg-muted text-muted-foreground",
};

export default function StudentQuizList({ quizzes, classNameById, emptyView }: StudentQuizListProps) {
  return quizzes.length ? (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {quizzes.map((quiz) => {
        const isActive = quiz.status === "in_progress";
        const content = (
          <Card
            className={`group relative flex h-full min-h-60 flex-col transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/45 hover:shadow-md motion-reduce:transition-none ${
              isActive
                ? "border-primary/45 bg-primary/[0.045]"
                : ""
            }`}
          >
            <CardContent className="flex flex-1 flex-col gap-4 p-5">
              <div className="flex items-start justify-between gap-3">
                <span
                  className={`grid size-12 shrink-0 place-items-center rounded-2xl transition-colors ${
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground"
                  }`}
                >
                  {isActive ? (
                    <AlertTriangle className="size-6" aria-hidden="true" />
                  ) : (
                    <CalendarDays className="size-5" aria-hidden="true" />
                  )}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${statusTone[quiz.status]}`}
                >
                  {isActive ? (
                    <AlertTriangle className="size-3.5" aria-hidden="true" />
                  ) : null}
                  {statusLabel[quiz.status]}
                </span>
              </div>
              <div className="min-w-0">
                <h2 className="break-words text-lg font-semibold leading-snug">
                  {quiz.title}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {classNameById.get(quiz.class_id) ?? "Class"}
                </p>
                {quiz.audience === "selected" ? (
                  <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                    <UserCheck className="size-3.5" aria-hidden="true" />
                    Selected students only
                  </span>
                ) : null}
              </div>
              <dl className="mt-auto space-y-2 border-t border-border/70 pt-3 text-sm">
                <div className="flex items-center gap-2">
                  <dt className="text-muted-foreground">Starts</dt>
                  <dd className="font-medium">
                    <LocalDateTime value={quiz.start_at} />
                  </dd>
                </div>
                <div className="flex items-center gap-2">
                  <dt className="text-muted-foreground">Duration</dt>
                  <dd className="font-medium tabular-nums">
                    {quiz.duration_minutes} min
                  </dd>
                </div>
              </dl>
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-sm font-semibold text-primary">
                  {isActive
                    ? "Rejoin your active attempt"
                    : quiz.status === "cancelled"
                      ? "Cancelled"
                      : quiz.status === "finished"
                        ? "View quiz"
                        : "Open quiz lobby"}
                </span>
                {quiz.status !== "cancelled" ? (
                  <ArrowUpRight
                    className="size-4 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 rtl:rotate-[-90deg]"
                    aria-hidden="true"
                  />
                ) : null}
              </div>
            </CardContent>
          </Card>
        );
        const linkClass =
          "group block h-full rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
        return quiz.status === "cancelled" ? (
          <div key={quiz.id} className="h-full">
            {content}
          </div>
        ) : (
          <Link
            key={quiz.id}
            href={
              isActive ? `/quiz/${quiz.id}/take` : `/quiz/${quiz.id}/lobby`
            }
            className={linkClass}
          >
            {content}
          </Link>
        );
      })}
    </div>
  ) : (
    <EmptyQuizState
      icon={emptyView === "past" ? <CalendarDays className="size-5" aria-hidden="true" /> : <CalendarClock className="size-5" aria-hidden="true" />}
      title={emptyView === "past" ? "No past quizzes" : "Nothing scheduled yet"}
      message={emptyView === "past" ? "Finished and cancelled quizzes from your classes will appear here." : "Published quizzes for your classes will appear here when they are scheduled."}
    />
  );
}

function EmptyQuizState({ icon, title, message }: { icon: ReactNode; title: string; message: string }) {
  return (
    <Card className="border-dashed">
      <CardContent className="flex flex-col items-center px-6 py-10 text-center">
        <span className="grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground">{icon}</span>
        <h2 className="mt-4 font-semibold">{title}</h2>
        <p className="mt-1 max-w-lg text-sm leading-6 text-muted-foreground">{message}</p>
        <Link href="/student/classes" className="mt-4 min-h-10 rounded-lg px-3 py-2 text-sm font-medium underline underline-offset-4 hover:text-primary">
          View my classes
        </Link>
      </CardContent>
    </Card>
  );
}
