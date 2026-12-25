"use client";

import {
  Fragment,
  useEffect,
  useRef,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import { cn } from "@/lib/utils";

type OtpInputProps = {
  length?: number;
  groupSize?: number;
  value: string;
  onChange: (value: string) => void;
  onComplete?: (value: string) => void;
  disabled?: boolean;
  status?: "idle" | "verifying" | "success" | "error";
  ariaLabel?: string;
  autoFocus?: boolean;
  id?: string;
};

/**
 * Grouped one-time code input. The code is shown in groups of three with a
 * dash between them. Typing advances on its own, pasting fills the whole code,
 * and the form can submit as soon as the last digit lands.
 */
export default function OtpInput({
  length = 6,
  groupSize = 3,
  value,
  onChange,
  onComplete,
  disabled = false,
  status = "idle",
  ariaLabel = "One-time code",
  autoFocus = false,
  id,
}: OtpInputProps) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const digits = value.replace(/\D/g, "").slice(0, length);
  const lastCompleted = useRef<string>("");

  useEffect(() => {
    if (digits.length === length) {
      if (lastCompleted.current !== digits) {
        lastCompleted.current = digits;
        onComplete?.(digits);
      }
    } else {
      lastCompleted.current = "";
    }
  }, [digits, length, onComplete]);

  useEffect(() => {
    if (autoFocus && !disabled) {
      inputsRef.current[0]?.focus();
    }
  }, [autoFocus, disabled]);

  function focusAt(index: number) {
    const target = Math.max(0, Math.min(length - 1, index));
    inputsRef.current[target]?.focus();
    inputsRef.current[target]?.select();
  }

  function applyDigits(next: string, focusIndex: number) {
    const clean = next.replace(/\D/g, "").slice(0, length);
    onChange(clean);
    focusAt(clean.length >= length ? length - 1 : focusIndex);
  }

  function handleChange(index: number, raw: string) {
    const typed = raw.replace(/\D/g, "");
    if (!typed) return;
    if (typed.length > 1) {
      const next = (digits.slice(0, index) + typed).slice(0, length);
      applyDigits(next, Math.min(next.length, length - 1));
      return;
    }
    const next = (digits.slice(0, index) + typed + digits.slice(index + 1)).slice(0, length);
    applyDigits(next, index + 1);
  }

  function handleKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace") {
      event.preventDefault();
      if (digits[index]) {
        const next = digits.slice(0, index) + digits.slice(index + 1);
        onChange(next);
        focusAt(index);
      } else if (index > 0) {
        onChange(digits.slice(0, index - 1));
        focusAt(index - 1);
      }
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      focusAt(index - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      focusAt(index + 1);
    } else if (event.key === "Delete") {
      event.preventDefault();
      onChange(digits.slice(0, index) + digits.slice(index + 1));
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLDivElement>) {
    event.preventDefault();
    if (disabled) return;
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, length);
    if (!pasted) return;
    onChange(pasted);
    focusAt(pasted.length >= length ? length - 1 : pasted.length);
  }

  return (
    <div
      className="otp-group"
      data-status={status}
      role="group"
      aria-label={ariaLabel}
      onPaste={handlePaste}
    >
      {Array.from({ length }, (_, index) => {
        const digit = digits[index] ?? "";
        const isFilled = Boolean(digit);
        const isCurrent = index === Math.min(digits.length, length - 1);
        return (
          <Fragment key={index}>
            {index > 0 && index % groupSize === 0 ? (
              <span className="otp-dash" aria-hidden="true">
                &ndash;
              </span>
            ) : null}
            <input
              id={index === 0 ? id : undefined}
              ref={(element) => {
                inputsRef.current[index] = element;
              }}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete={index === 0 ? "one-time-code" : "off"}
              aria-label={`${ariaLabel}, digit ${index + 1} of ${length}`}
              disabled={disabled}
              value={digit}
              maxLength={1}
              onChange={(event) => handleChange(index, event.target.value)}
              onKeyDown={(event) => handleKeyDown(index, event)}
              onFocus={(event) => {
                if (isCurrent) event.currentTarget.select();
              }}
              className={cn("otp-box", isFilled && "isFilled", isCurrent && "isCurrent")}
              data-filled={isFilled ? "true" : "false"}
            />
          </Fragment>
        );
      })}
      {status === "verifying" ? <span className="otp-state">Checking…</span> : null}
      {status === "success" ? <span className="otp-state isSuccess">Confirmed</span> : null}
      {status === "error" ? <span className="otp-state isError">Try again</span> : null}
    </div>
  );
}
