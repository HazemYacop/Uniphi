import { Navigate, useSearchParams } from "react-router-dom";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import UpdateNotice from "@/components/dashboard/update-notice";
import { getLevelProgress, XP_NAME } from "@/lib/leveling";
import PhiMark from "@/components/ui/phi-mark";
import Odometer from "@/components/ui/odometer";
import LocalDateTime from "@/components/ui/local-date-time";
import { createTranslator, getLocaleSync } from "@/lib/i18n";
import { usePageData } from "@/lib/use-page-data";
import { useSession } from "@/lib/session";
import { PageLoading } from "@/components/layout/loading";
import {
  ArrowUpRightIcon,
  BookIcon,
  CalendarIcon,
  ClockIcon,
  GraduationIcon,
  TrophyIcon,
} from "@/components/ui/icons";

type OverviewData = {
  classCount: number;
  upcoming: Array<{
    id: string;
    title: string;
    start_at: string;
    duration_minutes: number;
    class_id: string;
    class_name: string;
  }>;
  xp: number;
};

export default function StudentOverviewPage() {
  const { session, loading: sessionLoading } = useSession();
  const [searchParams] = useSearchParams();
  const { data, loading, error, reload } = usePageData<OverviewData>("/api/student/overview");
  const locale = getLocaleSync();
  const t = createTranslator(locale);
  const profileStatus = searchParams.get("profile");

  if (sessionLoading) return <PageLoading />;
  if (session && session.profileComplete === false) {
    return <Navigate to="/student/profile" replace />;
  }
  if (error) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center">
        <p className="font-semibold text-destructive">{error}</p>
        <button
          type="button"
          className="mt-4 h-10 cursor-pointer rounded-xl border border-border bg-background px-4 text-sm font-medium hover:bg-muted"
          onClick={reload}
        >
          Try again
        </button>
      </div>
    );
  }
  if (loading || !data) return <PageLoading />;

  const upcomingQuizzes = data.upcoming ?? [];
  const xpProgress = getLevelProgress(Number(data.xp ?? session?.profile?.xp ?? 0));
  const firstName = session?.profile?.full_name?.split(/\s+/)[0] ?? "";

  return (
    <div className="mx-auto max-w-6xl space-y-9">
      {profileStatus === "complete" ? (
        <UpdateNotice
          queryParam="profile"
          message="Your profile is complete. Welcome to your student dashboard."
        />
      ) : null}
      {profileStatus === "updated" ? (
        <UpdateNotice queryParam="profile" message="Your profile details were updated." />
      ) : null}

      <section className="page-hero">
        <div className="max-w-2xl">
          <h1 className="display-title text-[2.5rem] sm:text-[3.1rem]">
            {t("dashboard.welcome", { name: firstName })}
          </h1>
          <p className="mt-3 max-w-xl text-[0.98rem] leading-7 text-muted-foreground">
            {t("dashboard.welcomeBody")}
          </p>
          <div className="mt-6 flex flex-wrap gap-2.5">
            <Link href="/student/classes" className={buttonVariants({ className: "h-11 gap-2 px-4" })}>
              <BookIcon className="size-4" />
              {t("dashboard.viewClasses")}
            </Link>
            <Link
              href="/student/classes?join=1"
              className={buttonVariants({ variant: "outline", className: "h-11 gap-2 px-4" })}
            >
              <GraduationIcon className="size-4" />
              {t("dashboard.joinClass")}
            </Link>
          </div>
        </div>
      </section>

      <section aria-label="Learning overview" className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-start justify-between gap-4 p-5">
            <div>
              <p className="text-sm text-muted-foreground">{t("dashboard.classesJoined")}</p>
              <Odometer
                value={data.classCount}
                locale={locale === "ar" ? "ar-EG" : "en"}
                className="mt-2.5 text-3xl font-semibold tracking-tight"
              />
            </div>
            <span className="grid size-10 place-items-center rounded-[0.7rem] bg-secondary text-muted-foreground">
              <BookIcon className="size-[18px]" />
            </span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-start justify-between gap-4 p-5">
            <div>
              <p className="text-sm text-muted-foreground">{t("dashboard.upcoming")}</p>
              <Odometer
                value={upcomingQuizzes.length}
                locale={locale === "ar" ? "ar-EG" : "en"}
                className="mt-2.5 text-3xl font-semibold tracking-tight"
              />
            </div>
            <span className="grid size-10 place-items-center rounded-[0.7rem] bg-secondary text-muted-foreground">
              <CalendarIcon className="size-[18px]" />
            </span>
          </CardContent>
        </Card>
        <Link
          href="/student/leaderboard"
          className="group rounded-[0.95rem] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Card className="premium-card h-full">
            <CardContent className="space-y-3 p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground">{xpProgress.title}</p>
                <TrophyIcon className="size-[18px] text-muted-foreground transition-colors group-hover:text-primary" />
              </div>
              <p className="flex items-baseline gap-1.5 text-2xl font-semibold tracking-tight">
                <PhiMark className="size-4 -translate-y-px text-primary" />
                <Odometer
                  value={xpProgress.xp}
                  locale={locale === "ar" ? "ar-EG" : "en"}
                  durationMs={760}
                />
                <span className="text-sm font-medium text-muted-foreground">{XP_NAME}</span>
              </p>
              <div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-700 ease-out"
                    style={{ width: `${xpProgress.percent}%` }}
                  />
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {xpProgress.xpToNext} {XP_NAME} to level {xpProgress.level + 1}
                </p>
              </div>
            </CardContent>
          </Card>
        </Link>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="display-title text-[1.9rem]">{t("dashboard.upcoming")}</h2>
          {upcomingQuizzes.length ? (
            <Link
              href="/student/quizzes"
              className="inline-flex min-h-9 items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              All quizzes
              <ArrowUpRightIcon className="size-4" />
            </Link>
          ) : null}
        </div>

        {upcomingQuizzes.length ? (
          <div className="grid gap-3">
            {upcomingQuizzes.map((quiz) => (
              <Link
                key={quiz.id}
                href={`/quiz/${quiz.id}/lobby`}
                className="group rounded-[0.95rem] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <Card className="premium-card group-hover:-translate-y-0.5">
                  <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5 sm:px-6">
                    <div className="flex min-w-0 items-start gap-4">
                      <span className="grid size-10 shrink-0 place-items-center rounded-[0.7rem] bg-secondary text-foreground">
                        <CalendarIcon className="size-[18px]" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate font-semibold tracking-tight">{quiz.title}</h3>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {quiz.class_name || "Class"} · <LocalDateTime value={quiz.start_at} />
                        </p>
                      </div>
                    </div>
                    <p className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-sm font-medium tabular-nums text-foreground">
                      <ClockIcon className="size-3.5 text-muted-foreground" />
                      {quiz.duration_minutes} min
                    </p>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        ) : (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center px-6 py-12 text-center">
              <span className="grid size-11 place-items-center rounded-[0.7rem] bg-muted text-muted-foreground">
                <CalendarIcon className="size-5" />
              </span>
              <h3 className="mt-4 font-semibold">{t("dashboard.nothingScheduled")}</h3>
              <p className="mt-1 max-w-lg text-sm leading-6 text-muted-foreground">
                {t("dashboard.nothingScheduledBody")}
              </p>
              <Link
                href="/student/classes"
                className={buttonVariants({ variant: "outline", className: "mt-5 h-10 gap-2" })}
              >
                {t("dashboard.checkClasses")}
                <ArrowUpRightIcon className="size-4" />
              </Link>
            </CardContent>
          </Card>
        )}
      </section>
    </div>
  );
}
