"use client";

import { useEffect, useState, useTransition } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import Select from "@/components/ui/select";
import DateTimePicker from "@/components/ui/date-time-picker";
import StudentPicker from "@/components/quiz/student-picker";
import { getClassStudentsForQuizAction } from "@/lib/actions/quizzes";
import type { ClassStudent, QuizAudience } from "@/lib/quiz-audience";
import type { Locale } from "@/lib/i18n";

export type QuizSettingsInitialValues = {
  title: string;
  startAt: string;
  durationMinutes: number;
  joinWindowMinutes: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  onePerPage: boolean;
  gradeRelease?: "immediate" | "manual";
  audience?: QuizAudience;
  selectedStudentIds?: string[];
};

type QuizSettingsFieldsProps = {
  initial: QuizSettingsInitialValues;
  classes?: Array<{ id: string; name: string }>;
  students?: ClassStudent[];
  lockOtherFields?: boolean;
  locale?: Locale;
};

const checkboxes = [
  {
    name: "shuffleQuestions",
    label: "Shuffle question order",
    description: "Show questions in a different order for each attempt.",
    valueKey: "shuffleQuestions",
  },
  {
    name: "shuffleOptions",
    label: "Shuffle answer options",
    description: "Randomize the options within each question.",
    valueKey: "shuffleOptions",
  },
  {
    name: "onePerPage",
    label: "One question per page",
    description: "Show one question at a time during the quiz.",
    valueKey: "onePerPage",
  },
] as const;

const GRADE_RELEASE_OPTIONS = [
  { value: "immediate", label: "Show grades right after submit" },
  { value: "manual", label: "Send grades later" },
];

