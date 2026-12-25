import Link from "next/link";
import { useSearchParams } from "react-router-dom";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import CopyButton from "@/components/dashboard/copy-button";
import UpdateNotice from "@/components/dashboard/update-notice";
import ClassCardBanner from "@/components/classes/class-card-banner";
import Odometer from "@/components/ui/odometer";
import { usePageData } from "@/lib/use-page-data";
import { useSession } from "@/lib/session";
import { createTranslator } from "@/lib/i18n";
import { PageLoading } from "@/components/layout/loading";
import {
  ArrowUpRightIcon,
  BookIcon,
  ChartIcon,
  ChatIcon,
  ListIcon,
  PlusIcon,
  TrendIcon,
  UsersIcon,
} from "@/components/ui/icons";

type OverviewData = {
  classes: Array<{
    id: string;
    name: string;
    join_code: string;
    background?: string;
    student_count: number;
    quiz_count: number;
    draft_count: number;
  }>;
  totalStudents: number;
  totalQuizzes: number;
  publishedQuizzes: number;
  totalAttempts: number;
  submittedAttempts: number;
  inProgressAttempts: number;
  averagePercent: number | null;
  openComplaints: number;
  classStudents?: Array<{
    id: string;
    name: string;
    students: number;
    averagePercent: number | null;
  }>;
};

