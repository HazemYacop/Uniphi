import { Navigate } from "react-router-dom";

/** Invitations live inside the instructor classes page. */
export default function InstructorInvitationsPage() {
  return <Navigate to="/instructor/classes" replace />;
}
