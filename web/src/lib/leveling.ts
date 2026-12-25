export const XP_NAME = "Phi";
export const XP_SYMBOL = "Φ";

/**
 * Level curve: level 1 starts at 0 Phi, and each level needs 50 more Phi than
 * the one before it. Mirrors `public.get_leaderboard` in the database.
 */
export function levelFromXp(xp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, Math.floor(xp)) / 50)) + 1;
}

export function xpForLevel(level: number): number {
  const safeLevel = Math.max(1, level);
  return (safeLevel - 1) ** 2 * 50;
}

/** Levels are shown by number only, for example "Level 2". */
export function levelTitle(level: number): string {
  return `Level ${Math.max(1, level)}`;
}

export type LevelProgress = {
  level: number;
  title: string;
  xp: number;
  levelStart: number;
  nextLevelXp: number;
  intoLevel: number;
  levelSpan: number;
  percent: number;
  xpToNext: number;
};

export function getLevelProgress(xp: number): LevelProgress {
  const safeXp = Math.max(0, Math.floor(xp));
  const level = levelFromXp(safeXp);
  const levelStart = xpForLevel(level);
  const nextLevelXp = xpForLevel(level + 1);
  const levelSpan = Math.max(1, nextLevelXp - levelStart);
  const intoLevel = safeXp - levelStart;

  return {
    level,
    title: levelTitle(level),
    xp: safeXp,
    levelStart,
    nextLevelXp,
    intoLevel,
    levelSpan,
    percent: Math.min(100, Math.round((intoLevel / levelSpan) * 100)),
    xpToNext: Math.max(0, nextLevelXp - safeXp),
  };
}
