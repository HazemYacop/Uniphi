import Link from "next/link";
import {
  CheckCircle2,
  ChevronRight,
  Clock3,
  MessageSquareWarning,
} from "@/components/ui/icons";
import { Card, CardContent } from "@/components/ui/card";
import NewComplaintDialog from "@/components/complaints/new-complaint-dialog";
import LocalDateTime from "@/components/ui/local-date-time";
import { createTranslator, getLocaleSync } from "@/lib/i18n";
import { PageLoading } from "@/components/layout/loading";
import { usePageData } from "@/lib/use-page-data";
import type { ComplaintQuizOption, StudentComplaint } from "@/lib/complaints";

type ComplaintQuizRow = {
  id: string;
  title: string;
  class_id: string;
  class_name: string;
};

type ComplaintsData = {
  quizzes: ComplaintQuizRow[];
  complaints: StudentComplaint[];
};

export default function StudentComplaintsPage() {
  const { data, loading, error, reload } = usePageData<ComplaintsData>("/api/student/complaints");
  const locale = getLocaleSync();
  const t = createTranslator(locale);

  if (loading) return <PageLoading />;
  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center">
        <p className="font-semibold text-destructive">{error ?? "Could not load complaints."}</p>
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

  const quizzes: ComplaintQuizOption[] = (data.quizzes ?? []).map((quiz) => ({
    quiz_id: quiz.id,
    quiz_title: quiz.title,
    class_id: quiz.class_id,
    class_name: quiz.class_name,
    attempt_id: null,
  }));
  const complaints = data.complaints ?? [];

  return (
    <div className="mx-auto max-w-4xl space-y-7">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="display-title text-[2.2rem] sm:text-[2.75rem]">{t("complaints.title")}</h1>
          <p className="mt-3 max-w-xl text-[0.98rem] leading-7 text-muted-foreground">
            {t("complaints.studentSubtitle")}
          </p>
        </div>
        <NewComplaintDialog quizzes={quizzes} locale={locale} />
      </header>

      {!quizzes.length ? (
        <p className="text-sm text-muted-foreground">{t("complaints.noQuizzesHint")}</p>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">{t("complaints.yourComplaints")}</h2>
        {complaints.length ? (
          <ul className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
            {complaints.map((complaint, index) => {
              const closed = complaint.status === "closed";
              const messageCountLabel =
                complaint.message_count === 1
                  ? t("complaints.messageOne")
                  : t("complaints.messageMany", { count: complaint.message_count });
              return (
                <li key={complaint.id} className={index !== 0 ? "border-t border-border" : undefined}>
                  <Link
                    href={`/student/complaints/${complaint.id}`}
                    className="group flex items-center gap-3.5 px-4 py-4 transition-colors hover:bg-muted/50 sm:px-5"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                      <MessageSquareWarning className="size-5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-semibold">{complaint.quiz_title}</span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[0.65rem] font-semibold ${
                            closed
                              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                              : "border-primary/30 bg-primary/10 text-primary"
                          }`}
                        >
                          {closed ? (
                            <CheckCircle2 className="size-3" aria-hidden="true" />
                          ) : (
                            <Clock3 className="size-3" aria-hidden="true" />
                          )}
                          {closed ? t("complaints.closed") : t("complaints.open")}
                        </span>
                      </span>
                      <span className="mt-0.5 block truncate text-sm text-muted-foreground">
                        {complaint.class_name} ·{" "}
                        {complaint.last_sender_role === "instructor"
                          ? `${t("complaints.instructor")}: `
                          : `${t("complaints.you")}: `}
                        {complaint.last_message}
                      </span>
                      <span className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <LocalDateTime value={complaint.last_message_at} />
                        <span aria-hidden="true">·</span>
                        {messageCountLabel}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {complaint.unread_count > 0 ? (
                        <span
                          className="grid min-w-6 place-items-center rounded-full bg-primary px-1.5 py-0.5 text-xs font-bold tabular-nums text-primary-foreground"
                          aria-label={t("complaints.unreadUpdates", {
                            count: complaint.unread_count,
                          })}
                        >
                          {complaint.unread_count > 99 ? "99+" : complaint.unread_count}
                        </span>
                      ) : null}
                      <ChevronRight
                        className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
                        aria-hidden="true"
                      />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center px-6 py-10 text-center">
              <span className="grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground">
                <MessageSquareWarning className="size-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 font-semibold">{t("complaints.noComplaints")}</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {t("complaints.noComplaintsBody")}
              </p>
            </CardContent>
          </Card>
        )}
      </section>
    </div>
  );
}
