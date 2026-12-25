"use client";

import { useState } from "react";
import { useClerk } from "@clerk/nextjs";
import { useToast } from "@/components/ui/toast-provider";
import { LogOutIcon, Spinner } from "@/components/ui/icons";

export default function SignOutButton({
  label = "Sign out",
}: {
  label?: string;
}) {
  const { signOut } = useClerk();
  const { showToast } = useToast();
  const [pending, setPending] = useState(false);

  async function handleSignOut() {
    setPending(true);
    try {
      await signOut({ redirectUrl: "/login?signedout=1" });
    } catch (error) {
      setPending(false);
      showToast(
        error instanceof Error ? error.message : "Could not sign out.",
        "error"
      );
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleSignOut()}
      disabled={pending}
      aria-busy={pending}
      className="flex w-full cursor-pointer items-center gap-2.5 rounded-[0.65rem] px-2.5 py-2.5 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {pending ? <Spinner size={16} /> : <LogOutIcon className="size-[18px]" />}
      <span>{pending ? "Signing out..." : label}</span>
    </button>
  );
}
