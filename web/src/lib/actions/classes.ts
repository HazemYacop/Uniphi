import { runAction } from "./client";

export async function createClassAction(_prev: unknown, formData: FormData) {
  return runAction("class-create", formData);
}

export async function joinClassAction(_prev: unknown, formData: FormData) {
  return runAction("class-join", formData);
}

export async function leaveClassAction(_prev: unknown, formData: FormData) {
  return runAction("class-leave", formData);
}
