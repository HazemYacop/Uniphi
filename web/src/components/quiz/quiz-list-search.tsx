import { Search, X } from "@/components/ui/icons";
import Link from "next/link";

export default function QuizListSearch({
  action,
  value,
  placeholder = "Search by title or class name",
}: {
  action: string;
  value: string;
  placeholder?: string;
}) {
  return (
    <form method="get" action={action} className="w-full max-w-xl">
      <label htmlFor="quiz-search" className="sr-only">
        Search quizzes
      </label>
      <div className="group flex items-center gap-1.5 rounded-full border border-input bg-card p-1.5 ps-4 shadow-sm transition-colors focus-within:border-primary/50 focus-within:ring-3 focus-within:ring-ring/20">
        <Search
          className="size-4 shrink-0 text-muted-foreground transition-colors group-focus-within:text-primary"
          aria-hidden="true"
        />
        <input
          id="quiz-search"
          name="search"
          type="search"
          defaultValue={value}
          maxLength={100}
          placeholder={placeholder}
          className="h-9 min-w-0 flex-1 bg-transparent px-1 text-sm outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none"
        />
        {value ? (
          <Link
            href={action}
            aria-label="Clear search"
            className="grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </Link>
        ) : null}
        <button
          type="submit"
          className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          <Search className="size-3.5" aria-hidden="true" />
          Search
        </button>
      </div>
    </form>
  );
}
