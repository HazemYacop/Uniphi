export function PageLoading() {
  return (
    <div className="mx-auto max-w-6xl animate-pulse space-y-5 py-2">
      <div className="h-10 w-64 rounded-xl bg-muted" />
      <div className="h-4 w-96 max-w-full rounded-md bg-muted" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <div className="h-40 rounded-2xl bg-muted" />
        <div className="h-40 rounded-2xl bg-muted" />
        <div className="h-40 rounded-2xl bg-muted" />
      </div>
    </div>
  );
}

export function PageError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center">
      <p className="font-semibold text-destructive">{message}</p>
      {onRetry ? (
        <button
          type="button"
          className="mt-4 h-10 cursor-pointer rounded-xl border border-border bg-background px-4 text-sm font-medium hover:bg-muted"
          onClick={onRetry}
        >
          Try again
        </button>
      ) : null}
    </div>
  );
}
