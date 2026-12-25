import { runAction } from "./client";

export type LeaderboardActionState = { error: string | null; success?: string | null };

export async function joinLeaderboardAction(_prev: unknown, formData?: FormData) {
  return runAction("leaderboard-join", formData instanceof FormData ? formData : {});
}

export async function updateLeaderboardNameAction(_prev: unknown, formData: FormData) {
  return runAction("leaderboard-update-name", formData);
}

export async function leaveLeaderboardAction() {
  return runAction("leaderboard-leave", {});
}
