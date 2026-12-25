export { cn } from "cn";

/** Returns a safe relative redirect path (prevents open-redirect URLs). */
export function getSafeNextPath(next: string | null | undefined): string | null {
  if (!next) return null;
  if (!next.startsWith("/") || next.startsWith("//")) return null;
  return next;
}

