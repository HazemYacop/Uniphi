import { runAction } from "./client";

export type DeleteAccountActionState = { error: string | null };

export async function deleteAccountAction(_prev: DeleteAccountActionState, formData: FormData) {
  return runAction("account-delete", formData);
}
