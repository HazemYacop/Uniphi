import Link from "next/link";
import { useSearchParams } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { ArrowUpRight, BookOpen, GraduationCap, MailPlus } from "@/components/ui/icons";
import ClassCreateDialog from "@/components/dashboard/class-create-dialog";
import CopyButton from "@/components/dashboard/copy-button";
import ClassInviteList, { type PendingClassInvite } from "@/components/dashboard/class-invite-list";
import ClassCardBanner from "@/components/classes/class-card-banner";
import UpdateNotice from "@/components/dashboard/update-notice";
import LocalDateTime from "@/components/ui/local-date-time";
import Odometer from "@/components/ui/odometer";
import { usePageData } from "@/lib/use-page-data";
import { useSession } from "@/lib/session";
import { createTranslator } from "@/lib/i18n";
import { PageLoading } from "@/components/layout/loading";

type InstructorClass = {
  id: string;
  name: string;
  join_code: string;
  created_at: string;
  instructor_id: string;
  background: string;
  student_count: number;
  quiz_count: number;
  draft_count: number;
  co_instructor_count: number;
};

type ClassesData = {
  classes: InstructorClass[];
  invites: PendingClassInvite[] | null;
  userId: string;
};

export default function InstructorClassesPage() {
  const [searchParams] = useSearchParams();
  const deleted = searchParams.get("deleted");
  const storageCleanup = searchParams.get("storageCleanup");
  const { session } = useSession();
  const locale = session?.locale === "ar" ? "ar" : "en";
  const t = createTranslator(locale);
  const { data, loading, error, reload } = usePageData<ClassesData>("/api/instructor/classes");

  if (loading) return <PageLoading />;
  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center">
        <p className="font-semibold text-destructive">{error ?? "Could not load your classes."}</p>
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
  const invites = data.invites ?? [];
  const totalStudents = classes.reduce((sum, classItem) => sum + (classItem.student_count ?? 0), 0);
  const totalQuizzes = classes.reduce((sum, classItem) => sum + (classItem.quiz_count ?? 0), 0);

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      {deleted === "1" ? (
        <UpdateNotice
          queryParam="deleted"
          message="The class and its related records were deleted."
        />
      ) : null}
      {storageCleanup === "1" ? (
        <UpdateNotice
          queryParam="storageCleanup"
          message="The class was deleted, but some unused question images could not be removed from storage."
          variant="error"
        />
      ) : null}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display-title text-[2.2rem] sm:text-[2.75rem]">
            {t("classes.yourClasses")}
          </h1>
          <p className="mt-3 max-w-xl text-[0.98rem] leading-7 text-muted-foreground">
            {t("classes.yourClassesBody")}
          </p>
        </div>
        <ClassCreateDialog />
      </div>

      {classes.length ? (
        <dl className="flex flex-wrap items-center gap-x-8 gap-y-3 border-y border-border py-4">
          <div className="flex items-baseline gap-2.5">
            <dt className="order-2 text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
              Classes
            </dt>
            <dd className="text-2xl font-semibold tracking-tight">
              <Odometer value={classes.length} durationMs={560} />
            </dd>
          </div>
          <div className="flex items-baseline gap-2.5">
            <dt className="order-2 text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
              Students
            </dt>
            <dd className="text-2xl font-semibold tracking-tight">
              <Odometer value={totalStudents} durationMs={560} />
            </dd>
          </div>
          <div className="flex items-baseline gap-2.5">
            <dt className="order-2 text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
              Published quizzes
            </dt>
            <dd className="text-2xl font-semibold tracking-tight">
              <Odometer value={totalQuizzes} durationMs={560} />
            </dd>
          </div>
        </dl>
      ) : null}

      {invites.length ? (
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <MailPlus className="size-4 text-primary" aria-hidden="true" />
            Pending class invitations
          </div>
          <ClassInviteList invites={invites} />
        </section>
      ) : null}

      {classes.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {classes.map((classItem) => {
            const isOwner = classItem.instructor_id === data.userId;
            return (
              <Card
                key={classItem.id}
                className="group flex h-full flex-col [--card-spacing:0px] transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/45 hover:shadow-[var(--shadow-lift)] motion-reduce:transition-none"
              >
                <ClassCardBanner
                  name={classItem.name}
                  eyebrow={isOwner ? "Class you own" : "Co-instructor class"}
                  background={classItem.background}
                  icon={<BookOpen className="size-5" aria-hidden="true" />}
                />
                <CardContent className="flex flex-1 flex-col p-0">
                  <dl className="grid grid-cols-2 divide-x divide-border border-b border-border">
                    <div className="px-5 py-3.5">
                      <dt className="text-xs font-medium text-muted-foreground">
                        Students
                      </dt>
                      <dd className="mt-1 text-2xl font-semibold tracking-tight">
                        <Odometer value={classItem.student_count} durationMs={560} />
                      </dd>
                    </div>
                    <div className="px-5 py-3.5">
                      <dt className="text-xs font-medium text-muted-foreground">
                        Published quizzes
                      </dt>
                      <dd className="mt-1 text-2xl font-semibold tracking-tight">
                        <Odometer value={classItem.quiz_count} durationMs={560} />
                      </dd>
                    </div>
                  </dl>

                  <div className="flex flex-1 flex-col gap-4 p-5">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>
                        Created <LocalDateTime value={classItem.created_at} mode="date" />
                      </span>
                      {classItem.draft_count > 0 ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {classItem.draft_count}{" "}
                            {classItem.draft_count === 1 ? "draft" : "drafts"}
                          </span>
                        </>
                      ) : null}
                    </div>

                    <div className="mt-auto space-y-2.5">
                      <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/40 py-1.5 pe-1.5 ps-3.5">
                        <div className="min-w-0">
                          <span className="block text-[0.65rem] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                            Class code
                          </span>
                          <span className="block truncate text-sm font-semibold tracking-[0.14em] tabular-nums">
                            {classItem.join_code}
                          </span>
                        </div>
                        <CopyButton
                          value={classItem.join_code}
                          label={t("classes.copyCode")}
                          className="shrink-0"
                        />
                      </div>
                      <Link
                        href={`/instructor/classes/${classItem.id}`}
                        className={buttonVariants({
                          className: "h-11 w-full gap-2",
                        })}
                      >
                        {t("classes.viewClass")}
                        <ArrowUpRight className="size-4" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center px-6 py-10 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground">
              <GraduationCap className="size-5" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-semibold">{t("classes.firstClass")}</h2>
            <p className="mt-1 max-w-md text-sm leading-6 text-muted-foreground">
              {t("classes.firstClassBody")}
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
