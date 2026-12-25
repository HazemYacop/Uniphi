import { Skeleton } from "@/components/ui/skeleton";
import DashboardSkeleton from "@/components/dashboard/dashboard-skeleton";

type DashboardLayoutSkeletonProps = {
  role: "student" | "instructor";
};

export default function DashboardLayoutSkeleton({
  role,
}: DashboardLayoutSkeletonProps) {
  const navCount = role === "instructor" ? 7 : 8;

  return (
    <div className="min-h-dvh bg-background">
      <aside
        aria-hidden="true"
        className="fixed inset-y-0 start-0 z-30 hidden h-dvh w-[252px] flex-col border-e border-sidebar-border bg-sidebar p-4 md:flex"
      >
        <div className="flex h-10 items-center gap-2.5 px-1">
          <Skeleton className="size-9 rounded-md" />
          <Skeleton className="h-5 w-16" />
        </div>
        <Skeleton className="mb-3 mt-6 h-3 w-16" />
        <div className="space-y-1">
          {Array.from({ length: navCount }, (_, index) => (
            <Skeleton key={index} className="h-10 w-full rounded-md" />
          ))}
        </div>
        <div className="mt-auto flex items-center gap-3 border-t border-sidebar-border pt-3">
          <Skeleton className="size-8.5 shrink-0 rounded-full" />
          <div className="space-y-1.5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-2.5 w-14" />
          </div>
        </div>
      </aside>
      <div className="md:ps-[252px]">
        <header
          aria-hidden="true"
          className="flex h-16 items-center justify-between border-b border-border px-4 sm:px-6 lg:px-8"
        >
          <div className="flex items-center gap-3">
            <Skeleton className="size-10 rounded-md md:hidden" />
            <div className="space-y-1.5">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-4 w-20" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-4 w-14" />
            <Skeleton className="size-9 rounded-full" />
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-7">
          <DashboardSkeleton role={role} />
        </main>
      </div>
    </div>
  );
}
