"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Odometer from "@/components/ui/odometer";
import PhiMark from "@/components/ui/phi-mark";
import {
  BookIcon,
  ChartIcon,
  CheckIcon,
  MessageSquare,
  TimerIcon,
  TrophyIcon,
} from "@/components/ui/icons";

type VisualProps = { play: boolean };
type VisualComponent = (props: VisualProps) => ReactNode;

function CodeVisual() {
  return (
    <div className="lfCard">
      <div className="lfCardHead">
        <span className="lfCardTitle">
          <BookIcon className="size-4" />
          Join a class
        </span>
        <span className="lfChip">Six characters</span>
      </div>
      <div className="lfCodeRow">
        {Array.from("WYEPUC").map((char, index) => (
          <span
            key={index}
            className="lfCodeTile"
            style={{ ["--d" as string]: `${index * 75}ms` }}
          >
            {char}
          </span>
        ))}
      </div>
      <div className="lfScanBar">
        <span />
      </div>
      <div className="lfJoined">
        <span className="lfJoinedIcon">
          <CheckIcon className="size-4" />
        </span>
        <span className="lfJoinedCopy">
          <strong>Discrete Math · joined</strong>
          <span>Quiz 4 · Graph Theory · Thu 10:00</span>
        </span>
      </div>
    </div>
  );
}

const phoneOptions = [
  { key: "A", label: "Uncountable" },
  { key: "B", label: "Countable", chosen: true },
  { key: "C", label: "Infinite" },
  { key: "D", label: "Closed" },
];

function PhoneVisual() {
  return (
    <div className="lfCard">
      <div className="lfCardHead">
        <span className="lfCardTitle">
          <TimerIcon className="size-4" />
          Question 2 of 6
        </span>
        <span className="lfClock">00:38</span>
      </div>
      <p className="lfQuestion">Every finite subset of N is...</p>
      <div className="lfOptions">
        {phoneOptions.map((option, index) => (
          <div
            key={option.key}
            className={`lfOption ${option.chosen ? "isChosen" : ""}`}
            style={{ ["--d" as string]: `${index * 80}ms` }}
          >
            <span className="lfOptionKey">
              {option.chosen ? <CheckIcon className="size-3.5" /> : option.key}
            </span>
            <span>{option.label}</span>
          </div>
        ))}
      </div>
      <div className="lfProgress">
        <span />
      </div>
      <p className="lfSaved">
        <CheckIcon className="size-3.5" />
        Saved just now
      </p>
    </div>
  );
}

const reviewPips = [true, true, false, true, true, true, true, true];

function ReviewVisual({ play }: VisualProps) {
  return (
    <div className="lfCard">
      <div className="lfCardHead">
        <span className="lfCardTitle">
          <ChartIcon className="size-4" />
          Released score
        </span>
        <span className="lfChip">Review on</span>
      </div>
      <div className="lfScoreRow">
        <span className="lfScore">
          <Odometer value={88} suffix="%" durationMs={1700} active={play} />
        </span>
        <span className="lfScoreSub">7 of 8 correct</span>
      </div>
      <div className="lfPips">
        {reviewPips.map((ok, index) => (
          <span
            key={index}
            className={`lfPip ${ok ? "isOk" : "isMiss"}`}
            style={{ ["--d" as string]: `${420 + index * 105}ms` }}
          />
        ))}
      </div>
      <div className="lfReviewList">
        <div className="lfReviewRow">
          <span className="lfReviewIcon isOk">
            <CheckIcon className="size-3.5" />
          </span>
          <span className="lfReviewText">
            <strong>Q3</strong> marked correct
          </span>
          <span className="lfReviewMeta">Reviewed</span>
        </div>
        <div className="lfReviewRow">
          <span className="lfReviewIcon isMiss">
            <MessageSquare className="size-3.5" />
          </span>
          <span className="lfReviewText">
            <strong>Q6</strong> complaint replied
          </span>
          <span className="lfReviewMeta">Resolved</span>
        </div>
      </div>
    </div>
  );
}

const boardRows = [
  { name: "Sara K.", initials: "SK", phi: 1240 },
  { name: "Omar A.", initials: "OA", phi: 1110 },
  { name: "You", initials: "Y", phi: 980, you: true },
];

