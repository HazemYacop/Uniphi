"use client";

import { useClerk } from "@clerk/nextjs";
import { KeyRound } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";

export default function PasswordSettings({ userEmail }: { userEmail: string }) {
  const { openUserProfile } = useClerk();

  return (
    <div className="space-y-4">
      <p className="text-sm leading-6 text-muted-foreground">
        Passwords and sign-in security for{" "}
        <span className="font-medium text-foreground">{userEmail}</span> are
        managed through your account profile.
      </p>
      <Button
        type="button"
        variant="outline"
        className="h-11 w-full sm:w-auto"
        onClick={() => openUserProfile()}
      >
        <KeyRound className="me-2 size-4" aria-hidden="true" />
        Open account security
      </Button>
    </div>
  );
}
