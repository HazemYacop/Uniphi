"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Sparkles } from "@/components/ui/icons";
import QuizLobby from "@/components/quiz/quiz-lobby";
import QuizAttempt from "@/components/quiz/quiz-attempt";
import GradeReveal from "@/components/quiz/grade-reveal";
import { buttonVariants } from "@/components/ui/button";

export type SimulationQuestion = {
  id: string;
  text: string;
  points: number;
  imageUrl: string | null;
  options: Array<{
    id: string;
    text: string;
    imageUrl: string | null;
    isCorrect: boolean;
  }>;
};

type Stage = "lobby" | "attempt" | "submitted";

/**
 * Review mode. It repeats the real student flow: lobby, attempt, submission.
 * The only change is the start time, which is 10 seconds after the preview
 * opens. Nothing is written to the database.
 */
export default function QuizSimulation({
  title,
  className,
  durationMinutes,
  joinWindowMinutes,
  startAt,
  serverTime,
  questions,
  onePerPage = false,
}: {
  title: string;
  className: string;
  durationMinutes: number;
  joinWindowMinutes: number;
  startAt: string;
  serverTime: string;
  questions: SimulationQuestion[];
  onePerPage?: boolean;
}) {
  const [stage, setStage] = useState<Stage>("lobby");
  const [attemptId] = useState(
    () => `preview-${Math.random().toString(36).slice(2, 10)}`
  );
  const [attemptWindow, setAttemptWindow] = useState<{
    endsAt: string;
    serverTime: string;
  } | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});

  const correctOptionByQuestion = useMemo(() => {
    const map = new Map<string, string>();
    for (const question of questions) {
      const correct = question.options.find((option) => option.isCorrect);
      if (correct) map.set(question.id, correct.id);
    }
    return map;
  }, [questions]);

  const totalPoints = questions.reduce(
    (sum, question) => sum + Number(question.points || 0),
    0
  );
  const score = questions.reduce((sum, question) => {
    const chosen = answers[question.id];
    return chosen && chosen === correctOptionByQuestion.get(question.id)
      ? sum + Number(question.points || 0)
      : sum;
  }, 0);
  const percentage = totalPoints > 0 ? (score / totalPoints) * 100 : null;

  const startAttempt = () => {
    const startedAtMs = Date.now();
    setAttemptWindow({
      endsAt: new Date(startedAtMs + durationMinutes * 60_000).toISOString(),
      serverTime: new Date(startedAtMs).toISOString(),
    });
    setAnswers({});
    setStage("attempt");
  };

  if (stage === "lobby") {
    return (
      <main className="min-h-dvh bg-background px-4 py-8 text-foreground sm:px-6 sm:py-12">
        <div className="mx-auto mb-4 flex max-w-3xl items-center justify-between gap-3 text-sm">
          <p className="font-medium text-primary">
            Preview of {title} · {className}
          </p>
          <Link
            href={`/instructor/quizzes`}
            className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            Back to quizzes
          </Link>
        </div>
        <QuizLobby
          quizId="preview"
          title={title}
          startAt={startAt}
          joinWindowMinutes={joinWindowMinutes}
          durationMinutes={durationMinutes}
          serverTime={serverTime}
          simulation
          onSimulationStart={startAttempt}
        />
      </main>
    );
  }

  if (stage === "attempt" && attemptWindow) {
    return (
      <main className="min-h-dvh bg-background text-foreground">
        <QuizAttempt
          attemptId={attemptId}
          quizId="preview"
          title={title}
          endsAt={attemptWindow.endsAt}
          serverTime={attemptWindow.serverTime}
          questions={questions.map((question) => ({
            id: question.id,
            text: question.text,
            points: question.points,
            imageUrl: question.imageUrl,
            options: question.options.map((option) => ({
              id: option.id,
              text: option.text,
              imageUrl: option.imageUrl,
            })),
          }))}
          initialAnswers={{}}
          onePerPage={onePerPage}
          simulation
          onSimulationSubmit={(submittedAnswers) => {
            setAnswers(submittedAnswers);
            setStage("submitted");
          }}
        />
      </main>
    );
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-background px-4 py-10 text-foreground">
      <div className="w-full max-w-xl space-y-4">
        <p className="text-center text-sm font-medium text-primary">
          Attempt submitted · preview only
        </p>
        <GradeReveal
          compact
          quizTitle={title}
          score={score}
          totalPoints={totalPoints}
          percentage={percentage}
          scoreVisible
          pendingLabel="Grades pending"
          congratsLabel="Excellent work"
          goodLabel="Good job"
          lowLabel="Keep practicing"
          phiEarned={null}
          phiLabel="Phi earned"
        />
        <p className="flex items-center justify-center gap-1.5 text-center text-sm text-muted-foreground">
          <Sparkles className="size-3.5" aria-hidden="true" />
          Nothing from this preview was saved.
        </p>
        <div className="flex">
          <Link
            href="/instructor/quizzes"
            className={buttonVariants({
              variant: "outline",
              className: "h-11 w-full",
            })}
          >
            Back to quizzes
          </Link>
        </div>
      </div>
    </main>
  );
}
