"use client";

import { useState, type FormEvent } from "react";
import { Loader2, MailCheck } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast-provider";
import {
  requestEmailChangeAction,
  verifyEmailChangeAction,
} from "@/lib/actions/email-change";

export default function EmailSettings({ currentEmail }: { currentEmail: string }) {
  const { showToast } = useToast();
  const [newEmail, setNewEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"enter" | "verify" | "done">("enter");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode(event?: FormEvent) {
    event?.preventDefault();
    setError(null);
    const trimmed = newEmail.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmed)) {
      setError("Enter a valid email address.");
      return;
    }
    if (trimmed === currentEmail.toLowerCase()) {
      setError("This is already your email address.");
      return;
    }
    setPending(true);
    try {
      const result = await requestEmailChangeAction(trimmed);
      if (result.error) throw new Error(result.error);
      setStep("verify");
      showToast(result.success ?? "Verification code sent to your new email.");
    } catch (requestError) {
      const message =
        requestError instanceof Error
          ? requestError.message
          : "Could not send the verification code.";
      setError(message);
      showToast(message, "error");
    } finally {
      setPending(false);
    }
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!/^\d{4,8}$/.test(code.trim())) {
      setError("Enter the verification code you received.");
      return;
    }
    setPending(true);
    try {
      const result = await verifyEmailChangeAction(code.trim());
      if (result.error) throw new Error(result.error);
      setStep("done");
      showToast(result.success ?? "Your email address has been updated.");
    } catch (requestError) {
      const message =
        requestError instanceof Error
          ? requestError.message
          : "Could not change your email.";
      setError(message);
      showToast(message, "error");
    } finally {
      setPending(false);
    }
  }

  if (step === "done") {
    return (
      <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm">
        <p className="flex items-center gap-2 font-medium text-emerald-800 dark:text-emerald-200">
          <MailCheck className="size-4" aria-hidden="true" />
          Your email has been updated. Use your new email the next time you sign in.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm leading-6 text-muted-foreground">
        Current email: <span className="font-medium text-foreground">{currentEmail}</span>.
      </p>
      {error ? (
        <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {step === "enter" ? (
        <form onSubmit={sendCode} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1 space-y-2">
            <Label htmlFor="new-email">New email address</Label>
            <Input
              id="new-email"
              type="email"
              autoComplete="email"
              required
              value={newEmail}
              onChange={(event) => setNewEmail(event.target.value)}
              placeholder="you@university.edu"
              className="h-11"
            />
          </div>
          <Button type="submit" className="h-11" disabled={pending}>
            {pending ? <Loader2 className="me-2 size-4 animate-spin" aria-hidden="true" /> : null}
            {pending ? "Sending code..." : "Send verification code"}
          </Button>
        </form>
      ) : (
        <form onSubmit={verifyCode} className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Enter the code sent to <span className="font-medium text-foreground">{newEmail.trim()}</span>.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1 space-y-2">
              <Label htmlFor="email-change-code">Verification code</Label>
              <Input
                id="email-change-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
                placeholder="Enter the code"
                className="h-11 tracking-[0.12em]"
              />
            </div>
            <Button type="submit" className="h-11" disabled={pending || !code.trim()}>
              {pending ? <Loader2 className="me-2 size-4 animate-spin" aria-hidden="true" /> : null}
              {pending ? "Verifying..." : "Confirm new email"}
            </Button>
          </div>
          <button
            type="button"
            onClick={() => setStep("enter")}
            className="text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            Change the email address
          </button>
        </form>
      )}
    </div>
  );
}
