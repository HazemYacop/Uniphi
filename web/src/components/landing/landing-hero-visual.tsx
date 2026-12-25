"use client";

import { useEffect, useState } from "react";
import { CheckIcon, TimerIcon } from "@/components/ui/icons";

const questions = [
  {
    prompt: "Which set has no proper subset?",
    options: ["The empty set", "The set of reals", "A singleton", "The power set"],
    correct: 0,
  },
  {
    prompt: "Every finite subset of N is...",
    options: ["Uncountable", "Countable", "Infinite", "Closed"],
    correct: 1,
  },
  {
    prompt: "A relation on A is a subset of...",
    options: ["A", "A x A", "P(A)", "A union A"],
    correct: 1,
  },
];

const CYCLE = 7;
const QUIZ_SECONDS = 15 * 60;

function formatClock(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export default function LandingHeroVisual() {
  const [tick, setTick] = useState(0);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(query.matches);
    if (query.matches) return;
    const id = window.setInterval(() => setTick((value) => value + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const motionTick = reduced ? 0 : tick;
  const questionIndex = Math.floor(motionTick / CYCLE) % questions.length;
  const phase = motionTick % CYCLE;
  const question = questions[questionIndex];
  const selected = phase >= 1 ? question.correct : -1;
  const locked = phase >= 2;
  const seconds = QUIZ_SECONDS - (motionTick % QUIZ_SECONDS);
  const progress =
    ((questionIndex + (phase >= 2 ? 0.8 : phase >= 1 ? 0.55 : 0.2)) /
      questions.length) *
    100;

  return (
    <div className="heroVisual" aria-hidden="true">
      <div className="roomFrame">
        <div className="roomBar">
          <div>
            <span className="roomCourse">Discrete Math</span>
            <span className="roomMeta">Quiz 4 · Thursday 10:00</span>
          </div>
          <span className={`roomTimer ${seconds <= 120 ? "isLow" : ""}`}>
            <TimerIcon className="size-4" />
            <span>{formatClock(seconds)}</span>
          </span>
        </div>

        <div className="roomProgress">
          <span style={{ width: `${progress}%` }} />
        </div>

        <div className="roomBody">
          <p className="roomStep">
            Question {questionIndex + 1} of {questions.length}
          </p>
          <p className="roomQuestion" key={questionIndex}>
            {question.prompt}
          </p>
          <div className="roomOptions">
            {question.options.map((option, index) => {
              const isSelected = selected === index;
              const isRight = locked && isSelected;
              return (
                <div
                  key={option}
                  className={`roomOption ${isSelected ? "isSelected" : ""}`}
                >
                  <span className="roomOptionKey">
                    {isRight ? (
                      <CheckIcon className="size-3.5" />
                    ) : (
                      String.fromCharCode(65 + index)
                    )}
                  </span>
                  <span>{option}</span>
                </div>
              );
            })}
          </div>
          <div className="roomFoot">
            <span className="roomFootHint">
              {phase >= 2
                ? "Autosaved"
                : phase >= 1
                  ? "Selected"
                  : "Choose one answer"}
            </span>
            <span className="tabular-nums">
              {questionIndex + 1} / {questions.length}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
