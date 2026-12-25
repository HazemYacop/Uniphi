import { runAction } from "./client";

export type ComplaintActionState = {
  error: string | null;
  success?: string | null;
  complaintId?: string | null;
};

export async function createComplaintAction(_prev: unknown, formData: FormData) {
  return runAction("complaint-create", formData);
}

export async function sendComplaintMessageAction(_prev: unknown, formData: FormData) {
  return runAction("complaint-send", formData);
}

export async function setComplaintStatusAction(_prev: unknown, formData: FormData) {
  return runAction("complaint-set-status", formData);
}

export async function markComplaintReadAction(complaintId: string) {
  return runAction("complaint-mark-read", { complaintId });
}
