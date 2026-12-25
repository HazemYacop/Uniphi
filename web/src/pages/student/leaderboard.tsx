import { useSearchParams } from "react-router-dom";
import LeaderboardClient from "@/components/leaderboard/leaderboard-client";
import { PageLoading } from "@/components/layout/loading";
import { usePageData } from "@/lib/use-page-data";
import { createTranslator, getLocaleSync } from "@/lib/i18n";
import type { LeaderboardEntry } from "@/lib/leaderboard";

type LeaderboardData = {
  entries: LeaderboardEntry[];
  total: number;
  currentPage: number;
  pageCount: number;
  profile: { xp: number; optIn: boolean; name: string | null };
  myRank: { rank: number; total: number; xp: number } | null;
};

export default function StudentLeaderboardPage() {
  const [searchParams] = useSearchParams();
  const parsed = Number.parseInt(searchParams.get("page") ?? "1", 10);
  const page = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  const { data, loading, error, reload } = usePageData<LeaderboardData>(
    `/api/student/leaderboard?page=${page}`
  );
  const locale = getLocaleSync();
  const t = createTranslator(locale);

  if (loading) return <PageLoading />;
  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center">
        <p className="font-semibold text-destructive">{error ?? "Could not load the leaderboard."}</p>
        <button
          type="button"
          className="mt-4 h-10 cursor-pointer rounded-xl border border-border bg-background px-4 text-sm font-medium hover:bg-muted"
          onClick={reload}
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <LeaderboardClient
      entries={data.entries ?? []}
      total={data.total ?? 0}
      currentPage={data.currentPage ?? 1}
      pageCount={data.pageCount ?? 1}
      basePath="/student/leaderboard"
      canOptIn
      optIn={data.profile?.optIn ?? false}
      displayName={data.profile?.name ?? ""}
      xp={data.profile?.xp ?? 0}
      myRank={data.myRank ?? null}
      strings={{
        workspace: t("nav.workspace"),
        title: t("leaderboard.title"),
        subtitle: t("leaderboard.subtitle"),
        join: t("leaderboard.join"),
        leave: t("leaderboard.leave"),
        nameLabel: t("leaderboard.nameLabel"),
        nameHint: t("leaderboard.nameHint"),
        anonymousHint: t("leaderboard.anonymousHint"),
        optInHint: t("leaderboard.optInHint"),
        yourRank: t("leaderboard.yourRank"),
        empty: t("leaderboard.empty"),
        you: t("leaderboard.you"),
        level: t("leaderboard.level"),
        rename: t("leaderboard.rename"),
        close: t("common.close"),
        cancel: t("common.cancel"),
        save: t("common.save"),
        notRanked: t("leaderboard.notRanked"),
        leaveTitle: t("leaderboard.leaveTitle"),
        leaveDescription: t("leaderboard.leaveDescription"),
        formula: t("leaderboard.formula"),
        note: t("leaderboard.commonClassesNote"),
        champion: t("leaderboard.champion"),
        runnerUp: t("leaderboard.runnerUp"),
        thirdPlace: t("leaderboard.thirdPlace"),
        anonymous: t("leaderboard.anonymous"),
      }}
    />
  );
}
