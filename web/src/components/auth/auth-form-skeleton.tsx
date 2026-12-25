import { Skeleton } from "@/components/ui/skeleton";

export default function AuthFormSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading account form">
      <span className="sr-only">Loading account form.</span>
      <div aria-hidden="true" className="space-y-7">
        <div className="space-y-2.5">
          <Skeleton className="h-10 w-56" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <div className="space-y-4">
          <div className="space-y-2">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-10 w-full rounded-[0.6rem]" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-10 w-full rounded-[0.6rem]" />
          </div>
          <Skeleton className="h-11 w-full rounded-[0.6rem]" />
        </div>
      </div>
    </div>
  );
}
