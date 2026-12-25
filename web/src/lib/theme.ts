export type Theme = "light" | "dark";

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => {
    ready: Promise<void>;
    finished: Promise<void>;
  };
};

export function readTheme(): Theme {
  if (typeof document === "undefined") return "light";
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

export function applyTheme(theme: Theme, origin?: { x: number; y: number }) {
  const root = document.documentElement;
  const commit = () => {
    root.classList.toggle("dark", theme === "dark");
    root.style.colorScheme = theme;
    document.cookie = `uniphi_theme=${theme};path=/;max-age=${60 * 60 * 24 * 365};samesite=lax`;
  };

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion || !(document as ViewTransitionDocument).startViewTransition) {
    commit();
    return;
  }

  const x = origin?.x ?? window.innerWidth - 48;
  const y = origin?.y ?? 40;
  const radius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );
  root.style.setProperty("--wipe-x", `${x}px`);
  root.style.setProperty("--wipe-y", `${y}px`);
  root.style.setProperty("--wipe-radius", `${radius}px`);

  (document as ViewTransitionDocument).startViewTransition!(commit);
}

export function toggleTheme(origin?: { x: number; y: number }): Theme {
  const next: Theme = readTheme() === "dark" ? "light" : "dark";
  applyTheme(next, origin);
  return next;
}
