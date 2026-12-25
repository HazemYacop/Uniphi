"use client";

import { useEffect, useRef, useState } from "react";

type ServerClockProps = {
  initialTime: string;
};

const clockFormatter = new Intl.DateTimeFormat("en", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h12",
});

export default function ServerClock({ initialTime }: ServerClockProps) {
  const [time, setTime] = useState(() => new Date(initialTime));
  const offsetRef = useRef(0);

  useEffect(() => {
    offsetRef.current = Date.parse(initialTime) - Date.now();
    const tick = () => setTime(new Date(Date.now() + offsetRef.current));
    const isActive = () =>
      document.visibilityState === "visible" && document.hasFocus();
    let interval: number | null = null;

    const stop = () => {
      if (interval !== null) {
        window.clearInterval(interval);
        interval = null;
      }
    };
    const start = () => {
      if (interval !== null || !isActive()) return;
      tick();
      interval = window.setInterval(tick, 1000);
    };
    const onActive = () => {
      if (isActive()) start();
    };
    const onHidden = () => stop();

    document.addEventListener("visibilitychange", onActive);
    window.addEventListener("focus", onActive);
    window.addEventListener("blur", onHidden);
    start();
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onActive);
      window.removeEventListener("focus", onActive);
      window.removeEventListener("blur", onHidden);
    };
  }, [initialTime]);

  return (
    <time
      dateTime={time.toISOString()}
      aria-label={`Current local time: ${clockFormatter.format(time)}`}
      className="min-w-12 text-center font-mono text-[11px] font-medium tabular-nums text-muted-foreground sm:min-w-14 sm:text-sm"
    >
      {clockFormatter.format(time)}
    </time>
  );
}
