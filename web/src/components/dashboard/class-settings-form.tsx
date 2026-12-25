"use client";

import { useActionState, useEffect, useRef } from "react";
import { Loader2 } from "@/components/ui/icons";
import {
  updateClassNameAction,
  type ClassSettingsActionState,
} from "@/lib/actions/class-settings";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast-provider";

const EMPTY_STATE: ClassSettingsActionState = {
  error: null,
  success: null,
};

export default function ClassSettingsForm({
  classId,
  className,
}: {
  classId: string;
  className: string;
}) {
  const [nameState, updateName, namePending] = useActionState(
    updateClassNameAction,
    EMPTY_STATE
  );
  const { showToast } = useToast();
  const handledRef = useRef<ClassSettingsActionState | null>(null);

  useEffect(() => {
    if (handledRef.current === nameState) return;
    handledRef.current = nameState;
    if (nameState.error) showToast(nameState.error, "error");
    else if (nameState.success) showToast(nameState.success, "success");
  }, [nameState, showToast]);

  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle>Class name</CardTitle>
        <p className="text-sm text-muted-foreground">
          Change the name instructors and students see for this class.
        </p>
      </CardHeader>
      <form action={updateName}>
        <CardContent className="space-y-4">
          <input type="hidden" name="classId" value={classId} />
          <div className="space-y-2">
            <Label htmlFor="class-name">Class name</Label>
            <Input
              id="class-name"
              name="name"
              defaultValue={className}
              maxLength={120}
              required
              className="h-11"
            />
          </div>
          {nameState.error ? (
            <p role="alert" className="text-sm text-destructive">
              {nameState.error}
            </p>
          ) : null}
          {nameState.success ? (
            <p role="status" className="text-sm text-muted-foreground">
              {nameState.success}
            </p>
          ) : null}
          <Button
            type="submit"
            className="h-11 min-w-44 gap-2 px-5 text-sm"
            disabled={namePending}
          >
            {namePending ? (
              <Loader2 className="me-2 size-4 animate-spin" aria-hidden="true" />
            ) : null}
            {namePending ? "Saving..." : "Save class name"}
          </Button>
        </CardContent>
      </form>
    </Card>
  );
}
