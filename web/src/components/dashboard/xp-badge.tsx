import Link from "next/link";
import { getLevelProgress, XP_NAME } from "@/lib/leveling";
import PhiMark from "@/components/ui/phi-mark";
import { cn } from "@/lib/utils";

export default function XpBadge({
  xp,
  href = "/student/leaderboard",
  compact = false,
}: {
  xp: number;
  href?: string | null;
  compact?: boolean;
}) {
  const progress = getLevelProgress(xp);
  const content = (
    <div
      className={cn(
        "flex items-center gap-2.5 rounded-full border border-primary/20 bg-primary/[0.07] py-1.5 pe-3 ps-1.5",
        compact && "border-0 bg-transparent p-0"
      )}
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-sm">
        <PhiMark className="size-4" strokeWidth={6} />
      </span>
      <span className="min-w-0">
        <span className="flex items-baseline gap-1.5 whitespace-nowrap text-xs font-semibold">
          <span className="tabular-nums text-foreground">
            {progress.xp.toLocaleString("en")}
          </span>
          <span className="text-[0.68rem] font-medium text-muted-foreground">
            {XP_NAME}
          </span>
        </span>
        {compact ? null : (
          <span className="mt-1 flex items-center gap-2">
            <span className="h-1 w-20 overflow-hidden rounded-full bg-primary/15">
              <span
                className="block h-full rounded-full bg-primary transition-all duration-700"
                style={{ width: `${progress.percent}%` }}
              />
            </span>
            <span className="whitespace-nowrap text-[0.65rem] font-medium text-muted-foreground">
              {progress.title}
            </span>
          </span>
        )}
      </span>
    </div>
  );

  if (!href) {
    return <div className="px-0.5">{content}</div>;
  }

  return (
    <Link
      href={href}
      className="rounded-full transition-opacity hover:opacity-85"
      title={`${progress.xp} ${XP_NAME} · ${progress.title} — ${progress.xpToNext} to level ${progress.level + 1}`}
    >
      {content}
    </Link>
  );
}
