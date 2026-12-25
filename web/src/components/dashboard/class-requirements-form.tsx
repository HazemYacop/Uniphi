"use client";

import {
  useActionState,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  ArrowDown,
  ArrowUp,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
} from "@/components/ui/icons";
import {
  updateClassRequirementsAction,
  type ClassSettingsActionState,
} from "@/lib/actions/class-settings";
import type {
  RequirementField,
  RequirementFieldType,
} from "@/lib/class-requirements";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import Select from "@/components/ui/select";
import { useToast } from "@/components/ui/toast-provider";

const EMPTY_STATE: ClassSettingsActionState = { error: null, success: null };
const MAX_FIELDS = 8;

const TYPE_LABELS: Record<RequirementFieldType, string> = {
  text: "Text",
  number: "Number",
  email: "Email",
};

type EditableField = RequirementField & { id: string };

type ExitingField = {
  field: EditableField;
  index: number;
};

export default function ClassRequirementsForm({
  classId,
  initialFields,
  initialDomains,
  initialMin,
  initialMax,
}: {
  classId: string;
  initialFields: RequirementField[];
  initialDomains: string[];
  initialMin: number | null;
  initialMax: number | null;
}) {
  const [state, formAction, pending] = useActionState(
    updateClassRequirementsAction,
    EMPTY_STATE
  );
  const { showToast } = useToast();
  const [fields, setFields] = useState<EditableField[]>(() =>
    initialFields.map((field, index) => ({ ...field, id: `field-${index}` }))
  );
  const nextIdRef = useRef(initialFields.length);
  const [enteringId, setEnteringId] = useState<string | null>(null);
  const [exiting, setExiting] = useState<ExitingField | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);
  const rowsRef = useRef(new Map<string, HTMLLIElement>());
  const flipRectsRef = useRef<Map<string, number> | null>(null);
  const removeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handledRef = useRef<ClassSettingsActionState | null>(null);

  useEffect(() => {
    if (handledRef.current === state) return;
    handledRef.current = state;
    if (state.error) showToast(state.error, "error");
    else if (state.success) showToast(state.success, "success");
  }, [showToast, state]);

  useEffect(
    () => () => {
      if (removeTimerRef.current) clearTimeout(removeTimerRef.current);
    },
    []
  );

  useLayoutEffect(() => {
    const before = flipRectsRef.current;
    if (!before) return;
    flipRectsRef.current = null;
    for (const field of fields) {
      const element = rowsRef.current.get(field.id);
      const oldTop = before.get(field.id);
      if (!element || oldTop === undefined) continue;
      const delta = oldTop - element.getBoundingClientRect().top;
      if (Math.abs(delta) < 1) continue;
      element.style.transition = "none";
      element.style.transform = `translateY(${delta}px)`;
      requestAnimationFrame(() => {
        element.style.transition =
          "transform 220ms cubic-bezier(0.2, 0.7, 0.2, 1)";
        element.style.transform = "";
      });
    }
  }, [fields]);

  function captureRowTops() {
    const tops = new Map<string, number>();
    for (const field of fields) {
      const element = rowsRef.current.get(field.id);
      if (element) tops.set(field.id, element.getBoundingClientRect().top);
    }
    return tops;
  }

  const updateField = (id: string, patch: Partial<RequirementField>) => {
    setFields((current) =>
      current.map((field) => (field.id === id ? { ...field, ...patch } : field))
    );
  };

  const moveField = (index: number, direction: -1 | 1) => {
    if (exiting) return;
    const target = index + direction;
    if (target < 0 || target >= fields.length) return;
    flipRectsRef.current = captureRowTops();
    const next = [...fields];
    [next[index], next[target]] = [next[target], next[index]];
    setFields(next);
    setMovingId(fields[index].id);
  };

  const removeField = (index: number) => {
    if (exiting) return;
    const field = fields[index];
    if (!field) return;
    setExiting({ field, index });
    setFields((current) => current.filter((item) => item.id !== field.id));
    removeTimerRef.current = setTimeout(() => {
      setExiting(null);
      removeTimerRef.current = null;
    }, 180);
  };

  const addField = () => {
    if (exiting || fields.length >= MAX_FIELDS) return;
    const id = `field-${nextIdRef.current++}`;
    setFields((current) => [...current, { label: "", type: "text", id }]);
    setEnteringId(id);
  };

  const displayed: Array<{
    field: EditableField;
    index: number;
    isExiting: boolean;
  }> = fields.map((field, index) => ({ field, index, isExiting: false }));
  if (exiting) {
    displayed.splice(exiting.index, 0, {
      field: exiting.field,
      index: exiting.index,
      isExiting: true,
    });
  }

  return (
    <Card className="premium-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
          Join requirements
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Ask students for extra details before they can join, and restrict who
          can join by email domain or student ID range.
        </p>
      </CardHeader>
      <form action={formAction}>
        <CardContent className="space-y-5">
          <input type="hidden" name="classId" value={classId} />
          <input
            type="hidden"
            name="fieldsJson"
            value={JSON.stringify(
              fields.map(({ label, type }) => ({ label, type }))
            )}
          />

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <Label>Required details</Label>
              <span className="text-xs text-muted-foreground">
                {fields.length} of {MAX_FIELDS}
              </span>
            </div>

            {displayed.length ? (
              <ul className="space-y-2">
                {displayed.map(({ field, index, isExiting }) => {
                  const isEntering = enteringId === field.id && !isExiting;
                  return (
                    <li
                      key={field.id}
                      ref={(element) => {
                        if (element) rowsRef.current.set(field.id, element);
                        else rowsRef.current.delete(field.id);
                      }}
                      aria-hidden={isExiting || undefined}
                      className={`flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/30 p-2 ${
                        isExiting
                          ? "option-row-exit"
                          : isEntering
                            ? "option-row-enter"
                            : movingId === field.id
                              ? "border-primary/50"
                              : ""
                      }`}
                      onAnimationEnd={() => {
                        if (isEntering) setEnteringId(null);
                        if (movingId === field.id) setMovingId(null);
                      }}
                    >
                      <Input
                        value={field.label}
                        onChange={(event) =>
                          updateField(field.id, { label: event.target.value })
                        }
                        maxLength={60}
                        disabled={isExiting}
                        placeholder="Section, National ID, Phone number"
                        aria-label={`Label for required detail ${index + 1}`}
                        className="h-10 min-w-40 flex-1"
                      />
                      <Select
                        value={field.type}
                        onChange={(next) =>
                          updateField(field.id, {
                            type: next as RequirementFieldType,
                          })
                        }
                        disabled={isExiting}
                        ariaLabel={`Type for required detail ${index + 1}`}
                        options={(
                          Object.keys(TYPE_LABELS) as RequirementFieldType[]
                        ).map((type) => ({
                          value: type,
                          label: TYPE_LABELS[type],
                        }))}
                        className="w-32 shrink-0"
                        menuClassName="min-w-28"
                        compact
                      />
                      <div className="ms-auto flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveField(index, -1)}
                          disabled={isExiting || index === 0}
                          aria-label={`Move ${field.label || "field"} up`}
                          className="grid size-8 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <ArrowUp className="size-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveField(index, 1)}
                          disabled={
                            isExiting || index === fields.length - 1
                          }
                          aria-label={`Move ${field.label || "field"} down`}
                          className="grid size-8 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <ArrowDown className="size-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeField(index)}
                          disabled={isExiting}
                          aria-label={`Remove ${field.label || "field"}`}
                          className="grid size-8 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="rounded-xl border border-dashed border-border px-3 py-4 text-sm text-muted-foreground">
                No extra details. Students join with the class code only.
              </p>
            )}

            <Button
              type="button"
              variant="outline"
              className="h-10 gap-2"
              disabled={fields.length >= MAX_FIELDS || Boolean(exiting)}
              onClick={addField}
            >
              <Plus className="size-4" aria-hidden="true" />
              Add field
            </Button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="email-domains">Allowed email domains</Label>
              <Input
                id="email-domains"
                name="emailDomains"
                defaultValue={initialDomains.join(", ")}
                className="h-11"
                placeholder="fci-cu.edu.eg"
              />
              <p className="text-xs leading-5 text-muted-foreground">
                Comma separated. Leave empty to allow any email.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="student-id-min">Allowed student ID range</Label>
              <div className="flex items-center gap-2">
                <Input
                  id="student-id-min"
                  name="studentIdMin"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={12}
                  defaultValue={initialMin ?? ""}
                  className="h-11"
                  placeholder="20260001"
                  aria-label="Minimum student ID"
                />
                <span className="text-muted-foreground">→</span>
                <Input
                  name="studentIdMax"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={12}
                  defaultValue={initialMax ?? ""}
                  className="h-11"
                  placeholder="20269999"
                  aria-label="Maximum student ID"
                />
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                Numbers only. Leave both empty to allow any student ID.
              </p>
            </div>
          </div>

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
            {pending ? "Saving..." : "Save join requirements"}
          </Button>
        </CardContent>
      </form>
    </Card>
  );
}
