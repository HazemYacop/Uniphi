import { runAction } from "./client";

export async function requestEmailChangeAction(newEmail: string) {
  return runAction("email-change-request", { newEmail });
}

export async function verifyEmailChangeAction(otp: string) {
  return runAction("email-change-verify", { otp });
}
