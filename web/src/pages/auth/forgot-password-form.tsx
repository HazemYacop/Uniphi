"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSignIn } from "@clerk/nextjs/legacy";
import { getClerkErrorMessage } from "@/lib/clerk-error";
import { ArrowLeft, Loader2, Mail } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast-provider";
import { Button, buttonVariants } from "@/components/ui/button";
import PasswordResetCodeForm from "@/components/auth/password-reset-code-form";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface ForgotPasswordFormProps {
  recoveryLinkError: boolean;
}

export default function ForgotPasswordForm({
  recoveryLinkError,
}: ForgotPasswordFormProps) {
  const { showToast } = useToast();
  const { isLoaded: signInLoaded, signIn } = useSignIn();
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete("error");
    url.hash = "";
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  }, []);

  async function requestResetCode() {
    setSending(true);
    setError(null);

    try {
      if (!signInLoaded || !signIn) {
        throw new Error("Password reset is still loading. Please try again.");
      }
      const attempt = await signIn.create({
        identifier: email.trim(),
      });
      const emailFactor = (attempt.supportedFirstFactors ?? []).find(
        (factor) =>
          factor.strategy === "reset_password_email_code" &&
          "emailAddressId" in factor
      );
      if (!emailFactor || !("emailAddressId" in emailFactor)) {
        throw new Error(
          "Password reset by email code is not available for this account."
        );
      }
      await attempt.prepareFirstFactor({
        strategy: "reset_password_email_code",
        emailAddressId: emailFactor.emailAddressId,
      });

      setSubmitted(true);
      showToast("If an account matches that email, a reset code is on its way.", "info");
    } catch (requestError) {
      const message = getClerkErrorMessage(
        requestError,
        "Could not send the password reset code."
      );
      setError(message);
      showToast(message, "error");
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void requestResetCode();
  }

  return (
    <Card className="border-border/80 shadow-xl shadow-black/[0.04]">
      <CardHeader>
        <CardTitle className="text-2xl">Reset your password</CardTitle>
        <CardDescription>
          Enter your account email and we&apos;ll send you a one-time reset code.
        </CardDescription>
      </CardHeader>
      {submitted ? (
        <>
          <CardContent>
            <div className="rounded-xl border border-border bg-muted/50 p-4">
              <p className="font-medium">Check your inbox for the code</p>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                If an account matches{" "}
                <span className="font-medium text-foreground">{email.trim()}</span>,
                it will receive a one-time code.
              </p>
            </div>
            <div className="mt-4">
              <PasswordResetCodeForm email={email.trim()} />
            </div>
          </CardContent>
          <CardFooter className="flex-col gap-3">
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full"
              disabled={sending}
              onClick={() => void requestResetCode()}
            >
              Send another code
            </Button>
            <Link
              href="/login"
              className={buttonVariants({ variant: "link", className: "h-10" })}
            >
              <ArrowLeft className="me-2 size-4" aria-hidden="true" />
              Back to sign in
            </Link>
          </CardFooter>
        </>
      ) : (
        <>
          <form onSubmit={handleSubmit}>
            <CardContent className="space-y-4">
              {error || recoveryLinkError ? (
                <p
                  role="alert"
                  className="animate-update rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                >
                  {error ??
                    "This reset link could not be verified. Enter your email to receive a new reset code."}
                </p>
              ) : null}
              <div className="space-y-2">
                <Label htmlFor="reset-email">Email</Label>
                <Input
                  id="reset-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="name@university.edu"
                  className="h-11"
                />
              </div>
              <Button
                type="submit"
                className="h-11 w-full"
                disabled={sending}
                aria-busy={sending}
              >
                {sending ? (
                  <Loader2 className="me-2 size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Mail className="me-2 size-4" aria-hidden="true" />
                )}
                {sending ? "Sending..." : "Send reset code"}
              </Button>
            </CardContent>
          </form>
          <CardFooter>
            <Link
              href="/login"
              className={buttonVariants({ variant: "link", className: "mx-auto h-10" })}
            >
              <ArrowLeft className="me-2 size-4" aria-hidden="true" />
              Back to sign in
            </Link>
          </CardFooter>
        </>
      )}
    </Card>
  );
}
