import { Navigate } from "react-router-dom";

export default function UpdatePasswordPage() {
  return <Navigate to="/forgot-password?error=recovery-link" replace />;
}
