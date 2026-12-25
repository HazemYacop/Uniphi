"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import PhiMark from "@/components/ui/phi-mark";

type Phase = "idle" | "pending" | "active" | "finishing";

/** Wait before showing anything, so fast routes never flash a loader. */
const SHOW_DELAY_MS = 220;
const MIN_VISIBLE_MS = 320;
const FINISH_MS = 420;
const MAX_WAIT_MS = 15000;
const POLL_MS = 80;

function currentLocationKey() {
  return `${window.location.pathname}${window.location.search}`;
}

function labelForDocument() {
  return document.documentElement.lang === "ar"
    ? "جارٍ تحميل الصفحة"
    : "Loading page";
}

/**
 * Quiet route progress: a sliding evergreen thread along the top edge with a
 * small centered Phi badge. Navigation is never intercepted or delayed; the
 * indicator only appears if the destination takes longer than ~220ms.
 */
export default function PageTransition() {
  const pathname = usePathname();
  const [phase, setPhase] = useState<Phase>("idle");
  const [label, setLabel] = useState("Loading page");

  const phaseRef = useRef<Phase>("idle");
  const previousPath = useRef(pathname);
  const startHref = useRef("");
  const activeAt = useRef(0);

  const delayTimer = useRef<number | null>(null);
  const holdTimer = useRef<number | null>(null);
  const finishTimer = useRef<number | null>(null);
  const maxTimer = useRef<number | null>(null);
  const pollTimer = useRef<number | null>(null);

  const updatePhase = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const clearTimer = useCallback((ref: { current: number | null }, kind: "timeout" | "interval") => {
    if (ref.current === null) return;
    if (kind === "interval") window.clearInterval(ref.current);
    else window.clearTimeout(ref.current);
    ref.current = null;
  }, []);

  const clearAll = useCallback(() => {
    clearTimer(delayTimer, "timeout");
    clearTimer(holdTimer, "timeout");
    clearTimer(finishTimer, "timeout");
    clearTimer(maxTimer, "timeout");
    clearTimer(pollTimer, "interval");
  }, [clearTimer]);

  const finish = useCallback(() => {
    clearTimer(delayTimer, "timeout");
    clearTimer(maxTimer, "timeout");
    clearTimer(pollTimer, "interval");

    const current = phaseRef.current;
    if (current === "idle" || current === "pending") {
      clearTimer(holdTimer, "timeout");
      updatePhase("idle");
      return;
    }
    if (current !== "active") return;

    const beginDismiss = () => {
      holdTimer.current = null;
      if (phaseRef.current !== "active") return;
      updatePhase("finishing");
      finishTimer.current = window.setTimeout(() => {
        finishTimer.current = null;
        updatePhase("idle");
      }, FINISH_MS);
    };

    const elapsed = performance.now() - activeAt.current;
    const remaining = Math.max(0, MIN_VISIBLE_MS - elapsed);
    if (remaining > 0) {
      clearTimer(holdTimer, "timeout");
      holdTimer.current = window.setTimeout(beginDismiss, remaining);
    } else {
      beginDismiss();
    }
  }, [clearTimer, updatePhase]);

  const begin = useCallback(() => {
    if (phaseRef.current !== "idle") return;
    startHref.current = currentLocationKey();
    updatePhase("pending");

    delayTimer.current = window.setTimeout(() => {
      delayTimer.current = null;
      if (phaseRef.current !== "pending") return;
      if (currentLocationKey() !== startHref.current) {
        updatePhase("idle");
        return;
      }

      setLabel(labelForDocument());
      activeAt.current = performance.now();
      updatePhase("active");

      maxTimer.current = window.setTimeout(() => {
        maxTimer.current = null;
        if (phaseRef.current === "active") finish();
      }, MAX_WAIT_MS);

      pollTimer.current = window.setInterval(() => {
        if (currentLocationKey() !== startHref.current) finish();
      }, POLL_MS);
    }, SHOW_DELAY_MS);
  }, [finish, updatePhase]);

  useEffect(() => clearAll, [clearAll]);

  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    finish();
  }, [pathname, finish]);

  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest<HTMLAnchorElement>("a[href]");
      if (!anchor) return;
      if (anchor.dataset.noTransition !== undefined) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      let url: URL;
      try {
        url = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (url.protocol !== "http:" && url.protocol !== "https:") return;
      if (
        url.pathname === window.location.pathname &&
        url.search === window.location.search
      ) {
        return;
      }

      begin();
    };

    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, [begin]);

  const visible = phase === "active" || phase === "finishing";

  return (
    <div
      className="pt-root"
      data-phase={phase}
      role="status"
      aria-live="polite"
    >
      <span className="pt-thread" aria-hidden="true">
        <span className="pt-thread-fill" />
      </span>
      <span className="pt-badge" aria-hidden="true">
        <span className="pt-badge-ring">
          <PhiMark className="size-3.5" />
        </span>
        <span className="pt-dots">
          <span />
          <span />
          <span />
        </span>
      </span>
      <span className="sr-only">{visible ? label : ""}</span>
    </div>
  );
}
