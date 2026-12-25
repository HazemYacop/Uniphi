import { runAction } from "./client";

export type ProfileImageActionState = {
  error: string | null;
  success?: string | null;
  avatarUrl?: string | null;
};

export async function uploadProfileImageAction(_prev: unknown, formData: FormData) {
  return runAction("profile-upload-image", formData);
}

export async function deleteProfileImageAction(_prev: unknown, formData?: FormData) {
  return runAction("profile-delete-image", formData instanceof FormData ? formData : {});
}

export async function updateProfileAction(_prev: unknown, formData: FormData) {
  return runAction("profile-update", formData);
}
