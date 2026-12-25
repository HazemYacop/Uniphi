export type QuizScorePoint = {
  id: string;
  title: string;
  className: string;
  averagePercent: number;
  submitted: number;
};

export type ClassStudentPoint = {
  id: string;
  name: string;
  students: number;
  averagePercent: number | null;
};

/** Vertical bar chart: average score percent for the most recent quizzes. */
export function QuizScoresChart({ data }: { data: QuizScorePoint[] }) {
  if (!data.length) {
    return (
      <p className="flex h-44 items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">
        No submitted attempts yet. Scores will appear after a quiz ends.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="relative h-44">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-full"
        >
          {[0, 25, 50, 75, 100].map((line) => (
            <div
              key={line}
              className="absolute inset-x-0 border-t border-dashed border-border/60"
              style={{ bottom: `${line}%` }}
            >
              <span className="absolute -top-2 -start-1 -translate-x-full text-[0.6rem] tabular-nums text-muted-foreground rtl:translate-x-full">
                {line}
              </span>
            </div>
          ))}
        </div>
        <div className="relative flex h-full items-end gap-3 ps-8">
          {data.map((point, index) => {
            const height = Math.max(4, Math.min(100, point.averagePercent));
            return (
              <div
                key={point.id}
                className="group flex h-full min-w-0 flex-1 flex-col justify-end"
                title={`${point.title} · ${point.className} · ${Math.round(point.averagePercent)}% average from ${point.submitted} ${point.submitted === 1 ? "submission" : "submissions"}`}
              >
                <span className="mb-1.5 text-center text-[0.68rem] font-semibold tabular-nums text-foreground">
                  {Math.round(point.averagePercent)}%
                </span>
                <div
                  className="chart-bar-rise w-full rounded-t-[0.55rem] transition-opacity duration-200 group-hover:opacity-75"
                  style={{
                    height: `${height}%`,
                    minHeight: "6px",
                    backgroundColor:
                      index % 2 === 0 ? "var(--primary)" : "var(--chart-2)",
                    animationDelay: `${index * 60}ms`,
                  }}
                />
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex gap-3 ps-8">
        {data.map((point) => (
          <p
            key={point.id}
            className="min-w-0 flex-1 truncate text-center text-[0.7rem] font-medium text-muted-foreground"
            title={`${point.title} (${point.className})`}
          >
            {point.title}
          </p>
        ))}
      </div>
    </div>
  );
}

/** Horizontal bars: student count per class with the class average. */
export function ClassStudentsChart({ data }: { data: ClassStudentPoint[] }) {
  if (!data.length) {
    return (
      <p className="flex h-44 items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">
        Add a class to see where your students are.
      </p>
    );
  }
  const max = Math.max(1, ...data.map((point) => point.students));

  return (
    <ul className="space-y-4">
      {data.map((point, index) => (
        <li key={point.id} className="space-y-2">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="truncate font-medium" title={point.name}>
              {point.name}
            </span>
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
              {point.students} {point.students === 1 ? "student" : "students"}
              {point.averagePercent !== null
                ? ` · ${Math.round(point.averagePercent)}% avg`
                : ""}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="chart-bar-grow h-full rounded-full bg-primary"
              style={{
                width: `${Math.max(3, (point.students / max) * 100)}%`,
                animationDelay: `${index * 60}ms`,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Donut chart: submitted vs in-progress attempts. */
export function AttemptsDonut({
  submitted,
  inProgress,
}: {
  submitted: number;
  inProgress: number;
}) {
  const total = submitted + inProgress;
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const submittedShare = total ? submitted / total : 0;
  const submittedLength = circumference * submittedShare;

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative size-36 shrink-0">
        <svg viewBox="0 0 110 110" className="size-full -rotate-90">
          <circle
            cx="55"
            cy="55"
            r={radius}
            fill="none"
            stroke="var(--muted)"
            strokeWidth="11"
          />
          {total > 0 ? (
            <>
              <circle
                cx="55"
                cy="55"
                r={radius}
                fill="none"
                stroke="var(--chart-3)"
                strokeWidth="11"
                strokeDasharray={`${circumference - submittedLength} ${circumference}`}
                strokeDashoffset={-submittedLength}
                strokeLinecap="butt"
              />
              <circle
                cx="55"
                cy="55"
                r={radius}
                fill="none"
                stroke="var(--primary)"
                strokeWidth="11"
                strokeDasharray={`${submittedLength} ${circumference}`}
                strokeLinecap="butt"
              />
            </>
          ) : null}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold tracking-tight tabular-nums">
            {total}
          </span>
          <span className="mt-0.5 text-[0.68rem] font-medium text-muted-foreground">
            Attempts
          </span>
        </div>
      </div>
      <dl className="w-full min-w-0 divide-y divide-border/70 text-sm">
        <div className="flex items-center justify-between gap-4 py-2.5">
          <dt className="flex items-center gap-2 text-muted-foreground">
            <span
              className="size-2.5 rounded-full bg-primary"
              aria-hidden="true"
            />
            Submitted
          </dt>
          <dd className="font-semibold tabular-nums">
            {submitted}
            {total ? (
              <span className="ms-1 text-xs font-normal text-muted-foreground">
                ({Math.round(submittedShare * 100)}%)
              </span>
            ) : null}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-4 py-2.5">
          <dt className="flex items-center gap-2 text-muted-foreground">
            <span
              className="size-2.5 rounded-sm bg-[var(--chart-3)]"
              aria-hidden="true"
            />
            In progress
          </dt>
          <dd className="font-semibold tabular-nums">{inProgress}</dd>
        </div>
        <div className="flex items-center justify-between gap-4 py-2.5">
          <dt className="flex items-center gap-2 text-muted-foreground">
            <span
              className="size-2.5 rounded-full bg-muted ring-1 ring-border"
              aria-hidden="true"
            />
            Not started
          </dt>
          <dd className="font-semibold tabular-nums">
            {total ? Math.max(0, total - submitted - inProgress) : 0}
          </dd>
        </div>
      </dl>
    </div>
  );
}
