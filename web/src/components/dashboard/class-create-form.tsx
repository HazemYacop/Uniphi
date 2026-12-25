"use client";

import { useActionState, useEffect } from "react";
import { Loader2, Plus } from "@/components/ui/icons";
import { createClassAction } from "@/lib/actions/classes";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast-provider";

export default function ClassCreateForm({
  embedded = false,
}: {
  embedded?: boolean;
}) {
  const [state, formAction, pending] = useActionState(createClassAction, {
    error: null,
  });
  const { showToast } = useToast();

  useEffect(() => {
    if (state.error) {
      showToast(state.error, "error");
    }
  }, [showToast, state.error]);

  const form = (
    <form action={formAction}>
      <div className="space-y-4">
        {state.error ? (
          <p role="alert" className="animate-update text-sm text-destructive">
            {state.error}
          </p>
        ) : null}
        <div className="space-y-2">
          <Label htmlFor="class-name">Class name</Label>
          <Input
            id="class-name"
            name="name"
            required
            maxLength={120}
            placeholder="Introduction to Biology"
            className="h-11"
          />
        </div>
        <Button type="submit" className="h-11 w-full" disabled={pending}>
          {pending ? <Loader2 className="me-2 size-4 animate-spin" /> : null}
          {pending ? "Creating class..." : "Create class"}
        </Button>
      </div>
    </form>
  );

  if (embedded) {
    return (
      <div className="space-y-5">
        <div className="space-y-1.5 pe-8">
          <h2 className="text-xl font-semibold tracking-tight">Create a class</h2>
          <p className="text-sm leading-6 text-muted-foreground">
            Set up a roster and get a unique student join code.
          </p>
        </div>
        {form}
      </div>
    );
  }

  return (
    <Card className="xl:sticky xl:top-24">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary">
            <Plus className="size-4" aria-hidden="true" />
          </span>
          Create a class
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Set up a roster and get a unique student join code.
        </p>
      </CardHeader>
      <CardContent>{form}</CardContent>
    </Card>
  );
}
