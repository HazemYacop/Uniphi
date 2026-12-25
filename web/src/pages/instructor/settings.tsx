import SettingsView from "@/components/settings/settings-view";
import { PageLoading } from "@/components/layout/loading";
import { usePageData } from "@/lib/use-page-data";
import type { NotificationPreferences } from "@/lib/notifications";

type SettingsData = {
  role: "student" | "instructor";
  userEmail: string;
  preferences: NotificationPreferences;
};

export default function InstructorSettingsPage() {
  const { data, loading, error, reload } = usePageData<SettingsData>("/api/instructor/settings");

  if (loading) return <PageLoading />;
  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center">
        <p className="font-semibold text-destructive">{error ?? "Could not load settings."}</p>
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
    <SettingsView
      role="instructor"
      userEmail={data.userEmail ?? ""}
      preferences={data.preferences}
    />
  );
}
