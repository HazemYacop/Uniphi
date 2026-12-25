import { Navigate } from "react-router-dom";

export default function StudentJoinClassPage() {
  return <Navigate to="/student/classes?join=1" replace />;
}
