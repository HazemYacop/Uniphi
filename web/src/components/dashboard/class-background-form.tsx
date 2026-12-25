"use client";

import { useActionState } from "react";
import { Loader2, Palette } from "@/components/ui/icons";
import {
  updateClassBackgroundAction,
  type ClassSettingsActionState,
} from "@/lib/actions/class-settings";
import { CLASS_BACKGROUNDS } from "@/lib/class-backgrounds";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const EMPTY_STATE: ClassSettingsActionState = { error: null, success: null };

export default function ClassBackgroundForm({
  classId,
  initialBackground,
}: {
  classId: string;
  initialBackground: string;
}) {
  const [state, formAction, pending] = useActionState(
    updateClassBackgroundAction,
    EMPTY_STATE
  );

  return (
    <Card className="premium-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Palette className="size-4 text-primary" aria-hidden="true" />
          Class background
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Choose the background shown on the class card and at the top of the
          class page for students and instructors.
        </p>
      </CardHeader>
      <form action={formAction}>
        <CardContent className="space-y-4">
          <input type="hidden" name="classId" value={classId} />
          <fieldset>
            <legend className="sr-only">Class background</legend>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {CLASS_BACKGROUNDS.map((preset) => (
                <label
                  key={preset.id}
                  className="group cursor-pointer"
                  title={preset.label}
                >
                  <input
                    type="radio"
                    name="background"
                    value={preset.id}
                    defaultChecked={preset.id === initialBackground}
                    className="peer sr-only"
                  />
                  <span className="block overflow-hidden rounded-xl border-2 border-border transition-all peer-checked:border-primary peer-checked:ring-3 peer-checked:ring-primary/25 peer-focus-visible:ring-3 peer-focus-visible:ring-ring/40">
                    <span
                      className="relative block h-16"
                      style={{ backgroundImage: preset.gradient }}
                    >
                      <span className="absolute inset-x-2 bottom-2 truncate rounded-md bg-black/25 px-1.5 py-0.5 text-[0.65rem] font-semibold text-white backdrop-blur-md">
                        {preset.label}
                      </span>
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {state.error ? (
            <p role="alert" className="text-sm text-destructive">
              {state.error}
            </p>
          ) : null}
          {state.success ? (
            <p role="status" className="text-sm text-muted-foreground">
              {state.success}
            </p>
          ) : null}

          <Button type="submit" className="h-11 px-5" disabled={pending}>
            {pending ? (
              <Loader2 className="me-2 size-4 animate-spin" aria-hidden="true" />
            ) : null}
            {pending ? "Saving..." : "Save background"}
          </Button>
        </CardContent>
      </form>
    </Card>
  );
}