function LeaderboardVisual({ play }: VisualProps) {
  return (
    <div className="lfCard">
      <div className="lfCardHead">
        <span className="lfCardTitle">
          <TrophyIcon className="size-4" />
          Phi leaderboard
        </span>
        <span className="lfToggle">
          <span className="lfSwitch">
            <span className="lfSwitchKnob" />
          </span>
          Opted in
        </span>
      </div>
      <ul className="lfBoard">
        {boardRows.map((row, index) => (
          <li
            key={row.name}
            className={row.you ? "isYou" : ""}
            style={{ ["--d" as string]: `${index * 110}ms` }}
          >
            <span className="lfBoardRank">{index + 1}</span>
            <span className="lfBoardAvatar">{row.initials}</span>
            <span className="lfBoardName">{row.name}</span>
            <span className="lfBoardPhi">
              <PhiMark className="size-3.5" />
              <Odometer value={row.phi} durationMs={1700} active={play} />
            </span>
          </li>
        ))}
      </ul>
      <p className="lfCardNote">
        Join when you want. Leave anytime — your Phi stays.
      </p>
    </div>
  );
}

const features: Array<{
  number: string;
  title: string;
  body: string;
  tags: string[];
  Visual: VisualComponent;
}> = [
  {
    number: "01",
    title: "One code unlocks your class.",
    body: "Enter the six-character code your instructor shares once. The class, its upcoming quizzes, times, and your results settle into one ordered workspace.",
    tags: ["Six-character code", "No app to install"],
    Visual: CodeVisual,
  },
  {
    number: "02",
    title: "A quiz room built for your phone.",
    body: "Answer multiple-choice questions in a clean, thumb-friendly layout. Each answer saves as you go, so a dropped signal does not cost you work.",
    tags: ["Autosaves as you answer", "Works in your browser"],
    Visual: PhoneVisual,
  },
  {
    number: "03",
    title: "Scores that show their work.",
    body: "See your grade when your instructor releases it. When answer review is on, step through every question — and raise a complaint from the attempt if a mark looks off.",
    tags: ["Released grades", "Question-by-question review"],
    Visual: ReviewVisual,
  },
  {
    number: "04",
    title: "A leaderboard you opt into.",
    body: "Phi is earned from your answers — accuracy, pace, and consistency all count. Join when you want to compare with people in your classes, and leave anytime; your Phi stays.",
    tags: ["Opt-in only", "Leave anytime"],
    Visual: LeaderboardVisual,
  },
];

export default function LandingFeatures() {
  // -1 means no feature is centered in the viewport yet, so the first row
  // does not play its demo offscreen before the visitor scrolls to it.
  const [active, setActive] = useState(-1);
  const [visibleMask, setVisibleMask] = useState(0);
  const [reduced, setReduced] = useState(false);
  const rowsRef = useRef<Array<HTMLLIElement | null>>([]);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(query.matches);
    sync();
    query.addEventListener?.("change", sync);
    return () => query.removeEventListener?.("change", sync);
  }, []);

  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const viewHeight = window.innerHeight;
      const mid = viewHeight * 0.5;
      let best = -1;
      let bestDistance = Number.POSITIVE_INFINITY;
      let mask = 0;
      rowsRef.current.forEach((row, index) => {
        if (!row) return;
        const rect = row.getBoundingClientRect();
        const center = rect.top + rect.height / 2;
        // Only play a row once its center has entered the viewport.
        if (center < 0 || center > viewHeight) return;
        mask |= 1 << index;
        const distance = Math.abs(center - mid);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = index;
        }
      });
      setActive((current) => (current === best ? current : best));
      setVisibleMask((current) => (current === mask ? current : mask));
    };
    const schedule = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  return (
    <ol className="lfStory">
      {features.map((feature, index) => {
        const isActive = active === index;
        const state = index < active ? "passed" : isActive ? "active" : "upcoming";
        const play =
          reduced || index <= active || Boolean(visibleMask & (1 << index));
        const Visual = feature.Visual;
        return (
          <li
            key={feature.number}
            ref={(node) => {
              rowsRef.current[index] = node;
            }}
            className={`lfRow ${isActive ? "isActive" : ""} ${index % 2 === 1 ? "isFlipped" : ""}`}
            data-state={state}
          >
            <div className="lfRail" aria-hidden="true">
              <span className="lfIndex">{feature.number}</span>
              <span className="lfMarker" />
              <span className="lfLine" />
            </div>
            <div className="lfCopy">
              <h3>{feature.title}</h3>
              <p>{feature.body}</p>
              <ul className="lfTags">
                {feature.tags.map((tag) => (
                  <li key={tag}>
                    <CheckIcon className="size-3.5" />
                    {tag}
                  </li>
                ))}
              </ul>
            </div>
            <div className="lfStage" aria-hidden="true">
              <div className="lfCardShell">
                <Visual play={play} />
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
