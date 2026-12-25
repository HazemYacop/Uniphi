"use client";

import { useMemo, useState } from "react";
import { Check, Plus, X } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ClassStudent } from "@/lib/quiz-audience";

type StudentPickerProps = {
  students: ClassStudent[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
};

const MAX_VISIBLE = 150;

function displayName(student: ClassStudent) {
  return student.fullName?.trim() || student.email || "Student";
}

function matchesToken(student: ClassStudent, token: string) {
  const value = token.trim().toLowerCase();
  if (!value) return false;
  return (
    student.studentId?.trim().toLowerCase() === value ||
    student.email?.trim().toLowerCase() === value ||
    student.id.toLowerCase() === value
  );
}

export default function StudentPicker({
  students,
  selectedIds,
  onChange,
}: StudentPickerProps) {
  const [query, setQuery] = useState("");
  const [bulk, setBulk] = useState("");
  const [bulkMessage, setBulkMessage] = useState<string | null>(null);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const studentById = useMemo(
    () => new Map(students.map((student) => [student.id, student])),
    [students]
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return students;
    return students.filter((student) =>
      [student.fullName ?? "", student.studentId ?? "", student.email ?? ""].some(
        (field) => field.toLowerCase().includes(needle)
      )
    );
  }, [query, students]);

  const visible = filtered.slice(0, MAX_VISIBLE);

  const toggle = (id: string) => {
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((item) => item !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const addBulk = () => {
    const tokens = bulk
      .split(/[\s,;]+/)
      .map((token) => token.replace(/^[<"']+|[>"']+$/g, "").trim())
      .filter(Boolean);
    if (!tokens.length) {
      setBulkMessage("Paste student IDs or emails first.");
      return;
    }
    const next = new Set(selectedIds);
    let added = 0;
    const unmatched: string[] = [];
    const seenUnmatched = new Set<string>();
    for (const token of tokens) {
      const matches = students.filter((student) => matchesToken(student, token));
      if (!matches.length) {
        const key = token.toLowerCase();
        if (!seenUnmatched.has(key)) {
          seenUnmatched.add(key);
          unmatched.push(token);
        }
        continue;
      }
      for (const student of matches) {
        if (!next.has(student.id)) {
          next.add(student.id);
          added += 1;
        }
      }
    }
    onChange([...next]);
    const parts = [`${added} ${added === 1 ? "student" : "students"} added.`];
    if (unmatched.length) {
      parts.push(
        `${unmatched.length} not found in this class: ${unmatched.join(", ")}`
      );
    }
    setBulkMessage(parts.join(" "));
    setBulk("");
  };

  const selectAllMatching = () => {
    const next = new Set(selectedIds);
    for (const student of filtered) next.add(student.id);
    onChange([...next]);
  };

  return (
    <div className="space-y-3">
      {selectedIds.map((id) => (
        <input key={id} type="hidden" name="selectedStudentIds" value={id} />
      ))}

      <div className="rounded-xl border border-border bg-muted/40 p-3">
        <label
          htmlFor="quiz-bulk-students"
          className="block text-sm font-medium"
        >
          Add quickly by student ID or email
        </label>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          Paste many IDs or emails at once. Separate them with a new line,
          comma, semicolon, or space.
        </p>
        <textarea
          id="quiz-bulk-students"
          value={bulk}
          onChange={(event) => {
            setBulk(event.target.value);
            setBulkMessage(null);
          }}
          rows={4}
          placeholder={"20210001\n20210002\nstudent@example.edu"}
          className="mt-2 w-full rounded-lg border border-input bg-background p-2 text-sm font-mono outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" className="h-9 gap-1.5" onClick={addBulk}>
            <Plus className="size-4" aria-hidden="true" />
            Add matching students
          </Button>
          {bulkMessage ? (
            <p className="text-xs text-muted-foreground" role="status">
              {bulkMessage}
            </p>
          ) : null}
        </div>
      </div>

      {students.length ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by name, ID, or email"
              aria-label="Search class students"
              className="h-10 flex-1"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-10"
              onClick={selectAllMatching}
              disabled={!filtered.length}
            >
              Select all shown ({filtered.length})
            </Button>
          </div>

          <div className="max-h-64 overflow-y-auto rounded-xl border border-border">
            {visible.length ? (
              <ul className="divide-y divide-border">
                {visible.map((student) => {
                  const selected = selectedSet.has(student.id);
                  return (
                    <li key={student.id}>
                      <button
                        type="button"
                        onClick={() => toggle(student.id)}
                        aria-pressed={selected}
                        className={`flex w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors hover:bg-muted ${
                          selected ? "bg-muted/60" : ""
                        }`}
                      >
                        <span
                          className={`grid size-5 shrink-0 place-items-center rounded border ${
                            selected
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border"
                          }`}
                        >
                          {selected ? (
                            <Check className="size-3.5" aria-hidden="true" />
                          ) : null}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">
                            {displayName(student)}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {[student.studentId, student.email]
                              .filter(Boolean)
                              .join(" · ") || "No ID or email"}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="p-3 text-sm text-muted-foreground">
                No matching students.
              </p>
            )}
          </div>
          {filtered.length > MAX_VISIBLE ? (
            <p className="text-xs text-muted-foreground">
              Showing the first {MAX_VISIBLE} of {filtered.length} matches.
              Search to narrow the list.
            </p>
          ) : null}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          This class has no enrolled students yet.
        </p>
      )}

      <div className="rounded-xl border border-border p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium">
            {selectedIds.length}{" "}
            {selectedIds.length === 1 ? "student selected" : "students selected"}
          </p>
          {selectedIds.length ? (
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
            >
              Clear all
            </button>
          ) : null}
        </div>
        {selectedIds.length ? (
          <div className="mt-2 flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
            {selectedIds.map((id) => {
              const student = studentById.get(id);
              return (
                <span
                  key={id}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-xs"
                >
                  {student ? displayName(student) : id}
                  <button
                    type="button"
                    onClick={() => toggle(id)}
                    aria-label={`Remove ${
                      student ? displayName(student) : "student"
                    }`}
                    className="rounded-full p-0.5 hover:bg-background"
                  >
                    <X className="size-3" aria-hidden="true" />
                  </button>
                </span>
              );
            })}
          </div>
        ) : (
          <p className="mt-1 text-xs text-muted-foreground">
            Choose students from the list or paste IDs and emails above.
          </p>
        )}
      </div>
    </div>
  );
}
