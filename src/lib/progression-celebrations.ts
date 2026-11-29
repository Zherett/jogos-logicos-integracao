// Helpers browser-safe para celebrações de progressão (Level-Up, Rank-Up, Novo Recorde)
// e consolidação das estatísticas reais por jogo entre PlayFab e cache local.

import type { GameId, GameStats } from "./game-storage.ts";
import { TOURNAMENT_RANKS, type TournamentRankId } from "./weekly-tournament.ts";

export const CELEBRATION_EVENT_NAME = "desafios:progression-celebration";

export interface LevelUpCelebrationPayload {
  kind: "level_up";
  fromLevel: number;
  toLevel: number;
  previousXp: number;
  newXp: number;
  earnedXp: number;
  /** Porcentagem atual dentro do novo nível (0..100). */
  newLevelPercent: number;
}

export interface RankUpCelebrationPayload {
  kind: "rank_up";
  fromRankId: TournamentRankId;
  toRankId: TournamentRankId;
  previousPoints: number;
  newPoints: number;
  earnedRankedPoints: number;
  earnedXp: number;
}

export interface NewRecordCelebrationPayload {
  kind: "new_record";
  gameId: GameId;
  gameName: string;
  previousScore: number;
  newScore: number;
  previousHolderNicks: string[];
  playerNick: string;
  bonusCareerPoints?: number;
}

export type ProgressionCelebrationPayload =
  | LevelUpCelebrationPayload
  | RankUpCelebrationPayload
  | NewRecordCelebrationPayload;

const CELEBRATION_PRIORITY: Record<ProgressionCelebrationPayload["kind"], number> = {
  new_record: 0,
  rank_up: 1,
  level_up: 2,
};

export function sortCelebrationsByPriority(
  items: readonly ProgressionCelebrationPayload[],
): ProgressionCelebrationPayload[] {
  return [...items].sort((a, b) => CELEBRATION_PRIORITY[a.kind] - CELEBRATION_PRIORITY[b.kind]);
}

export function dispatchProgressionCelebration(payload: ProgressionCelebrationPayload): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(
      new CustomEvent<ProgressionCelebrationPayload>(CELEBRATION_EVENT_NAME, {
        detail: payload,
      }),
    );
  } catch {
    /* ignore */
  }
}

export function getTournamentRankOrderIndex(rankId: TournamentRankId): number {
  return TOURNAMENT_RANKS.findIndex((r) => r.id === rankId);
}

export function detectRankUpTransition(args: {
  previousRankId: TournamentRankId;
  nextRankId: TournamentRankId;
  previousPoints: number;
  newPoints: number;
  earnedRankedPoints: number;
  earnedXp: number;
}): RankUpCelebrationPayload | null {
  const prevIdx = getTournamentRankOrderIndex(args.previousRankId);
  const nextIdx = getTournamentRankOrderIndex(args.nextRankId);
  if (prevIdx < 0 || nextIdx < 0 || nextIdx <= prevIdx) {
    return null;
  }
  return {
    kind: "rank_up",
    fromRankId: args.previousRankId,
    toRankId: args.nextRankId,
    previousPoints: Math.max(0, Math.floor(args.previousPoints)),
    newPoints: Math.max(0, Math.floor(args.newPoints)),
    earnedRankedPoints: Math.max(0, Math.floor(args.earnedRankedPoints)),
    earnedXp: Math.max(0, Math.floor(args.earnedXp)),
  };
}

export function detectLevelUpTransition(args: {
  previousPlayerId: string | null;
  nextPlayerId: string | null;
  previousLevel: number;
  nextLevel: number;
  previousXp: number;
  nextXp: number;
  newLevelPercent: number;
}): LevelUpCelebrationPayload | null {
  if (!args.previousPlayerId || !args.nextPlayerId || args.previousPlayerId !== args.nextPlayerId) {
    return null;
  }
  const fromLevel = Math.max(1, Math.floor(args.previousLevel));
  const toLevel = Math.max(1, Math.floor(args.nextLevel));
  if (toLevel <= fromLevel) {
    return null;
  }
  const prevXp = Math.max(0, Math.floor(args.previousXp));
  const nextXp = Math.max(0, Math.floor(args.nextXp));
  const earnedXp = Math.max(0, nextXp - prevXp);
  const clampedPct = Number.isFinite(args.newLevelPercent)
    ? Math.max(0, Math.min(100, Math.round(args.newLevelPercent)))
    : 0;
  return {
    kind: "level_up",
    fromLevel,
    toLevel,
    previousXp: prevXp,
    newXp: nextXp,
    earnedXp,
    newLevelPercent: clampedPct,
  };
}

export interface CloudGameStatLike {
  game_id: string;
  plays?: number;
  best_score?: number;
  best_level?: number;
}

/**
 * Consolida as estatísticas de um jogo específico combinando os dados sincronizados
 * da conta (auth.stats / PlayFab) com o cache local (localStorage), garantindo que
 * a página de detalhes do jogo exiba o mesmo número real de partidas do perfil.
 */
export function resolveEffectivePersonalGameStats(
  gameId: GameId,
  localStats?: Partial<GameStats> | null,
  cloudStats?: readonly CloudGameStatLike[] | null,
): { bestScore: number; bestLevel: number; plays: number } {
  const localBestScore = Math.max(0, Math.floor(Number(localStats?.bestScore) || 0));
  const localBestLevel = Math.max(1, Math.floor(Number(localStats?.bestLevel) || 1));
  const localPlays = Math.max(0, Math.floor(Number(localStats?.plays) || 0));

  if (!Array.isArray(cloudStats) || cloudStats.length === 0) {
    return {
      bestScore: localBestScore,
      bestLevel: localBestLevel,
      plays: localPlays,
    };
  }

  let cloudPlays = 0;
  let cloudBestScore = 0;
  let cloudBestLevel = 1;
  let foundCloudRow = false;

  for (const row of cloudStats) {
    if (!row || row.game_id !== gameId) continue;
    foundCloudRow = true;
    cloudPlays += Math.max(0, Math.floor(Number(row.plays) || 0));
    cloudBestScore = Math.max(cloudBestScore, Math.max(0, Math.floor(Number(row.best_score) || 0)));
    cloudBestLevel = Math.max(cloudBestLevel, Math.max(1, Math.floor(Number(row.best_level) || 1)));
  }

  if (!foundCloudRow) {
    return {
      bestScore: localBestScore,
      bestLevel: localBestLevel,
      plays: localPlays,
    };
  }

  return {
    bestScore: Math.max(localBestScore, cloudBestScore),
    bestLevel: Math.max(localBestLevel, cloudBestLevel),
    plays: Math.max(localPlays, cloudPlays),
  };
}
