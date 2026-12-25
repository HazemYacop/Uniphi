"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type OdometerProps = {
  value: number;
  locale?: string;
  className?: string;
  suffix?: string;
  prefix?: string;
  durationMs?: number;
  /**
   * Pause the roll until the number is in view. When false the digits rest at
   * zero, then roll up once `active` becomes true.
   */
  active?: boolean;
};

const START_DELAY_MS = 260;
const STAGGER_MS = 70;

/**
 * Rolling-digit number. Digits slide vertically into place when the value
 * changes; non-digit characters stay still. Reads as plain text for screen
 * readers through aria-label.
 */
export default function Odometer({
  value,
  locale = "en",
  className,
  suffix = "",
  prefix = "",
  durationMs = 1300,
  active = true,
}: OdometerProps) {
  const formatter = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const target = `${prefix}${formatter.format(Math.max(0, Math.round(value)))}${suffix}`;
  const zeros = useMemo(() => target.replace(/\d/g, "0"), [target]);
  const rollMs = Math.max(1200, durationMs);

  const [shown, setShown] = useState(target);
  const [animate, setAnimate] = useState(false);
  const startedRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const frameRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (frameRef.current !== null) {
      window.cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }

    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduce) {
      startedRef.current = true;
      setAnimate(false);
      setShown(target);
      return;
    }

    if (!active) {
      startedRef.current = false;
      setAnimate(false);
      setShown(zeros);
      return;
    }

    if (!startedRef.current) {
      startedRef.current = true;
      setAnimate(false);
      setShown(zeros);
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        setAnimate(true);
        frameRef.current = window.requestAnimationFrame(() => {
          frameRef.current = null;
          setShown(target);
        });
      }, START_DELAY_MS);
      return;
    }

    setAnimate(true);
    setShown(target);
  }, [active, target, zeros]);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
    },
    []
  );

  const chars = Array.from(shown);
  const digits = Array.from(shown).map((char) => Number(char));

  return (
    <span
      className={cn("odometer", className)}
      role="text"
      aria-label={target}
      style={{ ["--odo-ms" as string]: `${rollMs}ms` }}
    >
      <span className="sr-only">{target}</span>
      {chars.map((char, index) => {
        const isDigit = /\d/.test(char);
        if (!isDigit) {
          return (
            <span key={index} aria-hidden="true" className="odometer-char">
              {char}
            </span>
          );
        }
        const digit = digits[index];
        return (
          <span key={index} aria-hidden="true" className="odometer-slot">
            <span
              className="odometer-strip"
              style={{
                transform: `translateY(-${digit}em)`,
                transitionDuration: animate ? `${rollMs}ms` : "0ms",
                transitionDelay: animate ? `${Math.min(index, 4) * STAGGER_MS}ms` : "0ms",
              }}
            >
              {Array.from({ length: 10 }, (_, digitValue) => (
                <span key={digitValue} className="odometer-digit">
                  {digitValue}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}