export default function InstructorOverviewPage() {
  const [searchParams] = useSearchParams();
  const profileStatus = searchParams.get("profile");
  const { session } = useSession();
  const locale = session?.locale === "ar" ? "ar" : "en";
  const t = createTranslator(locale);
  const { data, loading, error, reload } = usePageData<OverviewData>("/api/instructor/overview");

  if (loading) return <PageLoading />;
  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center">
        <p className="font-semibold text-destructive">{error ?? "Could not load the dashboard."}</p>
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

  const classes = data.classes ?? [];
  const classStudents = data.classStudents ?? [];
  const totalStudents = data.totalStudents ?? 0;
  const totalQuizzes = data.totalQuizzes ?? 0;
  const publishedQuizzes = data.publishedQuizzes ?? 0;
  const totalAttempts = data.totalAttempts ?? 0;
  const submittedAttempts = data.submittedAttempts ?? 0;
  const inProgressAttempts = data.inProgressAttempts ?? 0;
  const openComplaints = data.openComplaints ?? 0;
  const averageLabel =
    data.averagePercent !== null && data.averagePercent !== undefined
      ? `${Math.round(Number(data.averagePercent))}%`
      : "—";
  const numberFormat = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en");
  const formatStatValue = (value: number | string) =>
    typeof value === "number" ? numberFormat.format(value) : value;

  const statCards = [
    {
      label: t("instructor.classes"),
      value: classes.length,
      hint: `${totalQuizzes} ${totalQuizzes === 1 ? "quiz" : "quizzes"}`,
      icon: BookIcon,
    },
    {
      label: t("instructor.enrolled"),
      value: totalStudents,
      hint: `${classStudents.length ? classStudents.length : classes.length} ${classes.length === 1 ? "class" : "classes"} with students`,
      icon: UsersIcon,
    },
    {
      label: "Published quizzes",
      value: publishedQuizzes,
      hint: `${totalQuizzes} total`,
      icon: ListIcon,
    },
    {
      label: "Average score",
      value: averageLabel,
      hint: `${submittedAttempts} submitted ${submittedAttempts === 1 ? "attempt" : "attempts"}`,
      icon: TrendIcon,
    },
    {
      label: "Quiz attempts",
      value: totalAttempts,
      hint: `${inProgressAttempts} in progress`,
      icon: ChartIcon,
    },
    {
      label: "Open complaints",
      value: openComplaints,
      hint: openComplaints ? "Need a reply" : "All clear",
      icon: ChatIcon,
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      {profileStatus === "updated" ? (
        <UpdateNotice
          queryParam="profile"
          message="Your profile details were updated."
        />
      ) : null}

      <section className="flex flex-wrap items-end justify-between gap-5">
        <div className="max-w-2xl">
          <h1 className="display-title text-[2.2rem] sm:text-[2.75rem]">
            {t("instructor.title")}
          </h1>
          <p className="mt-3 max-w-xl text-[0.98rem] leading-7 text-muted-foreground">
            {t("instructor.body")}
          </p>
        </div>
        <Link
          href="/instructor/classes"
          className={buttonVariants({ className: "h-11 gap-2 px-4" })}
        >
          <UsersIcon className="size-4" aria-hidden="true" />
          {t("instructor.manageClasses")}
        </Link>
      </section>

      <section
        aria-label="Teaching overview"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="premium-card flex flex-col gap-2.5 rounded-[1.1rem] border border-border bg-card p-5 shadow-[var(--shadow-card)] sm:p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <p className="text-[0.82rem] font-medium text-muted-foreground">
                  {card.label}
                </p>
                <span className="grid size-9 shrink-0 place-items-center rounded-[0.7rem] bg-secondary text-primary">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
              </div>
              <p className="text-[2.05rem] font-semibold leading-none tracking-[-0.035em] tabular-nums">
                {typeof card.value === "number" ? (
                  <Odometer
                    value={card.value}
                    locale={locale === "ar" ? "ar-EG" : "en"}
                    durationMs={760}
                  />
                ) : (
                  formatStatValue(card.value)
                )}
              </p>
              <p className="text-xs text-muted-foreground">{card.hint}</p>
            </div>
          );
        })}
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="display-title text-[1.65rem]">
            {t("instructor.classes")}
          </h2>
          {classes.length ? (
            <Link
              href="/instructor/classes"
              className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              {t("instructor.viewAll")}
              <ArrowUpRightIcon className="size-4" aria-hidden="true" />
            </Link>
          ) : null}
        </div>

        {classes.length ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {classes.slice(0, 4).map((classItem) => {
              const count = classItem.student_count ?? 0;
              return (
                <Card
                  key={classItem.id}
                  className="[--card-spacing:0px] transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-[var(--shadow-lift)] motion-reduce:transition-none"
                >
                  <ClassCardBanner
                    name={classItem.name}
                    background={classItem.background}
                    icon={<BookIcon className="size-5" aria-hidden="true" />}
                  />
                  <CardContent className="flex flex-wrap items-end justify-between gap-4 p-5">
                    <div className="min-w-0">
                      <p className="text-sm text-muted-foreground">
                        {locale === "ar"
                          ? t("instructor.students", { count })
                          : `${count} ${count === 1 ? "student" : "students"}`}
                      </p>
                      <p className="mt-2.5 text-xs text-muted-foreground">
                        {t("instructor.joinCode")}
                      </p>
                      <p className="mt-0.5 text-base font-semibold tracking-[0.14em] tabular-nums">
                        {classItem.join_code}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <CopyButton
                        value={classItem.join_code}
                        label="Copy code"
                      />
                      <Link
                        href={`/instructor/classes/${classItem.id}`}
                        className={buttonVariants({
                          variant: "outline",
                          className: "h-10 px-3.5",
                        })}
                      >
                        {t("instructor.roster")}
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center px-6 py-12 text-center">
              <span className="grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground">
                <BookIcon className="size-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 font-semibold">
                {t("instructor.startWithClass")}
              </h3>
              <p className="mt-1 max-w-md text-sm leading-6 text-muted-foreground">
                {t("instructor.startWithClassBody")}
              </p>
              <Link
                href="/instructor/classes"
                className={buttonVariants({ className: "mt-5 h-10 gap-2" })}
              >
                <PlusIcon className="size-4" aria-hidden="true" />
                {t("quizzes.createClass")}
              </Link>
            </CardContent>
          </Card>
        )}
      </section>
    </div>
  );
}
