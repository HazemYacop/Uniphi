import { Navigate } from "react-router-dom";

/** The Phi leaderboard belongs to students only. */
export default function InstructorLeaderboardPage() {
  return <Navigate to="/instructor" replace />;
}
