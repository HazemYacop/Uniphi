export type LeaderboardEntry = {
  rank: number;
  display_name: string;
  xp: number;
  level: number;
  avatar_url: string | null;
  is_current_user: boolean;
};

export type LeaderboardProfile = {
  xp: number;
  optIn: boolean;
  name: string | null;
};

export const LEADERBOARD_PAGE_SIZE = 25;
