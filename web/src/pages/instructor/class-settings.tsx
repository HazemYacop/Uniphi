import Link from "next/link";
import { Navigate, useParams } from "react-router-dom";
import { ArrowLeft } from "@/components/ui/icons";
import ClassInstructorManagement, {
  type ClassInstructor,
  type PendingClassInstructorInvite,
} from "@/components/dashboard/class-instructor-management";
import ClassBackgroundForm from "@/components/dashboard/class-background-form";
import ClassSettingsForm from "@/components/dashboard/class-settings-form";
import ClassDeleteCard from "@/components/dashboard/class-delete-card";
import ClassRequirementsForm from "@/components/dashboard/class-requirements-form";
import { normalizeClassRequirements } from "@/lib/class-requirements";
import NotFound from "@/components/layout/not-found";
import { PageLoading } from "@/components/layout/loading";
import { usePageData } from "@/lib/use-page-data";

type ClassSettingsData = {
  class: { id: string; name: string; instructor_id: string; background: string };
  isOwner: boolean;
  requirements: {
    fieldDefs: Array<{ label: string; type: "text" | "number" | "email" }>;
    emailDomains: string[];
    studentIdMin: number | null;
    studentIdMax: number | null;
  };
  instructors: ClassInstructor[];
  pendingInvites: PendingClassInstructorInvite[];
  userId: string;
};

export default function InstructorClassSettingsPage() {
  const { classId } = useParams();
  const { data, loading, error, reload } = usePageData<ClassSettingsData>(
    classId ? `/api/instructor/classes/${classId}/settings` : null
  );

  if (error === "not_found") return <NotFound />;
  if (error === "You cannot manage this class.") {
    return <Navigate to={`/instructor/classes/${classId}`} replace />;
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

  const requirements = normalizeClassRequirements({
    required_fields: data.requirements?.fieldDefs ?? [],
    allowed_email_domains: data.requirements?.emailDomains ?? [],
    student_id_min: data.requirements?.studentIdMin ?? null,
    student_id_max: data.requirements?.studentIdMax ?? null,
  });

  return (
    <div className="mx-auto max-w-4xl space-y-7">
      <header>
        <Link
          href={`/instructor/classes/${classId}`}
          className="inline-flex items-center gap-2 text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
          Back to class
        </Link>
        <h1 className="display-title mt-4 text-[2.2rem] sm:text-[2.75rem]">
          {data.class.name} settings
        </h1>
        <p className="mt-3 max-w-xl text-[0.98rem] leading-7 text-muted-foreground">
          Update class details, manage instructor admins, or delete this class.
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-2 lg:items-stretch">
        <ClassSettingsForm classId={data.class.id} className={data.class.name} />
        <ClassInstructorManagement
          classId={data.class.id}
          currentUserId={data.userId}
          instructors={data.instructors ?? []}
          pendingInvites={data.pendingInvites ?? []}
        />
      </div>
      <ClassBackgroundForm
        classId={data.class.id}
        initialBackground={data.class.background ?? "emerald"}
      />
      <ClassRequirementsForm
        classId={data.class.id}
        initialFields={requirements.fieldDefs}
        initialDomains={requirements.emailDomains}
        initialMin={requirements.studentIdMin}
        initialMax={requirements.studentIdMax}
      />
      {data.isOwner ? <ClassDeleteCard classId={data.class.id} className={data.class.name} /> : null}
    </div>
  );
}
