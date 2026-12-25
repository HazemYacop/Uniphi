import { Skeleton } from "@/components/ui/skeleton";

type DashboardSkeletonProps = {
  role: "student" | "instructor";
};

export default function DashboardSkeleton({ role }: DashboardSkeletonProps) {
  const isStudent = role === "student";

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={`Loading ${role} workspace`}
      className="mx-auto max-w-6xl space-y-8"
    >
      <span className="sr-only">
        Loading {role} workspace. Content will appear shortly.
      </span>
      <div aria-hidden="true" className="space-y-8">
        <section className="rounded-3xl border border-border bg-card p-6 sm:p-9">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="mt-4 h-10 w-3/4 max-w-md" />
          <Skeleton className="mt-3 h-5 w-full max-w-xl" />
          <div className="mt-6 flex gap-3">
            <Skeleton className="h-11 w-36 rounded-lg" />
            {isStudent ? (
              <Skeleton className="h-11 w-36 rounded-lg" />
            ) : null}
          </div>
        </section>
        <section className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
        </section>
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-7 w-48" />
            </div>
            <Skeleton className="h-4 w-28" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Skeleton className="h-28 rounded-2xl" />
            <Skeleton className="h-28 rounded-2xl" />
          </div>
        </section>
      </div>
    </div>
  );
}
