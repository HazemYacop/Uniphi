import { Suspense, useState, type FormEvent } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Loader2 } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import Select from "@/components/ui/select";
import AuthFormSkeleton from "@/components/auth/auth-form-skeleton";
import LoginForm from "./login-form";
import { DEV_MODE, setDevUser } from "@/lib/api";
import { useSession } from "@/lib/session";
import { getSafeNextPath } from "@/lib/utils";

const ROLE_OPTIONS = [
  { value: "student", label: "Student" },
  { value: "instructor", label: "Instructor" },
];

function DevSignIn() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const next = getSafeNextPath(searchParams.get("next"));
  const [role, setRole] = useState<"student" | "instructor">("student");
  const [name, setName] = useState("Dev Student");
  const [email, setEmail] = useState("student@uniphi.local");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = role === "instructor" ? "dev-instructor" : "dev-student";
    try {
      window.localStorage.removeItem("uniphi_dev_signed_out");
    } catch {
      // Ignore storage errors.
    }
    setDevUser({
      id,
      email: email.trim() || `${id}@uniphi.local`,
      name: name.trim() || (role === "instructor" ? "Dev Instructor" : "Dev Student"),
      role,
    });
    window.location.assign(next ?? (role === "instructor" ? "/instructor" : "/student"));
  }

  return (
    <Card className="border-border/80 shadow-xl shadow-black/[0.04]">
      <CardHeader>
        <CardTitle className="text-2xl">Dev sign in</CardTitle>
        <CardDescription>
          Clerk is not configured in this build. Sign in with a local development profile. The Go
          server must run with UNIPHI_DEV_AUTH=1.
        </CardDescription>
      </CardHeader>
      <form onSubmit={handleSubmit}>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="dev-role">Role</Label>
            <Select
              id="dev-role"
              value={role}
              onChange={(value) => {
                const nextRole = value === "instructor" ? "instructor" : "student";
                setRole(nextRole);
                setName(nextRole === "instructor" ? "Dev Instructor" : "Dev Student");
                setEmail(nextRole === "instructor" ? "instructor@uniphi.local" : "student@uniphi.local");
              }}
              options={ROLE_OPTIONS}
              ariaLabel="Development role"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dev-name">Name</Label>
            <Input
              id="dev-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="h-11"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dev-email">Email</Label>
            <Input
              id="dev-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="h-11"
            />
          </div>
          <Button type="submit" className="h-11 w-full">
            Continue as {role}
          </Button>
        </CardContent>
      </form>
    </Card>
  );
}

export default function LoginPage() {
  const { session, loading } = useSession();
  const [searchParams] = useSearchParams();

  if (DEV_MODE) {
    return <DevSignIn />;
  }

  if (!loading && session?.authenticated) {
    const next = getSafeNextPath(searchParams.get("next"));
    const allowed = next && !["/login", "/signup"].includes(next) ? next : null;
    const base = session.dashboardPath ?? (session.profile?.role === "instructor" ? "/instructor" : "/student");
    return <Navigate to={allowed ?? (session.profileComplete ? base : `${base}/profile`)} replace />;
  }

  return (
    <Suspense fallback={<AuthFormSkeleton />}>
      <LoginForm />
    </Suspense>
  );
}

export function LoginLoader() {
  return <Loader2 className="size-4 animate-spin" />;
}
