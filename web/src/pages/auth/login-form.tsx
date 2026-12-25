"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "@/components/ui/icons";
import { EyeIcon, EyeOffIcon } from "@/components/ui/icons";
import { useSignIn } from "@clerk/nextjs/legacy";
import { getClerkErrorCode, getClerkErrorMessage } from "@/lib/clerk-error";
import { cn, getSafeNextPath } from "@/lib/utils";
import AuthFormSkeleton from "@/components/auth/auth-form-skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast-provider";

const SIGN_IN_MAX_TRIES = 4;
const SIGN_IN_RETRY_DELAYS_MS = [1200, 2500, 5000];

/** True when a failed sign-in is worth retrying: server busy or network. */
function isBusySignInError(message: string) {
  return /too many requests|429|rate limit|temporarily unavailable|timed out|timeout|\b50[234]\b|failed to fetch|network/i.test(
    message
  );
}

function LoginFormContent() {
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const { isLoaded: signInLoaded, signIn, setActive } = useSignIn();
  const safeNext = getSafeNextPath(searchParams.get("next"));
  const signedOut = searchParams.get("signedout") === "1";
  const emailVerified = searchParams.get("verified") === "1";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!signedOut && !emailVerified) {
      return;
    }
    showToast(
      signedOut ? "You have signed out." : "Your email is confirmed. Sign in to continue.",
      "info"
    );
    const url = new URL(window.location.href);
    url.searchParams.delete("signedout");
    url.searchParams.delete("verified");
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  }, [emailVerified, showToast, signedOut]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (!signInLoaded || !signIn) {
        throw new Error("Sign in is still loading. Please try again.");
      }
      // The auth service can answer "Too many requests" when a whole class
      // signs in together. Wait briefly and try again instead of failing.
      let signInResult: Awaited<ReturnType<typeof signIn.create>> | null = null;
      let signInError: unknown = null;
      for (let attempt = 0; attempt < SIGN_IN_MAX_TRIES; attempt += 1) {
        try {
          signInResult = await signIn.create({
            identifier: email.trim(),
            password,
          });
          signInError = null;
        } catch (error) {
          signInResult = null;
          signInError = error;
        }
        if (
          signInResult?.status === "complete" &&
          signInResult.createdSessionId
        ) {
          break;
        }
        const message = signInError
          ? getClerkErrorMessage(signInError, "")
          : "";
        if (
          !isBusySignInError(message) ||
          attempt === SIGN_IN_MAX_TRIES - 1
        ) {
          break;
        }
        setError("The sign-in server is busy. Trying again...");
        await new Promise((resolve) =>
          window.setTimeout(
            resolve,
            SIGN_IN_RETRY_DELAYS_MS[attempt] ?? 3000
          )
        );
      }

      // Some Clerk instances return `needs_first_factor` even when the
      // password was passed to `create`. Complete the password factor
      // explicitly in that case.
      if (
        signInResult &&
        signInResult.status === "needs_first_factor" &&
        (signInResult.supportedFirstFactors ?? []).some(
          (factor) => factor.strategy === "password"
        )
      ) {
        try {
          signInResult = await signIn.attemptFirstFactor({
            strategy: "password",
            password,
          });
        } catch (attemptError) {
          signInError = attemptError;
          signInResult = null;
        }
      }

      if (signInError || !signInResult) {
        const rawMessage = getClerkErrorMessage(
          signInError,
          "Invalid email or password."
        );
        if (
          getClerkErrorCode(signInError) === "session_exists" ||
          /already signed in/i.test(rawMessage)
        ) {
          const callbackPath = safeNext
            ? `/auth/callback?next=${encodeURIComponent(safeNext)}`
            : "/auth/callback";
          window.location.assign(`${window.location.origin}${callbackPath}`);
          return;
        }
        setError(rawMessage);
        showToast(rawMessage, "error");
        setLoading(false);
        return;
      }

      if (
        signInResult.status !== "complete" ||
        !signInResult.createdSessionId
      ) {
        const message =
          signInResult.status === "needs_new_password"
            ? "You need to set a new password. Use Forgot password to reset it."
            : "Sign-in could not be completed. Please try again.";
        setError(message);
        showToast(message, "error");
        setLoading(false);
        return;
      }

      await setActive({ session: signInResult.createdSessionId });
      showToast("Signed in successfully.");
      // Resolve the dashboard on the server so the form never flashes back.
      // Use an absolute callback URL so auth never sends the user to a
      // stale localhost origin.
      const callbackPath = safeNext
        ? `/auth/callback?next=${encodeURIComponent(safeNext)}`
        : "/auth/callback";
      // Use an absolute URL so sign-in never lands on a stale localhost origin.
      window.location.assign(`${window.location.origin}${callbackPath}`);
      return;
    } catch (requestError) {
      const message =
        requestError instanceof TypeError &&
        requestError.message.toLowerCase().includes("fetch")
          ? "Unable to reach the authentication service. Check your connection."
          : requestError instanceof Error
          ? requestError.message
          : "Unable to sign in. Please try again.";
      setError(message);
      showToast(message, "error");
      setLoading(false);
    }
  }

  const signupHref = safeNext
    ? `/signup?next=${encodeURIComponent(safeNext)}`
    : "/signup";

  return (
    <Card className="border-border/80 shadow-xl shadow-black/[0.04]">
      <CardHeader>
        <CardTitle className="text-2xl">Sign in</CardTitle>
        <CardDescription>
          Enter your email and password to access your quizzes.
        </CardDescription>
      </CardHeader>
      <form onSubmit={handleSubmit}>
        <CardContent className="space-y-4">
          {error ? (
            <div
              role="alert"
              className="animate-update rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              <p>{error}</p>
            </div>
          ) : null}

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
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="password">Password</Label>
              <Link
                href="/forgot-password"
                className="text-sm font-medium text-primary underline-offset-4 hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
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
          <Button
            type="submit"
            className="h-11 w-full"
            disabled={loading}
            aria-busy={loading}
          >
            {loading ? <Loader2 className="me-2 size-4 animate-spin" /> : null}
            {loading ? "Signing in..." : "Sign in"}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            New to Uniphi?{" "}
            <Link
              href={signupHref}
              className="font-medium text-foreground underline underline-offset-4"
            >
              Sign up
            </Link>
          </p>
        </CardContent>
      </form>
    </Card>
  );
}

export default function LoginForm() {
  return (
    <Suspense fallback={<AuthFormSkeleton />}>
      <LoginFormContent />
    </Suspense>
  );
}
