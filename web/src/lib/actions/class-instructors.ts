import { runAction } from "./client";

export type ClassInstructorActionState = { error: string | null; success?: string | null };

export async function addClassInstructorAction(_prev: unknown, formData: FormData) {
  return runAction("class-add-instructor", formData);
}

export async function cancelClassInstructorInviteAction(_prev: unknown, formData: FormData) {
  return runAction("class-cancel-invite", formData);
}

export async function respondClassInviteAction(classId: string, accept: boolean) {
  return runAction("class-respond-invite", { classId, accept });
}

export async function removeClassInstructorAction(_prev: unknown, formData: FormData) {
  return runAction("class-remove-instructor", formData);
}

export async function transferClassOwnershipAction(_prev: unknown, formData: FormData) {
  return runAction("class-transfer-ownership", formData);
}
