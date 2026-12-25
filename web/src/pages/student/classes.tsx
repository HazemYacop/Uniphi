import { useSearchParams } from "react-router-dom";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ArrowUpRightIcon, BookIcon, ListIcon, UsersIcon } from "@/components/ui/icons";
import UpdateNotice from "@/components/dashboard/update-notice";
import JoinClassDialog from "@/components/dashboard/join-class-dialog";
import LocalDateTime from "@/components/ui/local-date-time";
import ClassCardBanner from "@/components/classes/class-card-banner";
import { createTranslator, getLocaleSync } from "@/lib/i18n";
import Odometer from "@/components/ui/odometer";
import { usePageData } from "@/lib/use-page-data";
import { PageLoading } from "@/components/layout/loading";

type StudentClassRow = {
  id: string;
  name: string;
  background: string | null;
  join_code: string;
  student_count: number;
  quiz_count: number;
  joined_at: string;
  instructor_name: string;
  instructor_id: string;
  created_at: string;
};

export default function StudentClassesPage() {
  const [searchParams] = useSearchParams();
  const { data, loading, error, reload } = usePageData<{ classes: StudentClassRow[] }>(
    "/api/student/classes"
  );
  const locale = getLocaleSync();
  const t = createTranslator(locale);
  const joined = searchParams.get("joined");
  const left = searchParams.get("left");
  const join = searchParams.get("join");

  const invitationCode = join ?? "";
  const initialCode = /^[A-Z0-9]{6}$/i.test(invitationCode) ? invitationCode.toUpperCase() : "";

  if (loading) return <PageLoading />;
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
  const classes = data?.classes ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-7">
      {joined === "1" ? (
        <UpdateNotice
          queryParam="joined"
          message="You're enrolled in this class. Your class list is up to date."
        />
      ) : null}
      {left === "1" ? (
        <UpdateNotice
          queryParam="left"
          message="You left the class. Your other class enrollments are unchanged."
        />
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display-title text-[2.2rem] sm:text-[2.75rem]">{t("classes.myClasses")}</h1>
          <p className="mt-3 max-w-xl text-[0.98rem] leading-7 text-muted-foreground">
            {t("classes.myClassesBody")}
          </p>
        </div>
        <JoinClassDialog initialCode={initialCode} openOnMount={Boolean(join)} />
      </div>

      {classes.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {classes.map((classItem) => (
            <Card
              key={classItem.id}
              className="premium-card group flex h-full flex-col [--card-spacing:0px] transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-[var(--shadow-lift)] motion-reduce:transition-none"
            >
              <ClassCardBanner
                name={classItem.name}
                eyebrow="Class"
                background={classItem.background}
                icon={<BookIcon className="size-5" aria-hidden="true" />}
              />
              <CardContent className="flex flex-1 flex-col p-0">
                <dl className="grid grid-cols-2 divide-x divide-border border-b border-border">
                  <div className="min-w-0 px-5 py-3.5">
                    <dt className="text-xs font-medium text-muted-foreground">
                      {t("classes.instructor")}
                    </dt>
                    <dd className="mt-1 truncate text-sm font-semibold">
                      {classItem.instructor_name || "Instructor"}
                    </dd>
                  </div>
                  <div className="min-w-0 px-5 py-3.5">
                    <dt className="text-xs font-medium text-muted-foreground">
                      {t("classes.joined")}
                    </dt>
                    <dd className="mt-1 truncate text-sm font-semibold">
                      {classItem.joined_at ? (
                        <LocalDateTime value={classItem.joined_at} mode="date" />
                      ) : (
                        "Unavailable"
                      )}
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-1 flex-col gap-4 p-5">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl border border-border/80 bg-muted/35 px-3.5 py-3">
                      <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                        <UsersIcon className="size-3.5 text-primary" aria-hidden="true" />
                        Students
                      </span>
                      <span className="mt-1.5 block text-2xl font-semibold tracking-tight">
                        <Odometer value={Number(classItem.student_count ?? 0)} durationMs={560} />
                      </span>
                    </div>
                    <div className="rounded-xl border border-border/80 bg-muted/35 px-3.5 py-3">
                      <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                        <ListIcon className="size-3.5 text-primary" aria-hidden="true" />
                        Quizzes
                      </span>
                      <span className="mt-1.5 block text-2xl font-semibold tracking-tight">
                        <Odometer value={Number(classItem.quiz_count ?? 0)} durationMs={560} />
                      </span>
                    </div>
                  </div>
                  <Link
                    href={`/student/classes/${classItem.id}`}
                    className={buttonVariants({ className: "mt-auto h-11 w-full gap-2" })}
                  >
                    {t("classes.openClass")}
                    <ArrowUpRightIcon className="size-4" aria-hidden="true" />
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center px-6 py-10 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground">
              <BookIcon className="size-5" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-semibold">{t("classes.noClasses")}</h2>
            <p className="mt-1 max-w-md text-sm leading-6 text-muted-foreground">
              {t("classes.noClassesBody")}
            </p>
            <Link href="/student/classes?join=1" className={buttonVariants({ className: "mt-5 h-10" })}>
              {t("classes.enterCode")}
            </Link>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
