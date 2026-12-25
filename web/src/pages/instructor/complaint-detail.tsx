import Link from "next/link";
import { useParams } from "react-router-dom";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock3,
  Hash,
  MessageSquareWarning,
  UserRound,
} from "@/components/ui/icons";
import ComplaintChat from "@/components/complaints/complaint-chat";
import LocalDateTime from "@/components/ui/local-date-time";
import { createTranslator, getLocaleSync } from "@/lib/i18n";
import NotFound from "@/components/layout/not-found";
import { PageLoading } from "@/components/layout/loading";
import { usePageData } from "@/lib/use-page-data";
import type { ComplaintDetail } from "@/lib/complaints";

export default function InstructorComplaintDetailPage() {
  const { complaintId } = useParams();
  const { data: complaint, loading, error, reload } = usePageData<ComplaintDetail>(
    complaintId ? `/api/instructor/complaints/${complaintId}` : null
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
  if (loading || !complaint) return <PageLoading />;

  const closed = complaint.status === "closed";

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Link
        href="/instructor/complaints"
        className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
        {t("complaints.all")}
      </Link>

      <header className="rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
              <MessageSquareWarning className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h1 className="break-words text-xl font-semibold tracking-tight sm:text-2xl">
                {complaint.quiz_title}
              </h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/[0.06] px-2 py-0.5 text-xs font-semibold text-primary">
                  <BookOpen className="size-3" aria-hidden="true" />
                  {complaint.class_name}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                  <UserRound className="size-3" aria-hidden="true" />
                  {complaint.student_name}
                </span>
                {complaint.student_identifier ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/[0.06] px-2 py-0.5 text-xs font-semibold text-primary">
                    <Hash className="size-3" aria-hidden="true" />
                    {complaint.student_identifier}
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-1 text-xs">
                  <Clock3 className="size-3" aria-hidden="true" />
                  {t("complaints.opened")} <LocalDateTime value={complaint.created_at} />
                </span>
              </div>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
              closed
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "border-primary/30 bg-primary/10 text-primary"
            }`}
          >
            {closed ? (
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
            ) : (
              <Clock3 className="size-3.5" aria-hidden="true" />
            )}
            {closed ? t("complaints.closed") : t("complaints.open")}
          </span>
        </div>
      </header>

      <ComplaintChat
        complaintId={complaint.id}
        status={complaint.status}
        messages={complaint.messages ?? []}
        viewerRole="instructor"
        allowStatusToggle
        locale={locale}
      />
    </div>
  );
}
