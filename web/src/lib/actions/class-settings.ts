import { runAction } from "./client";

export type ClassSettingsActionState = { error: string | null; success?: string | null };

export async function updateClassNameAction(_prev: unknown, formData: FormData) {
  return runAction("class-update-name", formData);
}

export async function updateClassBackgroundAction(_prev: unknown, formData: FormData) {
  return runAction("class-update-background", formData);
}

export async function updateClassRequirementsAction(_prev: unknown, formData: FormData) {
  return runAction("class-update-requirements", formData);
}

export async function deleteClassAction(_prev: unknown, formData: FormData) {
  return runAction("class-delete", formData);
}
