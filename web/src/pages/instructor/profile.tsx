import { useSearchParams } from "react-router-dom";
import ProfileForm from "@/components/dashboard/profile-form";
import { PageLoading } from "@/components/layout/loading";
import { usePageData } from "@/lib/use-page-data";
import { getSafeNextPath } from "@/lib/utils";

type ProfileData = {
  role: "student" | "instructor";
  fullName: string;
  studentId: string;
  userId: string;
  userEmail: string;
  initialAvatarPath: string | null;
  initialAvatarUrl: string | null;
  profileComplete: boolean;
};

export default function InstructorProfilePage() {
  const [searchParams] = useSearchParams();
  const { data, loading, error, reload } = usePageData<ProfileData>("/api/instructor/profile");

  if (loading) return <PageLoading />;
  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center">
        <p className="font-semibold text-destructive">{error ?? "Could not load your profile."}</p>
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

  return (
    <ProfileForm
      role="instructor"
      initialFullName={data.fullName ?? ""}
      initialStudentId={data.studentId ?? ""}
      userId={data.userId}
      userEmail={data.userEmail ?? ""}
      initialAvatarPath={data.initialAvatarPath ?? null}
      initialAvatarUrl={data.initialAvatarUrl ?? null}
      profileComplete={Boolean(data.profileComplete)}
      returnTo={getSafeNextPath(searchParams.get("next")) ?? undefined}
    />
  );
}
