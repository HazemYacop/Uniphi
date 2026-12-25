import Link from "next/link";
import { ArrowLeft, ArrowRight } from "@/components/ui/icons";
import { buttonVariants } from "@/components/ui/button";

type PaginationControlsProps = {
  basePath: string;
  currentPage: number;
  totalPages: number;
  query?: string;
  paramName?: string;
};

function pageHref(
  basePath: string,
  page: number,
  query?: string,
  paramName = "search"
) {
  const params = new URLSearchParams();
  if (query) params.set(paramName, query);
  if (page > 1) params.set("page", String(page));
  const queryString = params.toString();
  return queryString ? `${basePath}?${queryString}` : basePath;
}

export default function PaginationControls({
  basePath,
  currentPage,
  totalPages,
  query,
  paramName,
}: PaginationControlsProps) {
  if (totalPages <= 1) return null;

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4"
    >
      {currentPage > 1 ? (
        <Link
          href={pageHref(basePath, currentPage - 1, query, paramName)}
          className={buttonVariants({ variant: "outline", className: "h-10 gap-2" })}
        >
          <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
          Previous
        </Link>
      ) : (
        <span />
      )}
      <p className="text-sm tabular-nums text-muted-foreground" aria-live="polite">
        Page {currentPage} of {totalPages}
      </p>
      {currentPage < totalPages ? (
        <Link
          href={pageHref(basePath, currentPage + 1, query, paramName)}
          className={buttonVariants({ variant: "outline", className: "h-10 gap-2" })}
        >
          Next
          <ArrowRight className="size-4 rtl:rotate-180" aria-hidden="true" />
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