function toLocalInputValue(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function QuizSettingsFields({
  initial,
  classes,
  students,
  lockOtherFields = false,
  locale = "en",
}: QuizSettingsFieldsProps) {
  // Controlled values keep everything the instructor typed when the server
  // returns a validation error, because React resets uncontrolled form fields
  // after a form action finishes.
  const [classId, setClassId] = useState("");
  const [title, setTitle] = useState(initial.title);
  const [durationMinutes, setDurationMinutes] = useState(
    String(initial.durationMinutes)
  );
  const [joinWindowMinutes, setJoinWindowMinutes] = useState(
    String(initial.joinWindowMinutes)
  );
  const [gradeRelease, setGradeRelease] = useState<string>(
    initial.gradeRelease ?? "immediate"
  );
  const [flags, setFlags] = useState({
    shuffleQuestions: initial.shuffleQuestions,
    shuffleOptions: initial.shuffleOptions,
    onePerPage: initial.onePerPage,
  });
  const [audience, setAudience] = useState<QuizAudience>(
    initial.audience ?? "class"
  );
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>(
    initial.selectedStudentIds ?? []
  );
  const [loadedStudents, setLoadedStudents] = useState<ClassStudent[] | null>(null);
  const classStudents = students ?? loadedStudents ?? [];
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [studentsError, setStudentsError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [startAt, setStartAt] = useState(() => {
    // ISO values (with Z or an offset) are stored in UTC; the browser converts
    // them to the instructor's own timezone after mount.
    if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(initial.startAt)) return "";
    return initial.startAt;
  });

  useEffect(() => {
    if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(initial.startAt)) {
      setStartAt(toLocalInputValue(initial.startAt));
    }
  }, [initial.startAt]);

  const handleClassChange = (value: string) => {
    setClassId(value);
    setSelectedStudentIds([]);
    setStudentsError(null);
    setLoadedStudents(null);
    if (!value) return;
    setStudentsLoading(true);
    startTransition(async () => {
      const result = await getClassStudentsForQuizAction(value);
      setStudentsLoading(false);
      if (result.error || !result.students) {
        setStudentsError(result.error ?? "Could not load the class students.");
        return;
      }
      setLoadedStudents(result.students);
    });
  };

  const disabled = lockOtherFields;

  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {classes ? (
        <div className="space-y-2">
          <Label htmlFor="quiz-class">Class</Label>
          <Select
            id="quiz-class"
            name="classId"
            options={classes.map((classItem) => ({
              value: classItem.id,
              label: classItem.name,
            }))}
            value={classId}
            onChange={handleClassChange}
            placeholder="Select a class"
          />
        </div>
      ) : null}

      <div className="space-y-2">
        <Label htmlFor="quiz-title">Quiz title</Label>
        <Input
          id="quiz-title"
          name="title"
          required
          maxLength={120}
          disabled={disabled}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Midterm review"
          className="h-11"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="quiz-start">Start time (your local time)</Label>
        <DateTimePicker
          id="quiz-start"
          name="startAt"
          utcName="startAtUtc"
          value={startAt}
          onChange={setStartAt}
          locale={locale}
          disabled={disabled}
        />
        <p className="text-xs leading-5 text-muted-foreground">
          Students see this time converted to their own local timezone.
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="quiz-duration">Duration (minutes)</Label>
        <Input
          id="quiz-duration"
          name="durationMinutes"
          type="number"
          min={1}
          step={1}
          required
          disabled={disabled}
          value={durationMinutes}
          onChange={(event) => setDurationMinutes(event.target.value)}
          className="h-11"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="quiz-join-window">Join window (minutes)</Label>
        <Input
          id="quiz-join-window"
          name="joinWindowMinutes"
          type="number"
          inputMode="numeric"
          min={1}
          max={525600}
          step={1}
          required
          disabled={disabled}
          value={joinWindowMinutes}
          onChange={(event) => setJoinWindowMinutes(event.target.value)}
          className="h-11"
        />
        <p className="text-xs leading-5 text-muted-foreground">
          Any duration you like. Students must enter within this many minutes
          after the scheduled start. Students who miss this window cannot begin
          the quiz.
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="quiz-grade-release">Grade release</Label>
        <Select
          id="quiz-grade-release"
          name="gradeRelease"
          options={GRADE_RELEASE_OPTIONS}
          value={gradeRelease}
          onChange={setGradeRelease}
        />
        <p className="text-xs leading-5 text-muted-foreground">
          With “send later”, students see their score only after you press Send
          grades on the results page.
        </p>
      </div>

      <fieldset className="space-y-3 sm:col-span-2">
        <legend className="text-sm font-medium">Who can take this quiz</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              {
                value: "class",
                label: "Whole class",
                description: "Every enrolled student in the class can see and take this quiz.",
              },
              {
                value: "selected",
                label: "Selected students only",
                description:
                  "Only the students you choose can see and take this quiz. Students see a “Selected students only” tag.",
              },
            ] as const
          ).map((option) => (
            <label
              key={option.value}
              className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${
                audience === option.value
                  ? "border-primary bg-primary/5"
                  : "border-border bg-card hover:bg-muted/70"
              } ${disabled ? "cursor-not-allowed opacity-80" : ""}`}
            >
              <input
                type="radio"
                name="audience"
                value={option.value}
                checked={audience === option.value}
                disabled={disabled}
                onChange={() => {
                  setAudience(option.value);
                  if (option.value === "class") setSelectedStudentIds([]);
                }}
                className="mt-1 size-4 shrink-0 cursor-pointer accent-foreground"
              />
              <span>
                <span className="block text-sm font-medium">{option.label}</span>
                <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                  {option.description}
                </span>
              </span>
            </label>
          ))}
        </div>
        {lockOtherFields ? (
          <p className="text-xs leading-5 text-muted-foreground">
            After the first attempt starts, you can still change who can take
            the quiz.
          </p>
        ) : null}
        {audience === "selected" ? (
          classes && !classId ? (
            <p className="rounded-xl border border-dashed border-border p-3 text-sm text-muted-foreground">
              Choose a class first, then pick the students.
            </p>
          ) : (
            <div className="space-y-2 rounded-xl border border-border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">Choose students</p>
                {studentsLoading ? (
                  <p className="text-xs text-muted-foreground">Loading class students...</p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {classStudents.length} students in this class
                  </p>
                )}
              </div>
              {studentsError ? (
                <p role="alert" className="text-sm text-destructive">
                  {studentsError}
                </p>
              ) : null}
              <StudentPicker
                students={classStudents}
                selectedIds={selectedStudentIds}
                onChange={setSelectedStudentIds}
              />
            </div>
          )
        ) : null}
      </fieldset>

      <fieldset className="space-y-3 sm:col-span-2">
        <legend className="text-sm font-medium">Question display</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {checkboxes.map((checkbox) => (
            <label
              key={checkbox.name}
              className={`flex items-start gap-3 rounded-xl border border-border bg-card p-3 transition-colors ${
                disabled ? "opacity-60" : "cursor-pointer hover:bg-muted/70"
              }`}
            >
              <input
                type="checkbox"
                name={checkbox.name}
                checked={flags[checkbox.valueKey]}
                disabled={disabled}
                onChange={(event) =>
                  setFlags((current) => ({
                    ...current,
                    [checkbox.valueKey]: event.target.checked,
                  }))
                }
                className="mt-1 size-4 shrink-0 cursor-pointer accent-foreground"
              />
              <span>
                <span className="block text-sm font-medium">
                  {checkbox.label}
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                  {checkbox.description}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
