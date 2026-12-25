import Link from "next/link";
import Image from "next/image";
import { useParams } from "react-router-dom";
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  ClipboardList,
  Mail,
  ShieldCheck,
  Users,
} from "@/components/ui/icons";
import { createTranslator, getLocaleSync } from "@/lib/i18n";
import LeaveClassButton from "@/components/dashboard/leave-class-button";
import CopyButton from "@/components/dashboard/copy-button";
import ClassBackdrop from "@/components/classes/class-backdrop";
import InstructorAvatarFan from "@/components/classes/instructor-avatar-fan";
import LocalDateTime from "@/components/ui/local-date-time";
import NotFound from "@/components/layout/not-found";
import { PageLoading } from "@/components/layout/loading";
import { usePageData } from "@/lib/use-page-data";

type ClassInstructor = {
  id: string;
  name: string | null;
  email: string | null;
  is_owner: boolean;
  avatarUrl?: string | null;
};

type ClassDetails = {
  id: string;
  name: string;
  join_code: string;
  student_count: number;
  quiz_count: number;
  created_at?: string | null;
  joined_at?: string | null;
  background?: string | null;
  instructors: ClassInstructor[];
};

export default function StudentClassDetailPage() {
  const { classId } = useParams();
  const { data: details, loading, error, reload } = usePageData<ClassDetails>(
    classId ? `/api/student/classes/${classId}` : null
  );
  const locale = getLocaleSync();
  const t = createTranslator(locale);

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
  if (loading || !details) return <PageLoading />;

  const numberFormat = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en");
  const instructors = details.instructors ?? [];
  const meta = [
    {
      icon: Users,
      label: t("classDetails.students"),
      value: numberFormat.format(details.student_count ?? 0),
    },
    {
      icon: ClipboardList,
      label: t("classDetails.quizzes"),
      value: numberFormat.format(details.quiz_count ?? 0),
    },
    {
      icon: CalendarDays,
      label: t("classDetails.created"),
      value: details.created_at ? (
        <LocalDateTime value={details.created_at} mode="date" locale={locale} />
      ) : (
        "—"
      ),
    },
    {
      icon: BookOpen,
      label: t("classDetails.joined"),
      value: details.joined_at ? (
        <LocalDateTime value={details.joined_at} mode="date" locale={locale} />
      ) : (
        "—"
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <Link
        href="/student/classes"
        className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
        {t("nav.classes")}
      </Link>

      <header className="relative isolate overflow-hidden rounded-[1.6rem] p-6 text-white shadow-[var(--shadow-card)] sm:p-9">
        <ClassBackdrop background={details.background} />
        <div className="relative z-10 flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="display-title break-words text-[2.1rem] text-white sm:text-[2.7rem]">
              {details.name}
            </h1>
          </div>
          <InstructorAvatarFan
            instructors={instructors.slice(0, 5)}
            label={t("classDetails.instructors")}
          />
        </div>

        <dl className="relative z-10 mt-9 grid grid-cols-2 gap-x-5 gap-y-6 sm:grid-cols-4">
          {meta.map((item) => (
            <div key={item.label}>
              <dt className="flex items-center gap-1.5 text-xs font-medium text-white/65">
                <item.icon className="size-3.5" aria-hidden="true" />
                {item.label}
              </dt>
              <dd className="mt-1.5 text-base font-semibold tabular-nums text-white">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
        <div className="relative z-10 mt-8 flex flex-wrap items-center gap-3">
          <CopyButton value={details.join_code} label={t("classes.copyClassCode")} className="h-11" />
          <LeaveClassButton classId={details.id} />
        </div>
      </header>

      <section className="space-y-4">
        <div className="section-head">
          <h2>{t("classDetails.instructors")}</h2>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {instructors.map((instructor) => (
            <li
              key={instructor.id}
              className="flex min-w-0 max-w-full items-center gap-3 overflow-hidden rounded-2xl border border-border bg-card p-4"
            >
              <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-primary/10 text-sm font-semibold text-primary">
                {instructor.avatarUrl ? (
                  <Image
                    src={instructor.avatarUrl}
                    alt=""
                    width={48}
                    height={48}
                    unoptimized
                    className="size-full object-cover"
                  />
                ) : (
                  (instructor.name ?? instructor.email ?? "I").slice(0, 1).toUpperCase()
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">
                  {instructor.name?.trim() || t("classDetails.instructor")}
                </p>
                {instructor.email ? (
                  <p className="flex w-full min-w-0 items-center gap-1.5 overflow-hidden text-sm text-muted-foreground">
                    <Mail className="size-3.5 shrink-0" aria-hidden="true" />
                    <a
                      href={`mailto:${instructor.email}`}
                      dir="ltr"
                      title={instructor.email}
                      className="block min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap underline-offset-4 transition-colors hover:text-foreground hover:underline"
                    >
                      {instructor.email}
                    </a>
                  </p>
                ) : null}
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-medium whitespace-nowrap">
                <ShieldCheck className="size-3.5" aria-hidden="true" />
                {instructor.is_owner ? t("classDetails.owner") : t("classDetails.coInstructor")}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
