"use client";

import { useEffect, useState } from "react";
import PhiMark from "@/components/ui/phi-mark";
import Odometer from "@/components/ui/odometer";
import { CheckIcon, ClockIcon, TimerIcon } from "@/components/ui/icons";

const steps = [
  {
    number: "01",
    title: "Join with a code.",
    body: "Type the six-character class code your instructor shares once. The class, its upcoming quizzes and everything you have submitted stay in your workspace.",
  },
  {
    number: "02",
    title: "Take the quiz.",
    body: "Move through the questions while the timer tracks your deadline. Answers save as you go, and extra time can be added to your attempt if something needs adjusting.",
  },
  {
    number: "03",
    title: "See how you did.",
    body: "When grades are released, open your score under Results. If answer review is on, step through each question, and use complaints to follow up on a mark.",
  },
];

function JoinVisual() {
  return (
    <div className="demoCard">
      <span className="demoLabel">Join a class</span>
      <div className="demoCodeBox">
        <span className="demoCode">WYEPUC</span>
        <span className="demoCodeHint">Class code</span>
      </div>
      <div className="demoJoined">
        <span className="demoCheck">
          <CheckIcon className="size-4" />
        </span>
        <span>
          <strong>You are in.</strong>
          <span className="demoJoinedSub">Discrete Math is now in your classes.</span>
        </span>
      </div>
      <ul className="demoChecklist">
        <li>
          <ClockIcon className="size-4" aria-hidden="true" />
          Upcoming quizzes appear in order
        </li>
        <li>
          <CheckIcon className="size-4" aria-hidden="true" />
          Scores and complaints live in the same workspace
        </li>
      </ul>
    </div>
  );
}

function AnswerVisual() {
  return (
    <div className="demoCard">
      <div className="demoHead">
        <span>Question 2 of 6</span>
        <span className="demoTimer">
          <TimerIcon className="size-3.5" />
          00:38
        </span>
      </div>
      <p className="demoQuestion">Which set has no proper subset?</p>
      <div className="demoOptions">
        <div className="demoOption isSelected">
          <span className="quizLetter">A</span>
          The empty set
        </div>
        <div className="demoOption">
          <span className="quizLetter">B</span>
          The set of reals
        </div>
        <div className="demoOption">
          <span className="quizLetter">C</span>
          A singleton
        </div>
        <div className="demoOption">
          <span className="quizLetter">D</span>
          The power set
        </div>
      </div>
      <div className="demoProgress">
        <i style={{ width: "33%" }} />
      </div>
      <p className="demoSaved">Answer saved just now</p>
    </div>
  );
}

function LeaderboardVisual() {
  return (
    <div className="demoCard">
      <div className="demoHead">
        <span>Class leaderboard</span>
        <span>Opt-in</span>
      </div>
      <ul className="boardList">
        <li>
          <span className="boardRank">1</span>
          <span className="boardAvatar">SK</span>
          <span className="boardName">Sara K.</span>
          <span className="boardPhi isTop">
            <PhiMark className="size-3.5" />
            <Odometer value={1240} durationMs={700} />
          </span>
        </li>
        <li>
          <span className="boardRank">2</span>
          <span className="boardAvatar">OA</span>
          <span className="boardName">Omar A.</span>
          <span className="boardPhi">
            <PhiMark className="size-3.5" />
            <Odometer value={1110} durationMs={700} />
          </span>
        </li>
        <li className="isYou">
          <span className="boardRank">3</span>
          <span className="boardAvatar">Y</span>
          <span className="boardName">You</span>
          <span className="boardPhi">
            <PhiMark className="size-3.5" />
            <Odometer value={980} durationMs={700} />
          </span>
        </li>
      </ul>
      <p className="boardNote">
        Phi comes from correct answers and good timing. Your instructor can turn
        the leaderboard off for a class.
      </p>
    </div>
  );
}

const visuals = [JoinVisual, AnswerVisual, LeaderboardVisual];

export default function LandingSteps() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(query.matches);
  }, []);

  useEffect(() => {
    if (paused || reduced) return;
    const id = window.setTimeout(
      () => setActive((value) => (value + 1) % steps.length),
      5200
    );
    return () => window.clearTimeout(id);
  }, [active, paused, reduced]);

  const Visual = visuals[active];

  return (
    <div
      className="stepsLayout"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="stepTabsColumn">
        <div
          className="stepTabs"
          role="tablist"
          aria-label="How Uniphi works"
          aria-orientation="vertical"
        >
          {steps.map((step, index) => {
            const isActive = active === index;
            return (
              <button
                key={step.number}
                type="button"
                role="tab"
                id={`landing-step-tab-${index}`}
                aria-selected={isActive}
                aria-controls="landing-step-panel"
                className={`stepTab ${isActive ? "isActive" : ""}`}
                onClick={() => setActive(index)}
              >
                <span className="stepNumber">{step.number}</span>
                <span className="stepTabText">
                  <span className="stepTabTitle">{step.title}</span>
                  <span className="stepTabBody">
                    <span>{step.body}</span>
                  </span>
                </span>
                {isActive && !paused && !reduced ? (
                  <span className="stepTimer" key={active} aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      <div
        className="stepStage"
        id="landing-step-panel"
        role="tabpanel"
        aria-labelledby={`landing-step-tab-${active}`}
      >
        <div className="stepVisual" key={active}>
          <Visual />
        </div>
      </div>
    </div>
  );
}
