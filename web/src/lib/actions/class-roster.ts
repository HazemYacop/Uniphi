import { runAction } from "./client";

export type RosterActionState = { error: string | null; success?: string | null };

export async function removeStudentFromClassAction(_prev: unknown, formData: FormData) {
  return runAction("class-remove-student", formData);
}
