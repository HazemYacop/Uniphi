"use client";

import { useActionState, useState } from "react";
import { AlertTriangle, Loader2, Trash2 } from "@/components/ui/icons";
import {
  deleteAccountAction,
  type DeleteAccountActionState,
} from "@/lib/actions/account";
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

const EMPTY_STATE: DeleteAccountActionState = { error: null };

export default function DeleteAccountCard({
  role,
}: {
  role: "student" | "instructor";
}) {
  const [state, formAction, pending] = useActionState(
    deleteAccountAction,
    EMPTY_STATE
  );
  const [confirmation, setConfirmation] = useState("");

  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5 text-xl text-destructive">
          <span className="grid size-9 place-items-center rounded-xl bg-destructive/10 text-destructive">
            <AlertTriangle className="size-4" aria-hidden="true" />
          </span>
          Delete account
        </CardTitle>
        <CardDescription>
          Permanently delete your account and sign-in details.
          {role === "instructor"
            ? " You must transfer or delete the classes you own first."
            : " Your class enrollments, quiz attempts, and results are removed."}{" "}
          This action cannot be undone.
        </CardDescription>
      </CardHeader>
      <form action={formAction}>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="delete-account-confirmation">
              Type DELETE to confirm
            </Label>
            <Input
              id="delete-account-confirmation"
              name="confirmation"
              autoComplete="off"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              placeholder="DELETE"
              className="h-11 max-w-xs"
            />
          </div>
          {state.error ? (
            <p role="alert" className="text-sm text-destructive">
              {state.error}
            </p>
          ) : null}
          <Button
            type="submit"
            disabled={pending || confirmation.trim() !== "DELETE"}
            className="h-11 gap-2 border-destructive/40 bg-red-600 px-4 text-white hover:bg-red-700"
          >
            {pending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 className="size-4" aria-hidden="true" />
            )}
            {pending ? "Deleting account..." : "Delete my account"}
          </Button>
        </CardContent>
      </form>
    </Card>
  );
}
