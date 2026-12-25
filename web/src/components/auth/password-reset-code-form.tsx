"use client";

import { useCallback, useRef, useState, type FormEvent } from "react";
import { useSignIn } from "@clerk/nextjs/legacy";
import { getClerkErrorMessage } from "@/lib/clerk-error";
import { useToast } from "@/components/ui/toast-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import OtpInput from "@/components/ui/otp-input";
import { KeyIcon, Spinner } from "@/components/ui/icons";

interface PasswordResetCodeFormProps {
  email: string;
}

export default function PasswordResetCodeForm(_props: PasswordResetCodeFormProps) {
  const { showToast } = useToast();
  const { isLoaded: signInLoaded, signIn, setActive } = useSignIn();
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [updated, setUpdated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const submitReset = useCallback(
    async (enteredCode: string) => {
      if (submittingRef.current) return;
      setError(null);
      if (password.length < 15) {
        setError("Password must be at least 15 characters.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }

      submittingRef.current = true;
      setSaving(true);
      try {
        if (!signInLoaded || !signIn) {
          throw new Error("Password reset is still loading. Please try again.");
        }
        const attempt = await signIn.attemptFirstFactor({
          strategy: "reset_password_email_code",
          code: enteredCode,
          password,
        });
        if (attempt.status !== "complete") {
          throw new Error(
            "Could not reset your password. Check the code and try again."
          );
        }
        if (attempt.createdSessionId) {
          await setActive({ session: null });
        }
        setUpdated(true);
        showToast("Your password has been updated.");
      } catch (requestError) {
        const message = getClerkErrorMessage(
          requestError,
          "Could not reset your password."
        );
        setError(message);
        showToast(message, "error");
      } finally {
        submittingRef.current = false;
        setSaving(false);
      }
    },
    [confirmPassword, password, setActive, showToast, signIn, signInLoaded]
  );

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitReset(code);
  }

  if (updated) {
    return (
      <div
        role="status"
        className="space-y-3 rounded-xl border border-primary/25 bg-primary/[0.06] p-4 text-sm"
      >
        <p className="font-medium text-foreground">Your password has been updated.</p>
        <a href="/login" className="font-semibold text-primary underline underline-offset-4">
          Continue to sign in
        </a>
      </div>
    );
  }

  const status = saving
    ? "verifying"
    : error
      ? "error"
      : code.length === 6
        ? "success"
        : "idle";

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error ? (
        <p
          role="alert"
          className="animate-update rounded-lg border border-destructive/30 bg-destructive/[0.07] px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}
      <div className="space-y-2">
        <Label htmlFor="password-reset-code">One-time code</Label>
        <OtpInput
          id="password-reset-code"
          value={code}
          onChange={(next) => {
            setCode(next);
            if (error) setError(null);
          }}
          onComplete={(next) => {
            if (password.length >= 8 && password === confirmPassword && !saving) {
              void submitReset(next);
            }
          }}
          disabled={saving}
          status={status}
          ariaLabel="One-time code"
        />
        <p className="text-xs leading-5 text-muted-foreground">
          Six digits from your email. The form sends itself once the code is
          complete and your new password is set.
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="reset-new-password">New password</Label>
        <Input
          id="reset-new-password"
          type="password"
          autoComplete="new-password"
          required
          minLength={15}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="reset-confirm-password">Confirm new password</Label>
        <Input
          id="reset-confirm-password"
          type="password"
          autoComplete="new-password"
          required
          minLength={15}
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
        />
      </div>
      <Button
        type="submit"
        size="lg"
        className="w-full"
        disabled={saving || code.length < 6}
        aria-busy={saving}
      >
        {saving ? (
          <Spinner size={16} />
        ) : (
          <KeyIcon className="size-4" />
        )}
        {saving ? "Updating password..." : "Update password"}
      </Button>
    </form>
  );
}
