import Link from "next/link";
import { useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  CalendarDays,
  LockKeyhole,
  Settings,
  Users,
} from "@/components/ui/icons";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import CopyButton from "@/components/dashboard/copy-button";
import UpdateNotice from "@/components/dashboard/update-notice";
import RosterSearch from "@/components/dashboard/roster-search";
import PaginationControls from "@/components/dashboard/pagination-controls";
import RemoveStudentButton from "@/components/dashboard/remove-student-button";
import ClassBackdrop from "@/components/classes/class-backdrop";
import LocalDateTime from "@/components/ui/local-date-time";
import NotFound from "@/components/layout/not-found";
import { PageLoading } from "@/components/layout/loading";
import { usePageData } from "@/lib/use-page-data";

type Enrollment = {
  student_id: string;
  joined_at: string;
  extra_info: Record<string, unknown>;
  full_name: string | null;
  student_identifier: string | null;
  email: string | null;
};

type ClassDetailData = {
  class: {
    id: string;
    name: string;
    join_code: string;
    created_at: string;
    instructor_id: string;
    background: string;
  };
  requirements: {
    fields?: string[];
    fieldDefs?: Array<{ label: string; type: string }>;
    emailDomains: string[];
    studentIdMin: number | null;
    studentIdMax: number | null;
  };
  enrollments: Enrollment[];
  totalStudents: number;
  totalEnrolled: number;
  currentPage: number;
  totalPages: number;
  search: string;
  pageSize: number;
};

