"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, X } from "@/components/ui/icons";
import { respondClassInviteAction } from "@/lib/actions/class-instructors";
import { Button } from "@/components/ui/button";
import LocalDateTime from "@/components/ui/local-date-time";
import { useToast } from "@/components/ui/toast-provider";

export type PendingClassInvite = {
  classId: string;
  className: string;
  inviterName: string | null;
  createdAt: string;
};

export default function ClassInviteList({
  invites,
}: {
  invites: PendingClassInvite[];
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function respond(invite: PendingClassInvite, accept: boolean) {
    setBusyId(invite.classId);
    setError(null);
    startTransition(async () => {
      const result = await respondClassInviteAction(invite.classId, accept);
      setBusyId(null);
      if (result.error) {
        setError(result.error);
        showToast(result.error, "error");
        return;
      }
      if (accept) {
        showToast(`You are now an admin of ${invite.className}.`);
        router.push(`/instructor/classes/${invite.classId}`);
      } else {
        showToast(`Invitation for ${invite.className} declined.`);
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-3">
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <ul className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        {invites.map((invite, index) => {
          const busy = busyId === invite.classId;
          return (
            <li
              key={invite.classId}
              className={`flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 ${
                index !== 0 ? "border-t border-border" : ""
              }`}
            >
              <div className="min-w-0">
                <h2 className="break-words text-lg font-semibold">
                  {invite.className}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {invite.inviterName?.trim()
                    ? `Invited by ${invite.inviterName.trim()} · `
                    : ""}
                  <LocalDateTime value={invite.createdAt} />
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 gap-2"
                  disabled={busy}
                  onClick={() => respond(invite, false)}
                >
                  {busy ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <X className="size-4" aria-hidden="true" />
                  )}
                  Decline
                </Button>
                <Button
                  type="button"
                  className="h-10 gap-2"
                  disabled={busy}
                  onClick={() => respond(invite, true)}
                >
                  {busy ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Check className="size-4" aria-hidden="true" />
                  )}
                  Accept
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
