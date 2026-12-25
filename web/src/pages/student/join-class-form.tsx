"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Info, Loader2, ShieldCheck, X } from "@/components/ui/icons";
import { joinClassAction } from "@/lib/actions/classes";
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
import { useToast } from "@/components/ui/toast-provider";

export default function JoinClassForm({
  initialCode = "",
  embedded = false,
  nextPath,
}: {
  initialCode?: string;
  embedded?: boolean;
  nextPath?: string;
}) {
  const [state, formAction, pending] = useActionState(joinClassAction, {
    error: null,
    requirements: null,
  });
  const { showToast } = useToast();
  const [code, setCode] = useState(initialCode);
  const [detailValues, setDetailValues] = useState<Record<number, string>>({});
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (state.error) {
      showToast(state.error, "error");
    }
  }, [showToast, state.error]);

  useEffect(() => {
    if (state.needsDetails) setDetailsOpen(true);
  }, [state]);

  useEffect(() => {
    const dialog = detailsRef.current;
    if (!dialog) return;
    if (detailsOpen && !dialog.open) dialog.showModal();
    else if (!detailsOpen && dialog.open) dialog.close();
  }, [detailsOpen]);

  const requirements = state.requirements ?? null;
  const needsDetails = Boolean(requirements && requirements.fields.length > 0);
  const description = needsDetails
    ? `${requirements?.className} needs a few details before you can join.`
    : "Enter the 6-character code shared by your instructor.";

  const nextInput = nextPath ? (
    <input type="hidden" name="next" value={nextPath} />
  ) : null;

  const body = (
    <form action={formAction}>
      <div className="space-y-4">
        {state.error && !detailsOpen ? (
          <p role="alert" className="animate-update text-sm text-destructive">
            {state.error}
          </p>
        ) : null}
        <div className="space-y-2">
          <Label htmlFor="class-code">Class code</Label>
          <Input
            id="class-code"
            name="code"
            required
            minLength={6}
            maxLength={6}
            autoCapitalize="characters"
            autoComplete="off"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            className="h-11 uppercase tracking-widest"
          />
        </div>

        {requirements?.emailDomains.length ? (
          <div className="animate-update space-y-3 rounded-xl border border-primary/25 bg-primary/[0.04] p-3.5">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
              {requirements.className} requirements
            </p>
            <p className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              Only emails ending in{" "}
              {requirements.emailDomains.map((domain: string) => `@${domain}`).join(", ")}{" "}
              can join.
            </p>
          </div>
        ) : null}

        {needsDetails ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full"
            onClick={() => setDetailsOpen(true)}
          >
            Continue with required details
          </Button>
        ) : null}

        {nextInput}

        <Button type="submit" className="h-11 w-full" disabled={pending}>
          {pending ? <Loader2 className="me-2 size-4 animate-spin" /> : null}
          {pending ? "Joining class..." : "Join class"}
        </Button>
      </div>
    </form>
  );

  const detailsDialog = needsDetails ? (
    <dialog
      ref={detailsRef}
      aria-labelledby="join-details-title"
      className="m-auto max-h-[90dvh] w-[calc(100%-1rem)] max-w-md overflow-y-auto rounded-2xl border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/45 sm:w-[calc(100%-2rem)]"
      onClose={() => setDetailsOpen(false)}
      onClick={(event) => {
        if (event.target === event.currentTarget) setDetailsOpen(false);
      }}
    >
      <div className="relative p-5 sm:p-6">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute end-4 top-4"
          aria-label="Close required details"
          onClick={() => setDetailsOpen(false)}
        >
          <X className="size-5" aria-hidden="true" />
        </Button>
        <div className="space-y-1.5 pe-8">
          <h2 id="join-details-title" className="text-lg font-semibold">
            Join {requirements?.className}
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            Enter the required details to finish joining this class.
          </p>
        </div>
        <form action={formAction} className="mt-4 space-y-4">
          <input type="hidden" name="code" value={code} />
          {nextInput}
          {state.error ? (
            <p
              role="alert"
              className="animate-update rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {state.error}
            </p>
          ) : null}
          {requirements?.fields.map((field: string, index: number) => {
            const fieldType = requirements.fieldTypes?.[index] ?? "text";
            return (
              <div key={field} className="space-y-1.5">
                <Label htmlFor={`join-detail-${index}`}>{field}</Label>
                <Input
                  id={`join-detail-${index}`}
                  name={`info${index}`}
                  type={fieldType === "number" ? "text" : fieldType}
                  inputMode={fieldType === "number" ? "numeric" : undefined}
                  pattern={fieldType === "number" ? "[0-9]*" : undefined}
                  required
                  maxLength={200}
                  value={detailValues[index] ?? ""}
                  onChange={(event) =>
                    setDetailValues((current) => ({
                      ...current,
                      [index]: event.target.value,
                    }))
                  }
                  className="h-11"
                />
              </div>
            );
          })}
          <Button type="submit" className="h-11 w-full" disabled={pending}>
            {pending ? <Loader2 className="me-2 size-4 animate-spin" /> : null}
            {pending ? "Joining class..." : "Complete join"}
          </Button>
        </form>
      </div>
    </dialog>
  ) : null;

  if (embedded) {
    return (
      <div className="space-y-5">
        <div className="space-y-1.5 pe-8">
          <h2 className="text-xl font-semibold tracking-tight">Join a class</h2>
          <p className="text-sm leading-6 text-muted-foreground">{description}</p>
        </div>
        {body}
        {detailsDialog}
      </div>
    );
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Join a class</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>{body}</CardContent>
      </Card>
      {detailsDialog}
    </>
  );
}
