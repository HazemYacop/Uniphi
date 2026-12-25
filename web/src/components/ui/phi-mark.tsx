import { cn } from "@/lib/utils";

/**
 * UniPhi brand mark: a clean, symmetric phi (Φ) made of matching ring and
 * stem strokes. Uses currentColor so it works on light, dark and coloured
 * surfaces.
 */
export default function PhiMark({
  className,
  strokeWidth,
}: {
  className?: string;
  strokeWidth?: number;
}) {
  void strokeWidth;
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={cn("size-6", className)}
    >
      <circle
        cx="32"
        cy="32"
        r="17.5"
        stroke="currentColor"
        strokeWidth="6.5"
      />
      <path
        d="M32 5.5v53"
        stroke="currentColor"
        strokeWidth="6.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
