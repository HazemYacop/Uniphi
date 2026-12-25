import { Navigate, useParams } from "react-router-dom";
import { PageLoading } from "@/components/layout/loading";
import { useSession } from "@/lib/session";

export default function JoinLinkPage() {
  const { code } = useParams();
  const { session, loading } = useSession();

  if (loading) return <PageLoading />;
  const safeCode = code ?? "";
  if (!session?.authenticated) {
    return (
      <Navigate to={`/login?next=${encodeURIComponent(`/join/${safeCode}`)}`} replace />
    );
  }
  if (session.profile?.role === "instructor") {
    return <Navigate to="/instructor" replace />;
  }
  if (session.profileComplete === false) {
    return (
      <Navigate
        to={`/student/profile?next=${encodeURIComponent(`/join/${safeCode}`)}`}
        replace
      />
    );
  }
  return <Navigate to={`/student/classes?join=${encodeURIComponent(safeCode)}`} replace />;
}
