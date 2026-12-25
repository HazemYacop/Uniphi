"use client";

import { Suspense, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useSignUp } from "@clerk/nextjs/legacy";
import { EyeIcon, EyeOffIcon, Loader2 } from "@/components/ui/icons";
import { getClerkErrorMessage } from "@/lib/clerk-error";
import { cn, getSafeNextPath } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import AuthFormSkeleton from "@/components/auth/auth-form-skeleton";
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
import { useToast } from "@/components/ui/toast-provider";

const ROLE_OPTIONS = [
  { value: "student", label: "Student" },
  { value: "instructor", label: "Instructor" },
];

function SignupForm() {
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const { isLoaded: signUpLoaded, signUp, setActive } = useSignUp();
  const safeNext = getSafeNextPath(searchParams.get("next"));
  const verifyEmailParam =
    searchParams.get("verify") === "1"
      ? (searchParams.get("email") ?? "").trim()
      : "";

  const initialRole =
    searchParams.get("role") === "instructor" ? "instructor" : "student";
  const [role, setRole] = useState<"student" | "instructor">(initialRole);
  const [email, setEmail] = useState(verifyEmailParam);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [stage, setStage] = useState<"form" | "verify" | "verified">(
    verifyEmailParam ? "verify" : "form"
  );
  const [verifyEmail, setVerifyEmail] = useState(verifyEmailParam);
  const [verificationCode, setVerificationCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const verifyingRef = useRef(false);

  const loginHref = safeNext
    ? `/login?next=${encodeURIComponent(safeNext)}`
    : "/login";

  const profileDestination =
    safeNext ??
    (role === "instructor" ? "/instructor/profile" : "/student/profile");

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (password.length < 15) {
      setError("Password must be at least 15 characters.");
      showToast("Password must be at least 15 characters.", "error");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      showToast("Passwords do not match.", "error");
      return;
    }

    setLoading(true);
    try {
      if (!signUpLoaded || !signUp) {
        throw new Error("Sign up is still loading. Please try again.");
      }
      const trimmedEmail = email.trim();
      const attempt = await signUp.create({
        emailAddress: trimmedEmail,
        password,
        unsafeMetadata: { role },
      });
      if (attempt.status === "complete" && attempt.createdSessionId) {
        await setActive({ session: attempt.createdSessionId });
        showToast("Your account is ready.");
        window.location.assign(profileDestination);
        return;
      }

      await attempt.prepareEmailAddressVerification({
        strategy: "email_code",
      });
      setVerifyEmail(trimmedEmail);
      setVerificationCode("");
      setStage("verify");
      showToast("Check your email for the verification code.", "info");
      setLoading(false);
      return;
    } catch (requestError) {
      const message =
        requestError instanceof TypeError &&
        requestError.message.toLowerCase().includes("fetch")
          ? "Unable to reach the authentication service. Check your connection."
          : getClerkErrorMessage(
              requestError,
              "Unable to create your account. Please try again."
            );
      setError(message);
      showToast(message, "error");
      setLoading(false);
    }
  }

  async function verifyCode(rawCode: string) {
    if (verifyingRef.current || loading) return;
    setError(null);
    const code = rawCode.trim();
    if (code.length < 4) {
      setError("Enter the verification code from your email.");
      return;
    }

    verifyingRef.current = true;
    setLoading(true);
    try {
      if (!signUpLoaded || !signUp) {
        throw new Error("Start sign up again to verify your email.");
      }
      const attempt = await signUp.attemptEmailAddressVerification({ code });
      if (attempt.status === "complete" && attempt.createdSessionId) {
        await setActive({ session: attempt.createdSessionId });
        showToast("Your account is ready.");
        window.location.assign(profileDestination);
        return;
      }

      setStage("verified");
      showToast("Email verified. Sign in to continue.", "info");
      setLoading(false);
    } catch (requestError) {
      const message = getClerkErrorMessage(
        requestError,
        "Could not verify your email. Please try again."
      );
      setError(message);
      showToast(message, "error");
      setLoading(false);
    } finally {
      verifyingRef.current = false;
    }
  }

  async function handleResend() {
    setError(null);
    setResending(true);
    try {
      if (!signUpLoaded || !signUp) {
        throw new Error("Start sign up again to get a new code.");
      }
      await signUp.prepareEmailAddressVerification({ strategy: "email_code" });
      showToast("A new verification code was sent to your email.", "info");
    } catch (requestError) {
      const message = getClerkErrorMessage(
        requestError,
        "Could not send a new verification code."
      );
      setError(message);
      showToast(message, "error");
    } finally {
      setResending(false);
    }
  }

  if (stage === "verify") {
    return (
      <Card className="border-border/80 shadow-xl shadow-black/[0.04]">
        <CardHeader>
          <CardTitle className="text-2xl">Verify your email</CardTitle>
          <CardDescription>
            We sent a verification code to{" "}
            <span className="font-medium text-foreground">{verifyEmail}</span>.
            Enter the code below to finish creating your account.
          </CardDescription>
        </CardHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void verifyCode(verificationCode);
          }}
        >
          <CardContent className="space-y-4">
            {error ? (
              <div
                role="alert"
                className="animate-update space-y-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                <p>{error}</p>
              </div>
            ) : null}
            <div className="space-y-2">
              <Label htmlFor="verificationCode">Verification code</Label>
              <Input
                id="verificationCode"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                value={verificationCode}
                onChange={(event) =>
                  setVerificationCode(event.target.value.replace(/\D/g, ""))
                }
                placeholder="Enter the code"
                className="h-11"
              />
            </div>
            <Button
              type="submit"
              className="h-11 w-full"
              disabled={loading || verificationCode.trim().length < 4}
              aria-busy={loading}
            >
              {loading ? <Loader2 className="me-2 size-4 animate-spin" /> : null}
              {loading ? "Verifying..." : "Verify email"}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full"
              disabled={resending}
              onClick={() => void handleResend()}
            >
              {resending ? (
                <Loader2 className="me-2 size-4 animate-spin" />
              ) : null}
              {resending ? "Sending..." : "Send a new code"}
            </Button>
            <p className="text-center text-sm text-muted-foreground">
              Wrong email?{" "}
              <button
                type="button"
                className="cursor-pointer font-medium text-foreground underline underline-offset-4"
                onClick={() => {
                  setStage("form");
                  setError(null);
                  setVerificationCode("");
                }}
              >
                Back to sign up
              </button>
            </p>
          </CardContent>
        </form>
      </Card>
    );
  }

  if (stage === "verified") {
    return (
      <Card className="border-border/80 shadow-xl shadow-black/[0.04]">
        <CardHeader>
          <CardTitle className="text-2xl">Email verified</CardTitle>
          <CardDescription>
            Your email is confirmed. Sign in to finish setting up your profile.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Link
            href={loginHref}
            className={buttonVariants({ className: "h-11 w-full" })}
          >
            Continue to sign in
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-border/80 shadow-xl shadow-black/[0.04]">
      <CardHeader>
        <CardTitle className="text-2xl">Create your account</CardTitle>
        <CardDescription>
          Enter your email and password to join classes or run quizzes.
        </CardDescription>
      </CardHeader>
      <form onSubmit={handleSubmit}>
        <CardContent className="space-y-4">
          {error ? (
            <div
              role="alert"
              className="animate-update space-y-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              <p>{error}</p>
            </div>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="role">I am signing up as</Label>
            <Select
              id="role"
              value={role}
              onChange={(value) => setRole(value as "student" | "instructor")}
              options={ROLE_OPTIONS}
              ariaLabel="Account role"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="h-11"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={15}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-11 pe-12"
              />
              <button
                type="button"
                className="absolute inset-y-0 end-1 grid w-10 cursor-pointer place-items-center rounded-full text-muted-foreground transition-all duration-200 hover:text-primary focus-visible:outline-2 focus-visible:outline-ring active:scale-90"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                <span className="relative grid size-4 place-items-center">
                  <EyeIcon
                    className={cn(
                      "absolute size-4 transition-all duration-200",
                      showPassword
                        ? "scale-75 opacity-0 rotate-90"
                        : "scale-100 opacity-100 rotate-0"
                    )}
                    aria-hidden="true"
                  />
                  <EyeOffIcon
                    className={cn(
                      "absolute size-4 transition-all duration-200",
                      showPassword
                        ? "scale-100 opacity-100 rotate-0"
                        : "scale-75 opacity-0 -rotate-90"
                    )}
                    aria-hidden="true"
                  />
                </span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="confirmPassword">Confirm password</Label>
            <div className="relative">
              <Input
                id="confirmPassword"
                type={showConfirmPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={15}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="h-11 pe-12"
              />
              <button
                type="button"
                className="absolute inset-y-0 end-1 grid w-10 cursor-pointer place-items-center rounded-full text-muted-foreground transition-all duration-200 hover:text-primary focus-visible:outline-2 focus-visible:outline-ring active:scale-90"
                aria-label={
                  showConfirmPassword
                    ? "Hide confirmation password"
                    : "Show confirmation password"
                }
                aria-pressed={showConfirmPassword}
                onClick={() =>
                  setShowConfirmPassword((visible) => !visible)
                }
              >
                <span className="relative grid size-4 place-items-center">
                  <EyeIcon
                    className={cn(
                      "absolute size-4 transition-all duration-200",
                      showConfirmPassword
                        ? "scale-75 opacity-0 rotate-90"
                        : "scale-100 opacity-100 rotate-0"
                    )}
                    aria-hidden="true"
                  />
                  <EyeOffIcon
                    className={cn(
                      "absolute size-4 transition-all duration-200",
                      showConfirmPassword
                        ? "scale-100 opacity-100 rotate-0"
                        : "scale-75 opacity-0 -rotate-90"
                    )}
                    aria-hidden="true"
                  />
                </span>
              </button>
            </div>
          </div>

          <Button
            type="submit"
            className="h-11 w-full"
            disabled={loading}
            aria-busy={loading}
          >
            {loading ? <Loader2 className="me-2 size-4 animate-spin" /> : null}
            {loading ? "Creating account..." : `Create ${role} account`}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            Already have an account?{" "}
            <Link
              href={loginHref}
              className="font-medium text-foreground underline underline-offset-4"
            >
              Sign in
            </Link>
          </p>
          <p className="text-center text-sm text-muted-foreground">
            <Link
              href={`/signup?verify=1&role=${role}${
                safeNext ? `&next=${encodeURIComponent(safeNext)}` : ""
              }`}
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Have a verification code? Verify your email
            </Link>
          </p>
        </CardContent>
      </form>
    </Card>
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={<AuthFormSkeleton />}>
      <SignupForm />
    </Suspense>
  );
}