export default function InstructorClassDetailPage() {
  const { classId } = useParams();
  const [searchParams] = useSearchParams();
  const created = searchParams.get("created");
  const page = searchParams.get("page") ?? "1";
  const q = searchParams.get("q") ?? searchParams.get("search") ?? "";
  const query = new URLSearchParams({ page, q }).toString();
  const { data, loading, error, reload } = usePageData<ClassDetailData>(
    classId ? `/api/instructor/classes/${classId}?${query}` : null
  );

  if (error === "not_found") return <NotFound />;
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

  const {
    class: classInfo,
    requirements,
    enrollments,
    totalStudents,
    totalEnrolled,
    totalPages,
    currentPage,
    search,
    pageSize,
  } = data;
  const joinLink = `/join/${classInfo.join_code}`;
  const fieldCount = requirements?.fieldDefs?.length ?? requirements?.fields?.length ?? 0;

  const requirementSummary = [
    fieldCount
      ? `${fieldCount} extra detail${fieldCount === 1 ? "" : "s"}`
      : null,
    requirements?.emailDomains?.length
      ? `email @${requirements.emailDomains.join(", @")}`
      : null,
    requirements?.studentIdMin !== null || requirements?.studentIdMax !== null
      ? `student ID ${requirements.studentIdMin ?? "—"} to ${requirements.studentIdMax ?? "—"}`
      : null,
  ].filter(Boolean);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {created === "1" ? (
        <UpdateNotice
          queryParam="created"
          message="Class created successfully. Share its code or join link with students."
        />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/instructor/classes"
          className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
          Your classes
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/instructor/classes/${classInfo.id}/settings`}
            aria-label="Class settings"
            title="Class settings"
            className={buttonVariants({ className: "h-10 gap-2" })}
          >
            <Settings className="size-4" aria-hidden="true" />
            Class settings
          </Link>
        </div>
      </div>

      <header className="relative isolate overflow-hidden rounded-3xl p-6 text-white sm:p-8">
        <ClassBackdrop background={classInfo.background} />
        <div className="relative z-10">
          <h1 className="display-title break-words text-[2.1rem] text-white sm:text-[2.7rem]">
            {classInfo.name}
          </h1>
          <p className="mt-3 max-w-lg text-[0.95rem] leading-7 text-white/75">
            Share the code, watch who joins, and keep the roster tidy.
          </p>
        </div>

        <dl className="relative z-10 mt-9 grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3">
          <div>
            <dt className="flex items-center gap-1.5 text-xs font-medium text-white/65">
              <Users className="size-3.5" aria-hidden="true" />
              Students
            </dt>
            <dd className="mt-1.5 text-2xl font-semibold tabular-nums text-white">
              {totalEnrolled}
            </dd>
          </div>
          <div>
            <dt className="flex items-center gap-1.5 text-xs font-medium text-white/65">
              <CalendarDays className="size-3.5" aria-hidden="true" />
              Created
            </dt>
            <dd className="mt-1.5 text-base font-semibold text-white">
              <LocalDateTime value={classInfo.created_at} mode="date" />
            </dd>
          </div>
          <div>
            <dt className="flex items-center gap-1.5 text-xs font-medium text-white/65">
              <LockKeyhole className="size-3.5" aria-hidden="true" />
              Join requirements
            </dt>
            <dd className="mt-1.5 text-sm font-medium leading-6 text-white">
              {requirementSummary.length
                ? requirementSummary.join(" · ")
                : "Any student with the code"}
            </dd>
          </div>
        </dl>
      </header>

      <section className="grid gap-3 sm:grid-cols-2">
        <Card>
          <CardContent className="flex items-center justify-between gap-4 p-5">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Class code
              </p>
              <p className="mt-1 font-mono text-xl font-semibold tracking-[0.2em]">
                {classInfo.join_code}
              </p>
            </div>
            <CopyButton value={classInfo.join_code} label="Copy code" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between gap-4 p-5">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Join link
              </p>
              <Link
                href={joinLink}
                title={joinLink}
                className="mt-1 block truncate font-medium text-primary underline-offset-4 hover:underline"
              >
                {joinLink}
              </Link>
            </div>
            <CopyButton value={joinLink} label="Copy join link" />
          </CardContent>
        </Card>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="display-title text-[1.65rem]">Class roster</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">
              {search ? `${totalStudents} of ${totalEnrolled}` : totalEnrolled}{" "}
              {(search ? totalStudents : totalEnrolled) === 1 ? "student" : "students"}
            </p>
          </div>
          <RosterSearch
            basePath={`/instructor/classes/${classInfo.id}`}
            value={search}
            placeholder="Name, student ID, or email"
            label="Search the class roster"
            clearLabel="Clear search"
          />
        </div>

        {enrollments.length ? (
          <Card>
            <div className="divide-y">
              {enrollments.map((enrollment) => {
                const name = enrollment.full_name?.trim() || "Student";
                const extra = Object.entries(enrollment.extra_info ?? {}).filter(
                  ([, value]) => Boolean(value)
                );
                return (
                  <div
                    key={enrollment.student_id}
                    className="flex flex-wrap items-start justify-between gap-3 px-4 py-4 sm:px-5"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                        {name.slice(0, 1).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="font-medium">{name}</p>
                        <p className="truncate text-sm text-muted-foreground">
                          ID: {enrollment.student_identifier || "Not provided"}
                          {enrollment.email ? ` · ${enrollment.email}` : ""}
                        </p>
                        {extra.length ? (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                            {extra.map(([label, value]) => (
                              <span
                                key={label}
                                className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground"
                              >
                                {label}: {String(value)}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm text-muted-foreground">
                        Joined <LocalDateTime value={enrollment.joined_at} mode="date" />
                      </span>
                      <RemoveStudentButton
                        classId={classInfo.id}
                        studentId={enrollment.student_id}
                        studentName={name}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        ) : (
          <Card>
            <CardContent className="py-8 text-muted-foreground">
              {search
                ? "No students match this search."
                : "Students who join with this code will appear here."}
            </CardContent>
          </Card>
        )}

        {totalStudents ? (
          <>
            <PaginationControls
              basePath={`/instructor/classes/${classInfo.id}`}
              currentPage={currentPage}
              totalPages={totalPages}
              query={search}
              paramName="q"
            />
            <p className="text-center text-sm text-muted-foreground">
              Showing {(currentPage - 1) * pageSize + 1}–
              {Math.min(currentPage * pageSize, totalStudents)} of {totalStudents} students
            </p>
          </>
        ) : null}
      </section>
    </div>
  );
}
