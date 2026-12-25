import { Suspense } from "react";
import { Navigate } from "react-router-dom";
import SignupForm from "./signup-form";
import AuthFormSkeleton from "@/components/auth/auth-form-skeleton";
import { DEV_MODE } from "@/lib/api";

export default function SignupPage() {
  if (DEV_MODE) {
    return <Navigate to="/login" replace />;
  }
  return (
    <Suspense fallback={<AuthFormSkeleton />}>
      <SignupForm />
    </Suspense>
  );
}
