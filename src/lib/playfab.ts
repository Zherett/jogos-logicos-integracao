// Microsoft Azure PlayFab integration module
// Handles player authentication (Username + Password without email), UserData,
// Statistics, Leaderboards (General XP, Per-Game, Per-School), and ADM Config / Scheduled Resets.

import {
  ALL_GAME_IDS,
  clearLocalStats,
  GAME_NAMES,
  loadStats,
  updateBest,
  type GameId,
} from "./game-storage.ts";
import {
  clearUnlocked,
  DEFAULT_ENABLED_GAMES,
  loadAdminConfig,
  saveAdminConfig,
  saveUnlocked,
  type PlatformAdminConfig,
  type ResetHistoryEntry,
} from "./game-codes.ts";
import {
  computeNextAnnualActivitySeasonDates,
  computeNextMonthlyTournamentDates,
  computeSeasonDates,
  extendSeasonDate,
} from "./season-cycle.ts";
import {
  ensureLevel5InitialLetterUnlock,
  mergeMonotonicCountRecords,
  mergeStorePurchaseHistory,
  type StorePurchaseRecord,
} from "./cosmetics-catalog.ts";
import {
  deserializeCardsCatalogChunks,
  MAX_CARDS_CHUNKS,
  serializeCardsCatalogChunks,
  type CardDefinition,
} from "./cards-catalog.ts";
import {
  mergeAdminConfigForCloudWrite,
  type AdminConfigWriteDomain,
  type MergeAdminConfigWriteOptions,
} from "./admin-config-guard.ts";
import { safeLocalStorageSet } from "./storage-guard.ts";
import {
  __setOfficialClockOffsetForTests,
  getCoariDateKey,
  getOfficialNow,
  registerOfficialClockWakeHandler,
  syncOfficialClock,
} from "./official-time.ts";
import {
  computeRateLimitBackoffMs,
  getResponseHeaderSafe,
  MAX_RATE_LIMIT_RETRIES,
  shouldRetryEndpointOnRateLimit,
  waitRateLimitDelay,
} from "./rate-limit.ts";
import {
  clearServerVerifiedAdminTickets,
  fetchTitleDataAdminConfig,
  isServerVerifiedAdminTicket,
  purgeStudentViaCloudScript,
  saveAdminConfigViaCloudScript,
  serverOpenCardPack,
  serverOpenChest,
  serverPurchaseCardPack,
  serverPurchaseCosmetic,
  verifyAdminSessionCloud,
  type PurgeStudentCloudResult,
  type SaveAdminConfigCloudResult,
  type ServerEconomyResult,
  type VerifyAdminSessionResult,
} from "./playfab/cloudscript-v3.ts";
import {
  getGameBestStatName,
  getSeasonXpStatName,
  pruneExpiredInboxReceiptsFromData,
  splitIntoPlayFabKeyBatches,
  splitRecordIntoPlayFabBatches,
} from "./playfab/quotas.ts";
export {
  clearServerVerifiedAdminTickets,
  fetchTitleDataAdminConfig,
  getGameBestStatName,
  getSeasonXpStatName,
  isServerVerifiedAdminTicket,
  pruneExpiredInboxReceiptsFromData,
  purgeStudentViaCloudScript,
  saveAdminConfigViaCloudScript,
  serverOpenCardPack,
  serverOpenChest,
  serverPurchaseCardPack,
  serverPurchaseCosmetic,
  splitIntoPlayFabKeyBatches,
  splitRecordIntoPlayFabBatches,
  verifyAdminSessionCloud,
  type PurgeStudentCloudResult,
  type SaveAdminConfigCloudResult,
  type ServerEconomyResult,
  type VerifyAdminSessionResult,
};
import type { PlayerAvatarConfig } from "./avatar.ts";
import {
  abbreviateStudentName,
  adjustXpForGameMode,
  advanceLevelStageOnMatch,
  ageFrom,
  applyDailyXpCap,
  calculatePlayerLevel,
  computeBadges,
  evaluateLeaderboardRankChanges,
  formatFullNameUpper,
  fullNameSlug,
  getLocalDateKey,
  isEtapa3OrOlder,
  is5thGradeSchool,
  isMatchVictory,
  isOfficialSemedSchool,
  isValidSchool,
  levelFromXp,
  levelTitle,
  matchesRankingCategory,
  nickSlug,
  normalizeBirthdatePasswordInput,
  passwordFromBirthdate,
  playfabUsernameFromNick,
  prunePlayerProfileArrays,
  isAdminOrTestAccount,
  isPioneerExcludedAccount,
  isReservedPlayerNick,
  isOlderThanEtapa1,
  schoolNeedsGrade,
  SCHOOLS,
  schoolSlug,
  stageForPlayer,
  stageForProfile,
  stageFromBirthdate,
  studentCustomId,
  syncLevelStageProgress,
  TOURNAMENT_DAILY_ENTRIES_LIMIT,
  TOURNAMENT_DAILY_EXTRA_XP_CAP,
  TOURNAMENT_XP_PER_ENTRY,
  X1_DAILY_EXTRA_XP_CAP,
  xpFromMatch,
  type AgeStageId,
  type Badge,
  type LevelStageProgress,
  type RankingFilterCategory,
  type RankHistoryState,
  type RankTrendDirection,
  type TournamentMedal,
  type TurmaCode,
  createTurmaChangeRequest,
  resolveTurmaChangeRequest,
  getPreviousDateKey,
} from "./player-profile.ts";
import {
  calculateEventXpMultiplier,
  getEffectiveDailyXpCap,
  getActiveEventBonuses,
  getActiveSpecialEvents,
  getActiveRecurringEvents,
  getEventCycleKey,
  loadSpecialEvents,
  loadRecurringEvents,
} from "./custom-events.ts";
import {
  aggregateStatsByGame,
  evaluatePlayerMedals,
  getAllAvailableMedals,
  getDistinctFlawlessGames,
  getDistinctGamesPlayed,
  getEffectivePlayerProgression,
  getEnabledGameIdsSet,
  getCurrentActiveStreakDays,
  getPlayerStreakDays,
  getTop5TotalWeeks,
  getTop1ConsecutiveWeeks,
  isFlawlessMatch,
  isMedalPreservedOnBetaEnd,
  isMedalPreservedOnSeasonEnd,
  isX1ExclusiveMedal,
  MEDAL_XP_REWARDS,
  type PlayerUnlockedMedal,
  type MedalDefinition,
  type AdminMedalNotification,
} from "./medals-catalog.ts";
import {
  removePlayerFromGameRecords,
  seedRecordsFromRegistry,
} from "./game-records.ts";
import {
  applyRetroactiveMedalCoins,
  awardCareerPoints,
  awardCoins,
  calculateRetroactiveMedalCoins,
  revokeCareerPoints,
  checkAndApplyDailyLoginPoints,
  checkAndApplyFirstGameOfDayPoints,
  checkLevelPromotionPoints,
  checkTournamentTierPromotion,
  ensurePlayerCareerPointsInitialized,
  MEDAL_COINS_REWARDS,
  MEDAL_POINTS_REWARDS,
  RECORD_PERSONAL_POINTS,
  RECORD_STAGE_MAX_POINTS,
  X1_WIN_POINTS,
  FLAWLESS_MATCH_POINTS,
  RANKED_WIN_POINTS,
} from "./career-points.ts";
import {
  applyRetroactiveDay1CheckIn,
  canAccessDailyRoutine,
  claimDailyRewardForProfile,
  evaluateRetroactiveDay1CheckIn,
  type ClaimDailyRewardResult,
} from "./daily-rewards.ts";
import {
  claimDailyMissionForProfile,
  mergeDailyMissionProgress,
  pickLeastPlayedGameForPlayer,
  recordMatchIntoDailyMissions,
  type ClaimMissionResult,
  type DailyMissionProgressState,
} from "./daily-missions.ts";
import {
  claimWeeklyMissionForProfile,
  mergeWeeklyMissionProgress,
  recordMatchIntoWeeklyMissions,
  type ClaimWeeklyMissionResult,
  type WeeklyMissionProgressState,
} from "./weekly-missions.ts";
import { applyRemotePresenceHeartbeat, removePlayerFromPresence } from "./presence.ts";
import {
  deductTournamentRecordPoints,
  removePlayerFromTournament,
  resolveCanonicalTournamentPoints,
  getTournamentRank,
  getTournamentStoreRecord,
  getWeekInfo,
  finalizeRankedSeasonAndAwardMedalsViaInbox,
  parseTournamentSharedGroupRecords,
  pushSingleTournamentPlayerToPlayFab,
  syncWeeklyTournamentWithPlayFab,
  upsertTournamentRecordForPlayer,
  TOURNAMENT_DAILY_FREE_ENTRIES,
  TOURNAMENT_RANKS,
  RANKED_MASTERY_MEDAL_BY_RANK,
  type TournamentPlayerRecord,
} from "./weekly-tournament.ts";
import {
  createInboxMessage,
  INBOX_RETENTION_LIMIT,
  recordDeviceSecurityAlert,
  ADMIN_NOTIFICATIONS_SHARED_GROUP_ID,
  mergeStudentReads,
  mergeStudentClaims,
  sendAdminBroadcastMessage,
} from "./inbox-messages.ts";
import { checkEventObjectiveMet, getEventActivationKey } from "./custom-events.ts";
import {
  computeMedalPioneers,
  getCachedMedalPioneers,
  invalidatePioneersCache,
  mergePersistedMedalPioneers,
} from "./medal-pioneers.ts";
import {
  getPlayerRawLedgerEntries,
  mergePlayerScoreLedgerEntries,
  recordScoreLedgerEntry,
  type ScoreLedgerEntry,
} from "./score-history-ledger.ts";
import {
  mergeDungeonStates,
  recordExternalMatchForDungeonStamina,
  type PlayerDungeonState,
} from "./dungeon-engine.ts";

const SESSION_KEY = "desafios-playfab-session-v1";
const REGISTRY_KEY = "desafios-playfab-registry-v1";
const ADMIN_AUTH_KEY = "desafios-playfab-admin-auth-v1";
const ADMIN_PIN_KEY = "desafios-playfab-admin-pin-v1";
export const ROSTER_SHARED_GROUP_ID = "SEMED_STUDENT_ROSTER_V1";
export const MAX_LEGIT_LOGIC_SCORE = 480;

export function sanitizeGameBestScore(
  gameId: GameId | string | undefined,
  score: number | undefined,
): number {
  const val =
    typeof score === "number" && !Number.isNaN(score) ? Math.max(0, Math.floor(score)) : 0;
  if (gameId === "logica" && val > MAX_LEGIT_LOGIC_SCORE) {
    return 0;
  }
  return val;
}
export const ADMIN_CONFIG_SHARED_GROUP_ID = "SEMED_PLATFORM_CONFIG_V1";

/**
 * Retorna a chave canônica oficial para o registro do aluno no grupo compartilhado SEMED_STUDENT_ROSTER_V1.
 * O formato canônico é RIGOROSAMENTE `stu_${nickNormalized}`.
 * NUNCA utiliza PlayFabId ou outros IDs como chave do Shared Group para prevenir duplicatas e conflitos.
 */
export function getStudentRosterCloudKey(profileOrSlug: Partial<PlayerProfile> | string | undefined | null): string {
  if (!profileOrSlug) return "stu_desconhecido";
  if (typeof profileOrSlug === "string") {
    const clean = nickSlug(profileOrSlug.replace(/^stu_/, ""));
    return `stu_${clean}`;
  }
  const rawNick = profileOrSlug.nickNormalized || profileOrSlug.nick || profileOrSlug.id || "";
  const clean = nickSlug(String(rawNick).replace(/^stu_/, ""));
  return `stu_${clean}`;
}
export const TOMBSTONES_STORAGE_KEY = "desafios:deleted-students-tombstones-v1";
const inMemoryTombstones = new Set<string>();

export function loadTombstones(): Set<string> {
  if (typeof window === "undefined") return inMemoryTombstones;
  try {
    const raw = window.localStorage.getItem(TOMBSTONES_STORAGE_KEY);
    if (!raw) return inMemoryTombstones;
    const arr = JSON.parse(raw);
    const set = new Set(
      Array.isArray(arr) ? arr.map((s: string) => String(s).toLowerCase().trim()) : [],
    );
    for (const item of inMemoryTombstones) set.add(item);
    return set;
  } catch {
    return inMemoryTombstones;
  }
}

export function saveTombstones(set: Set<string>): void {
  for (const item of set) inMemoryTombstones.add(item);
  if (typeof window === "undefined") return;
  safeLocalStorageSet(TOMBSTONES_STORAGE_KEY, JSON.stringify(Array.from(set)));
}

export function addTombstone(slugOrId?: string | null): void {
  if (!slugOrId) return;
  const set = loadTombstones();
  set.add(slugOrId.trim().toLowerCase());
  saveTombstones(set);
}

export function isTombstoned(slugOrId?: string | null): boolean {
  if (!slugOrId) return false;
  const set = loadTombstones();
  return set.has(slugOrId.trim().toLowerCase());
}

export interface EventProgressData {
  cycleKey: string;
  matchesCount?: number;
  winsCount?: number;
  rankedMatchesCount?: number;
  matchesByGame?: Record<string, number>;
  xpEarned?: number;
  xpByGame?: Record<string, number>;
  bestScoreByGame?: Record<string, number>;
  bestLevelByGame?: Record<string, number>;
  flawlessCount?: number;
  flawlessByGame?: Record<string, number>;
  x1Wins?: number;
  maxCombo?: number;
  dailyCapDaysCount?: number;
  lastDailyCapDate?: string;
  teamMatchesCount?: number;
  distinctGamesPlayed?: string[];
}

function mergeInboxRewardTimestamps(
  ...sources: Array<Record<string, string> | undefined | null>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const src of sources) {
    if (!src || typeof src !== "object") continue;
    for (const [msgId, iso] of Object.entries(src)) {
      if (!msgId || typeof iso !== "string" || !iso) continue;
      if (!out[msgId] || iso < out[msgId]) {
        out[msgId] = iso;
      }
    }
  }
  return out;
}

function mergeDateScopedDailyCounter(
  todayKey: string,
  entries: Array<{ date?: string; value?: number }>,
): number {
  const latestDate = entries
    .map((e) => e.date)
    .filter((d): d is string => Boolean(d))
    .sort()
    .pop();
  if (!latestDate || latestDate < todayKey) return 0;
  return Math.max(
    0,
    ...entries.map((e) => (e.date === latestDate ? Math.max(0, e.value ?? 0) : 0)),
  );
}

export interface LgpdConsentRecord {
  acceptedAt: string;
  policyVersion: string;
  guardianDeclared: boolean;
}

export interface SeasonMedalBaseline {
  seasonId: number;
  resetAt: string;
  matchesPlayed: number;
  wins: number;
  normalMatches: number;
  dailyMissionsCompleted: number;
  weeklyMissionsCompleted: number;
  x1Wins: number;
  x1Matches: number;
  x1SameSchoolWins: number;
  x1OtherSchoolWins: number;
  lifetimeCoins: number;
  coinsSpentTotal: number;
  cosmeticsPurchasedCount: number;
  chestsOpenedTotal: number;
  byGame: Record<string, { plays: number; wins: number; flawlessWins: number }>;
  seasonPlayedGames: string[];
  seasonFlawlessGames: string[];
  seasonBestLevelByGame: Record<string, number>;
  seasonBestScoreByGame: Record<string, number>;
}

export interface PlayerProfile {
  id: string;
  playfabId?: string;
  nick: string;
  nickNormalized: string;
  full_name: string;
  school: string;
  grade: string | null;
  turma?: string | null;
  pendingTurmaRequest?: string | null;
  birthdate: string;
  ageStage?: AgeStageId;
  xp: number;
  seasonXp: number;
  level: number;
  levelStageProgress?: LevelStageProgress;
  wins: number;
  x1Wins?: number;
  x1Losses?: number;
  x1Draws?: number;
  x1Matches?: number;
  x1WinStreak?: number;
  x1BestWinStreak?: number;
  x1LossStreak?: number;
  x1Comeback3Unlocked?: boolean;
  x1Comeback5Unlocked?: boolean;
  x1SameSchoolWins?: number;
  x1OtherSchoolWins?: number;
  weeklyX1Wins?: number;
  weeklyX1WeekKey?: string;
  avatar?: PlayerAvatarConfig;
  matchesPlayed: number;
  totalMatches?: number;
  totalPlays?: number;
  distinctGamesPlayed?: number;
  dailyXp?: number;
  dailyX1Xp?: number;
  dailyTournamentXp?: number;
  dailyTournamentEntries?: number;
  tournamentPoints?: number;
  bestTournamentPoints?: number;
  tournamentPointsSpentSeason?: number;
  tournamentRankId?: string;
  tournamentWeekKey?: string;
  dailyXpDate?: string;
  dailyPostCapMatches?: number;
  dailyPostCapDate?: string;
  dailyMissionsCompleted?: number;
  weeklyMissionsCompleted?: number;
  dailyCheckInCount?: number;
  lastDailyRewardClaimDate?: string;
  dailyMissionProgress?: DailyMissionProgressState;
  weeklyMissionProgress?: WeeklyMissionProgressState;
  retroactiveMedalCoinsGrantedAt?: string;
  retroactiveDay1GrantedAt?: string;
  coinRewardedMedalIds?: Record<string, number>;
  seasonMedalBaseline?: SeasonMedalBaseline;
  streakDays?: number;
  lastActiveDate?: string;
  activeDates?: string[];
  totalActiveDaysCount?: number;
  pointsBalance?: number;
  pointsSpentTotal?: number;
  careerPoints?: number;
  coins?: number;
  lifetimeCoins?: number;
  peakCoins?: number;
  coinsSpentTotal?: number;
  purchasedCosmeticIds?: string[];
  purchasedPackCounts?: Record<string, number>;
  storeCoinsSpentByItem?: Record<string, number>;
  storePurchaseHistory?: StorePurchaseRecord[];
  chestsOpenedTotal?: number;
  packsOpenedTotal?: number;
  unlockedAvatars?: string[];
  equippedAvatar?: { id: string; secondaryId?: string; color?: string };
  level5InitialAvatarGrantedId?: string;
  unlockedAuras?: string[];
  equippedAuraId?: string;
  cards?: Record<string, number>;
  unopenedPacks?: Record<string, number>;
  unopenedChests?: Record<string, number>;
  dungeonState?: PlayerDungeonState;
  claimedInboxRewardIds?: string[];
  claimedInboxRewardTimestamps?: Record<string, string>;
  claimedRankedMilestones?: string[];
  claimedPromoCodeIds?: string[];
  claimedPromoBatchIds?: string[];
  claimedEventRewardKeys?: string[];
  lastDailyLoginPointsDate?: string;
  lastDailyFirstGamePointsDate?: string;
  achievedTournamentTiers?: string[];
  achievedLevelsPoints?: number[];
  tournamentMedals?: TournamentMedal[];
  unlockedMedals?: PlayerUnlockedMedal[];
  scoreLedger?: ScoreLedgerEntry[];
  eventProgress?: Record<string, EventProgressData>;
  stats?: GameStatRow[];
  badges: Badge[];
  isAdmin?: boolean;
  seasonId: number;
  rankedSeasonId?: number;
  activeSessionId?: string;
  activeSessionUpdatedAt?: string;
  lastKnownActivityAt?: string;
  createdAt?: string;
  lgpdConsent?: LgpdConsentRecord;
  deletedAt?: string;
  deleteScheduledPermanentAt?: string;
}

export interface GameStatRow {
  game_id: GameId;
  mode?: string;
  plays: number;
  wins: number;
  flawless_wins?: number;
  last_wrong?: number;
  best_score: number;
  best_level: number;
  last_played_at?: string;
  player_id?: string;
  updated_at?: string;
}

export interface SignUpData {
  nick: string;
  password?: string;
  fullName: string;
  school: string;
  grade: string | null;
  turma?: string | null;
  birthdate?: string;
  ageStage?: AgeStageId;
  lgpdConsent?: LgpdConsentRecord;
}

export interface LeaderboardEntry {
  rank: number;
  playerId: string;
  playfabId?: string;
  nick: string;
  nickNormalized?: string;
  fullName: string;
  school: string;
  grade: string | null;
  turma?: string | null;
  age: number;
  stage: AgeStageId;
  stageLabel: string;
  level: number;
  rankTitle: string;
  rankEmoji: string;
  value: number; // Points, Medals, XP, or Best Score depending on board
  careerPoints?: number;
  pointsBalance?: number;
  medalsCount?: number;
  xpValue?: number;
  wins: number;
  rankTrend?: RankTrendDirection;
  equippedAvatar?: { id: string; secondaryId?: string; color?: string };
  equippedAuraId?: string;
  unlockedAvatars?: string[];
  unlockedAuras?: string[];
  previousRank?: number;
  isCurrentPlayer?: boolean;
  activeSessionUpdatedAt?: string;
  lastKnownActivityAt?: string;
}

/**
 * Seleciona o maior timestamp ISO real (com hora/minuto, ignorando datas puras YYYY-MM-DD)
 * entre múltiplas fontes de sessão/atividade.
 */
function pickLatestIsoTimestamp(
  ...values: Array<string | number | undefined | null>
): string | undefined {
  let maxMs = 0;
  let bestIso: string | undefined;
  for (const raw of values) {
    if (raw === undefined || raw === null || raw === "") continue;
    if (typeof raw === "number") {
      if (!Number.isNaN(raw) && raw > maxMs) {
        maxMs = raw;
        bestIso = new Date(raw).toISOString();
      }
      continue;
    }
    const trimmed = raw.trim();
    if (!trimmed || /^\d{4}-\d{2}-\d{2}$/.test(trimmed)) continue;
    const ms = Date.parse(trimmed);
    if (!Number.isNaN(ms) && ms > maxMs) {
      maxMs = ms;
      bestIso = trimmed;
    }
  }
  return bestIso;
}

/**
 * Calcula a última atividade real com hora/minuto de uma conta (nunca usando updatedAt do roster ou dailyXpDate).
 */
function computeAccountLastKnownActivityIso(
  profile?: Partial<PlayerProfile> | null,
  stats?: GameStatRow[] | null,
  extraIso?: string | null,
): string | undefined {
  const candidates: Array<string | undefined | null> = [
    profile?.lastKnownActivityAt,
    profile?.activeSessionUpdatedAt,
    extraIso,
  ];
  for (const s of stats ?? []) {
    if (s?.last_played_at) candidates.push(s.last_played_at);
  }
  for (const s of profile?.stats ?? []) {
    if (s?.last_played_at) candidates.push(s.last_played_at);
  }
  return pickLatestIsoTimestamp(...candidates);
}

export interface StoredAccount {
  profile: PlayerProfile;
  passwordHash: string;
  unlocked: GameId[];
  stats: GameStatRow[];
  updatedAt: string;
  createdAt?: string;
}

export const CLOUD_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

interface StoredSession {
  playerId: string;
  sessionTicket?: string;
  ticketIssuedAt?: number;
  playfabId?: string;
  activeSessionId?: string;
}

function simpleHash(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

export const DEFAULT_PLAYFAB_TITLE_ID = "186F63";

export function getPlayFabTitleId(): string {
  const envId = (import.meta.env?.VITE_PLAYFAB_TITLE_ID as string | undefined)?.trim();
  if (envId) return envId;
  const cfg = loadAdminConfig();
  const cfgId = cfg.playfabTitleId?.trim();
  if (cfgId) return cfgId;
  return DEFAULT_PLAYFAB_TITLE_ID;
}

export function isPlayFabConfigured(): boolean {
  return getPlayFabTitleId().length >= 3;
}

export function getAdminPin(): string {
  const envPin = (import.meta.env?.VITE_ADMIN_PIN as string | undefined)?.trim();
  return envPin || "";
}

export function setAdminPin(_newPin: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(ADMIN_PIN_KEY);
  } catch {
    /* ignore */
  }
}

const ADMIN_PIN_RATE_LIMIT_KEY = "desafios-admin-pin-rate-limit-v1";
const ADMIN_PIN_MAX_ATTEMPTS = 5;
const ADMIN_PIN_COOLDOWN_MS = 60_000;
const ADMIN_PIN_EXTENDED_COOLDOWN_MS = 300_000;

interface AdminPinRateState {
  failedAttempts: number;
  blockedUntil: number;
}

let memoryAdminPinRate: AdminPinRateState = { failedAttempts: 0, blockedUntil: 0 };

function loadAdminPinRateState(): AdminPinRateState {
  if (typeof window !== "undefined") {
    try {
      const raw = window.sessionStorage?.getItem(ADMIN_PIN_RATE_LIMIT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AdminPinRateState>;
        if (typeof parsed.failedAttempts === "number" && typeof parsed.blockedUntil === "number") {
          memoryAdminPinRate = {
            failedAttempts: Math.max(0, parsed.failedAttempts),
            blockedUntil: Math.max(0, parsed.blockedUntil),
          };
        }
      }
    } catch {
      /* ignore */
    }
  }
  return memoryAdminPinRate;
}

function saveAdminPinRateState(state: AdminPinRateState): void {
  memoryAdminPinRate = state;
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage?.setItem(ADMIN_PIN_RATE_LIMIT_KEY, JSON.stringify(state));
    } catch {
      /* ignore */
    }
  }
}

export function checkAdminPinRateLimit(nowMs = Date.now()): {
  blocked: boolean;
  remainingSeconds: number;
} {
  const state = loadAdminPinRateState();
  if (state.blockedUntil > nowMs) {
    return {
      blocked: true,
      remainingSeconds: Math.max(1, Math.ceil((state.blockedUntil - nowMs) / 1000)),
    };
  }
  return { blocked: false, remainingSeconds: 0 };
}

export function recordAdminPinFailure(nowMs = Date.now()): {
  blocked: boolean;
  remainingSeconds: number;
} {
  const prev = loadAdminPinRateState();
  const nextAttempts = prev.failedAttempts + 1;
  let cooldownMs = 0;
  if (nextAttempts >= ADMIN_PIN_MAX_ATTEMPTS * 2) {
    cooldownMs = ADMIN_PIN_EXTENDED_COOLDOWN_MS;
  } else if (nextAttempts >= ADMIN_PIN_MAX_ATTEMPTS) {
    cooldownMs = ADMIN_PIN_COOLDOWN_MS;
  }
  const nextState: AdminPinRateState = {
    failedAttempts: nextAttempts,
    blockedUntil: cooldownMs > 0 ? nowMs + cooldownMs : 0,
  };
  saveAdminPinRateState(nextState);
  return {
    blocked: cooldownMs > 0,
    remainingSeconds: cooldownMs > 0 ? Math.ceil(cooldownMs / 1000) : 0,
  };
}

export function resetAdminPinRateLimit(): void {
  saveAdminPinRateState({ failedAttempts: 0, blockedUntil: 0 });
}

const ADMIN_TICKET_CACHE_KEY = "desafios-playfab-admin-ticket-v1";
const ADMIN_TICKET_TTL_MS = 20 * 60 * 60 * 1000; // 20 horas
let cachedAdminTicket: string | null = null;
let cachedAdminTicketTime = 0;
let cachedAdminTicketOwner: string | null = null;

function isAdminSessionPlayerId(playerId?: string | null): boolean {
  const pid = playerId?.trim().toLowerCase();
  return pid === "josiney" || pid === "quemuel" || pid === "admin";
}

export function clearCachedAdminPlayFabTicket() {
  cachedAdminTicket = null;
  cachedAdminTicketTime = 0;
  cachedAdminTicketOwner = null;
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage?.removeItem(ADMIN_TICKET_CACHE_KEY);
    } catch {
      /* ignore */
    }
    try {
      window.localStorage?.removeItem(ADMIN_TICKET_CACHE_KEY);
    } catch {
      /* ignore */
    }
  }
}

export function setCachedAdminPlayFabTicket(
  ticket: string | null,
  ownerPlayerId?: string | null,
) {
  if (!ticket) {
    clearCachedAdminPlayFabTicket();
    return;
  }
  const resolvedOwner = ownerPlayerId ?? loadStoredSession()?.playerId ?? null;
  cachedAdminTicket = ticket;
  cachedAdminTicketTime = Date.now();
  cachedAdminTicketOwner = resolvedOwner;
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage?.setItem(
        ADMIN_TICKET_CACHE_KEY,
        JSON.stringify({
          ticket: cachedAdminTicket,
          at: cachedAdminTicketTime,
          owner: cachedAdminTicketOwner,
        }),
      );
    } catch {
      /* ignore */
    }
    try {
      window.localStorage?.removeItem(ADMIN_TICKET_CACHE_KEY);
    } catch {
      /* ignore */
    }
  }
}

export const CLOUD_SESSION_EXPIRED_EVENT = "desafios:cloud-session-expired";

export function clearExpiredStoredSessionTicket(failedTicket?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    const sess = loadStoredSession();
    const isActiveAdminPlaceholder =
      Boolean(sess?.sessionTicket?.startsWith("admin-")) && isAdminUnlockedSession();
    if (
      sess?.sessionTicket &&
      !isActiveAdminPlaceholder &&
      (!failedTicket || sess.sessionTicket === failedTicket)
    ) {
      saveStoredSession({ ...sess, sessionTicket: undefined, ticketIssuedAt: undefined });
      window.dispatchEvent(new CustomEvent(CLOUD_SESSION_EXPIRED_EVENT));
    }
    const rawViewer = window.localStorage.getItem(VIEWER_TICKET_KEY);
    if (rawViewer && failedTicket && rawViewer.includes(failedTicket)) {
      cachedViewerTicket = null;
      cachedViewerTicketTime = 0;
      window.localStorage.removeItem(VIEWER_TICKET_KEY);
    }
  } catch {
    /* ignore */
  }
}

export async function getAdminPlayFabTicket(): Promise<string | null> {
  const activeSess = loadStoredSession();
  const activePlayerId = activeSess?.playerId ?? null;
  const adminUnlocked = isAdminUnlockedSession();
  const isNonAdminStudentSession = Boolean(
    activePlayerId && !adminUnlocked && !isAdminSessionPlayerId(activePlayerId),
  );

  const canUseCachedAdminTicket = (owner: string | null | undefined): boolean => {
    if (isNonAdminStudentSession) return false;
    if (owner && activePlayerId && owner !== activePlayerId && !adminUnlocked) {
      return false;
    }
    return true;
  };

  if (cachedAdminTicket && Date.now() - cachedAdminTicketTime < ADMIN_TICKET_TTL_MS) {
    if (canUseCachedAdminTicket(cachedAdminTicketOwner)) {
      return cachedAdminTicket;
    }
    clearCachedAdminPlayFabTicket();
  }
  if (typeof window !== "undefined") {
    try {
      const rawSession = window.sessionStorage?.getItem(ADMIN_TICKET_CACHE_KEY);
      if (rawSession) {
        const parsed = JSON.parse(rawSession) as {
          ticket: string;
          at: number;
          owner?: string | null;
        };
        if (parsed.ticket && Date.now() - parsed.at < ADMIN_TICKET_TTL_MS) {
          if (canUseCachedAdminTicket(parsed.owner ?? null)) {
            cachedAdminTicket = parsed.ticket;
            cachedAdminTicketTime = parsed.at;
            cachedAdminTicketOwner = parsed.owner ?? null;
            return parsed.ticket;
          }
          clearCachedAdminPlayFabTicket();
        }
      }
      // Limpa eventual entrada legada em localStorage para evitar vazamento entre sessões
      window.localStorage?.removeItem(ADMIN_TICKET_CACHE_KEY);
    } catch {
      /* ignore */
    }
  }
  // Nunca autentica automaticamente com credenciais administrativas no cliente.
  // Para operações em SharedGroupData público, utiliza a sessão do próprio usuário logado (se válida) ou visitante.
  const storedTicket = activeSess?.sessionTicket;
  const validStoredTicket =
    storedTicket && !storedTicket.startsWith("admin-") ? storedTicket : null;
  return validStoredTicket ?? (await getViewerPlayFabTicket());
}

export function isSpecialAdminAccount(p?: {
  id?: string;
  nickNormalized?: string;
  nick?: string;
  isAdmin?: boolean;
} | null): boolean {
  if (!p) return false;
  if (p.isAdmin) return true;
  if (p.id === "admin-system" || p.id?.startsWith("admin-")) return true;
  const n = p.nickNormalized?.toLowerCase();
  const raw = (p as any).nick?.toLowerCase()?.trim();
  return (
    n === "admin" ||
    n === "josiney" ||
    n === "quemuel" ||
    raw === "quemuel" ||
    raw === "josiney"
  );
}

const ADMIN_AUTH_PERSIST_KEY = "desafios-admin-auth-until-v1";
const ADMIN_AUTH_TTL_MS = 24 * 60 * 60 * 1000;

export function isAdminUnlockedSession(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.sessionStorage.getItem(ADMIN_AUTH_KEY) === "1") {
      return true;
    }
    const rawUntil = window.localStorage.getItem(ADMIN_AUTH_PERSIST_KEY);
    const until = rawUntil ? Number(rawUntil) : 0;
    if (until > Date.now()) {
      const sess = loadStoredSession();
      const pid = sess?.playerId?.toLowerCase();
      if (pid === "josiney" || pid === "quemuel" || pid === "admin") {
        window.sessionStorage.setItem(ADMIN_AUTH_KEY, "1");
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

export function setAdminUnlockedSession(unlocked: boolean) {
  if (typeof window === "undefined") return;
  try {
    if (unlocked) {
      window.sessionStorage.setItem(ADMIN_AUTH_KEY, "1");
      safeLocalStorageSet(ADMIN_AUTH_PERSIST_KEY, String(Date.now() + ADMIN_AUTH_TTL_MS));
    } else {
      window.sessionStorage.removeItem(ADMIN_AUTH_KEY);
      window.localStorage.removeItem(ADMIN_AUTH_PERSIST_KEY);
    }
  } catch {
    /* ignore */
  }
}

/* --------------------- Local Registry / Offline Mirror --------------------- */

export const STUDENT_TRASH_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export function purgeExpiredTrash(reg: Record<string, StoredAccount>): boolean {
  let changed = false;
  const now = Date.now();
  for (const [key, acc] of Object.entries(reg)) {
    if (acc?.profile?.deletedAt) {
      const delTime = new Date(acc.profile.deletedAt).getTime();
      if (!isNaN(delTime) && now - delTime >= STUDENT_TRASH_RETENTION_MS) {
        addTombstone(acc.profile.nickNormalized);
        if (acc.profile.id) addTombstone(acc.profile.id);
        if (acc.profile.nick) addTombstone(acc.profile.nick);
        try {
          removePlayerFromGameRecords(acc.profile.id, acc.profile.nick);
        } catch {
          /* ignore */
        }
        try {
          void removePlayerFromPresence(acc.profile.id, acc.profile.nick);
        } catch {
          /* ignore */
        }
        try {
          removePlayerFromTournament(acc.profile.id, acc.profile.nick);
        } catch {
          /* ignore */
        }
        delete reg[key];
        changed = true;
      }
    }
  }
  return changed;
}

let inMemoryRegistry: Record<string, StoredAccount> = {};
let cachedRegistryRaw: string | null = null;
let cachedRegistryClean: Record<string, StoredAccount> | null = null;
let cachedRegistryReadOnly: Record<string, StoredAccount> | null = null;
let cachedTombstoneCount = -1;

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (!e.key || e.key === REGISTRY_KEY || e.key === TOMBSTONES_STORAGE_KEY) {
      cachedRegistryRaw = null;
      cachedRegistryClean = null;
      cachedRegistryReadOnly = null;
      cachedTombstoneCount = -1;
    }
  });
}

function parseAndCleanRegistry(): { reg: Record<string, StoredAccount>; raw: string; tombCount: number } | null {
  const raw = window.localStorage.getItem(REGISTRY_KEY);
  if (!raw) {
    cachedRegistryRaw = null;
    cachedRegistryClean = null;
    cachedRegistryReadOnly = null;
    cachedTombstoneCount = -1;
    return null;
  }
  const tombCount = loadTombstones().size;
  if (raw === cachedRegistryRaw && cachedRegistryReadOnly !== null && tombCount === cachedTombstoneCount) {
    return { reg: cachedRegistryReadOnly, raw, tombCount };
  }

  const parsed = JSON.parse(raw) as Record<string, StoredAccount>;
  let tombstoneCleaned = false;
  for (const [key, acc] of Object.entries(parsed)) {
    if (!acc || !acc.profile || !acc.profile.id) {
      delete parsed[key];
      tombstoneCleaned = true;
      continue;
    }
    if (
      isTombstoned(key) ||
      isTombstoned(acc.profile.id) ||
      isTombstoned(acc.profile.nickNormalized)
    ) {
      delete parsed[key];
      tombstoneCleaned = true;
      continue;
    }
    // Sanitização LGPD automática no cache local: remove birthdate e abrevia full_name legado
    if (acc.profile.birthdate) {
      if (!acc.profile.ageStage) {
        acc.profile.ageStage = stageForProfile(acc.profile).id;
      }
      acc.profile.birthdate = "";
      tombstoneCleaned = true;
    }
    if (acc.profile.full_name) {
      const abbr = abbreviateStudentName(acc.profile.full_name);
      if (abbr && acc.profile.full_name !== abbr) {
        acc.profile.full_name = abbr;
        tombstoneCleaned = true;
      }
    }
  }
  if (purgeExpiredTrash(parsed) || tombstoneCleaned) {
    saveRegistry(parsed);
    cachedRegistryReadOnly = parsed;
    cachedRegistryClean = parsed;
    cachedTombstoneCount = tombCount;
    return { reg: parsed, raw: cachedRegistryRaw ?? raw, tombCount };
  }
  cachedRegistryRaw = raw;
  cachedRegistryReadOnly = parsed;
  cachedRegistryClean = parsed;
  cachedTombstoneCount = tombCount;
  return { reg: parsed, raw, tombCount };
}

/**
 * Fast zero-clone registry read for read-only consumers (leaderboards, listings, profile inspect).
 * Callers MUST NOT mutate the returned object.
 */
export function loadRegistryReadOnly(): Record<string, StoredAccount> {
  if (typeof window === "undefined") return inMemoryRegistry;
  try {
    return parseAndCleanRegistry()?.reg ?? {};
  } catch {
    cachedRegistryRaw = null;
    cachedRegistryClean = null;
    cachedRegistryReadOnly = null;
    cachedTombstoneCount = -1;
    return {};
  }
}

function cloneAccountForRead(rawAcc: StoredAccount): StoredAccount {
  return {
    ...rawAcc,
    profile: { ...rawAcc.profile },
    stats: Array.isArray(rawAcc.stats) ? rawAcc.stats.map((s) => ({ ...s })) : [],
  };
}

let alignedReadOnlyAccountCache = new WeakMap<
  StoredAccount,
  { preSig: string; aligned: StoredAccount }
>();

export function loadRegistry(): Record<string, StoredAccount> {
  if (typeof window === "undefined") return inMemoryRegistry;
  try {
    const res = parseAndCleanRegistry();
    if (!res) return {};
    return structuredClone(res.reg);
  } catch {
    cachedRegistryRaw = null;
    cachedRegistryClean = null;
    cachedRegistryReadOnly = null;
    cachedTombstoneCount = -1;
    return {};
  }
}

export function saveRegistry(reg: Record<string, StoredAccount>) {
  if (typeof window === "undefined") {
    inMemoryRegistry = { ...reg };
    return;
  }
  try {
    const serialized = JSON.stringify(reg);
    const writeRes = safeLocalStorageSet(REGISTRY_KEY, serialized);
    if (writeRes.ok) {
      cachedRegistryRaw = serialized;
      cachedRegistryClean = null;
      cachedRegistryReadOnly = null;
      cachedTombstoneCount = -1;
    } else {
      cachedRegistryRaw = null;
      cachedRegistryClean = null;
      cachedRegistryReadOnly = null;
    }
  } catch {
    cachedRegistryRaw = null;
    cachedRegistryClean = null;
    cachedRegistryReadOnly = null;
  }
}

export function loadStoredSession(): StoredSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredSession;
  } catch {
    return null;
  }
}

function saveStoredSession(session: StoredSession | null) {
  if (typeof window === "undefined") return;
  try {
    if (!session) {
      window.localStorage.removeItem(SESSION_KEY);
    } else {
      const normalized: StoredSession = session.sessionTicket
        ? {
            ...session,
            ticketIssuedAt:
              typeof session.ticketIssuedAt === "number" && Number.isFinite(session.ticketIssuedAt)
                ? session.ticketIssuedAt
                : getAuthoritativeNow().getTime(),
          }
        : {
            ...session,
            ticketIssuedAt: undefined,
          };
      safeLocalStorageSet(SESSION_KEY, JSON.stringify(normalized));
    }
  } catch {
    /* ignore */
  }
}

/* --------------------- PlayFab REST API Low-Level Call --------------------- */

const INITIAL_GLOBAL_FETCH = typeof globalThis.fetch === "function" ? globalThis.fetch : undefined;

/**
 * Trava de segurança: bloqueia qualquer chamada HTTP real ao PlayFab de produção
 * quando o código está rodando sob `node --test` sem que `globalThis.fetch` tenha sido mockado.
 */
export function isBlockedRealPlayFabCallInTest(): boolean {
  const proc = (
    globalThis as unknown as {
      process?: { env?: Record<string, string | undefined>; argv?: string[] };
    }
  ).process;
  if (!proc) return false;
  const isTestRunner = Boolean(
    proc.env?.NODE_TEST_CONTEXT ||
      proc.env?.VITEST ||
      proc.env?.JEST_WORKER_ID ||
      proc.argv?.includes("--test"),
  );
  if (!isTestRunner) return false;
  return Boolean(INITIAL_GLOBAL_FETCH && globalThis.fetch === INITIAL_GLOBAL_FETCH);
}

interface PlayFabResponse<T> {
  code: number;
  status: string;
  data?: T;
  error?: string;
  errorCode?: number;
  errorMessage?: string;
}

export async function callPlayFabClient<T>(
  endpoint: string,
  body: Record<string, unknown>,
  sessionTicket?: string,
  canRetryAuth = true,
): Promise<{ data: T | null; error: string | null; errorCode?: string }> {
  const titleId = getPlayFabTitleId();
  if (!titleId) {
    return { data: null, error: "Servidor da nuvem indisponível no momento." };
  }
  if (isBlockedRealPlayFabCallInTest()) {
    return {
      data: null,
      error: "Chamada real ao PlayFab bloqueada automaticamente durante testes automatizados (configure mock de globalThis.fetch).",
      errorCode: "RealPlayFabBlockedInTest",
    };
  }
  try {
    let effectiveTicket = sessionTicket;
    if (effectiveTicket?.startsWith("admin-")) {
      // Blindagem central: nunca envia marcador local "admin-*" para a API do PlayFab (que responderia HTTP 401).
      if (
        endpoint === "UpdateUserData" ||
        endpoint === "UpdatePlayerStatistics" ||
        endpoint === "ExecuteCloudScript" ||
        endpoint === "LinkCustomID"
      ) {
        return { data: null, error: null };
      }
      effectiveTicket = (await getViewerPlayFabTicket()) ?? undefined;
      if (!effectiveTicket) {
        return { data: null, error: "Servidor da nuvem indisponível no momento." };
      }
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (effectiveTicket) {
      headers["X-Authorization"] = effectiveTicket;
    }
    const payloadStr = JSON.stringify({ TitleId: titleId, ...body });
    const maxAttempts = shouldRetryEndpointOnRateLimit(endpoint)
      ? MAX_RATE_LIMIT_RETRIES + 1
      : 1;
    let response: Response | null = null;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      response = await fetch(
        `https://${titleId}.playfabapi.com/Client/${endpoint}`,
        {
          method: "POST",
          headers,
          body: payloadStr,
        },
      );
      if (response.status === 429 && attempt + 1 < maxAttempts) {
        const delayMs = computeRateLimitBackoffMs(
          attempt,
          getResponseHeaderSafe(response, "Retry-After"),
        );
        await waitRateLimitDelay(delayMs);
        continue;
      }
      break;
    }
    if (!response) {
      return { data: null, error: "Falha de conexão com a rede. Verifique sua conexão com a internet." };
    }
    let json: PlayFabResponse<T> | null = null;
    try {
      json = (await response.json()) as PlayFabResponse<T>;
    } catch {
      json = null;
    }
    if (!json || typeof json !== "object") {
      return {
        data: null,
        error: `Resposta inválida do servidor PlayFab (HTTP ${response.status}).`,
      };
    }
    if (!response.ok || json.error) {
      // IMPORTANTE: No PlayFab Client API, "NotAuthorized" (errorCode 1075) retorna HTTP 401!
      // Ele indica apenas falta de associação em um SharedGroup, NUNCA que o SessionTicket expirou.
      const isNotAuthorized =
        json.errorCode === 1075 || json.error === "NotAuthorized";
      const isAuthExpired =
        !isNotAuthorized &&
        (json.errorCode === 1074 ||
          json.errorCode === 1089 ||
          json.error === "NotAuthenticated" ||
          json.error === "InvalidSessionTicket" ||
          (response.status === 401 && !json.error));

      const READ_ONLY_VIEWER_FALLBACK_ENDPOINTS = new Set([
        "GetUserData",
        "GetSharedGroupData",
        "GetLeaderboard",
        "GetTime",
        "GetTitleData",
      ]);

      if (isAuthExpired && effectiveTicket && canRetryAuth) {
        clearCachedAdminPlayFabTicket();
        if (effectiveTicket === cachedViewerTicket) {
          clearViewerTicket();
        }
        clearExpiredStoredSessionTicket(effectiveTicket);
        // Somente endpoints de LEITURA podem usar fallback de visitante (jamais mutações como UpdatePlayerStatistics ou LinkCustomID!)
        if (READ_ONLY_VIEWER_FALLBACK_ENDPOINTS.has(endpoint)) {
          const fallbackTk = await getViewerPlayFabTicket();
          if (fallbackTk && fallbackTk !== effectiveTicket) {
            return callPlayFabClient<T>(endpoint, body, fallbackTk, false);
          }
        }
      } else if (
        isNotAuthorized &&
        effectiveTicket &&
        canRetryAuth &&
        (READ_ONLY_VIEWER_FALLBACK_ENDPOINTS.has(endpoint) || endpoint === "UpdateSharedGroupData")
      ) {
        // Invalida o cache do viewer apenas se o ticket usado era o próprio viewer cacheado (ou se o cache estiver corrompido)
        if (
          effectiveTicket === cachedViewerTicket ||
          (cachedViewerTicket && !isCanonicalViewerTicket(cachedViewerTicket))
        ) {
          clearViewerTicket();
        }
        // Sem apagar o sessionTicket do jogador nem o cache válido de semedvisitante, tenta com o viewer
        const fallbackTk = await getViewerPlayFabTicket();
        if (fallbackTk && fallbackTk !== effectiveTicket) {
          return callPlayFabClient<T>(endpoint, body, fallbackTk, false);
        }
      }

      return {
        data: null,
        error: json.errorMessage || json.error || "Não foi possível conectar ao servidor da plataforma.",
        errorCode: json.error,
      };
    }
    return { data: json.data ?? null, error: null };
  } catch (err) {
    return {
      data: null,
      error: err instanceof Error ? err.message : "Falha de conexão com a rede. Verifique sua conexão com a internet.",
    };
  }
}

/* --------------------- Scheduled Reset Engine (ADM) ---------------------- */

/** Checks if the ADM scheduled a ranking reset whose timestamp has arrived,
 *  and executes it automatically if due.
 *  When PlayFab is configured, refuses to run on stale local/default config before
 *  the authoritative ADM config has been synced from PlayFab. */
export function checkAndApplyScheduledReset(options?: {
  fromCloudSync?: boolean;
}): PlatformAdminConfig {
  let cfg = loadAdminConfig();

  if (isPlayFabConfigured() && !hasSyncedAdminConfigFromCloud && !options?.fromCloudSync) {
    return cfg;
  }

  // Só executa resets automáticos quando o ADM ativou explicitamente autoRenewSeason === true
  if (cfg.autoRenewSeason !== true) {
    return cfg;
  }

  const authoritativeNowMs = getAuthoritativeNow().getTime();

  // 1. Encerramento automático agendado da Temporada Geral de Atividades (BETA / 60 dias)
  const targetEnd = cfg.activitySeasonEndAt || cfg.seasonEndAt || cfg.scheduledResetAt;
  if (targetEnd) {
    const dueTime = new Date(targetEnd).getTime();
    if (!Number.isNaN(dueTime) && authoritativeNowMs >= dueTime) {
      const durationLabel = cfg.seasonDurationDays ? `${cfg.seasonDurationDays} dias` : "período regular";
      cfg = executeRankingReset({
        clearXp: cfg.scheduledResetClearXp,
        newSeasonName: `Temporada ${cfg.seasonId + 1} • SEMED Coari`,
        reason: `Encerramento automático da Temporada ${cfg.seasonId} (${durationLabel}) agendado para ${new Date(targetEnd).toLocaleString("pt-BR")}`,
      });
    }
  }

  // 2. Encerramento automático agendado da Temporada do Modo Ranqueado (somente em sessão ADM quando PlayFab está ativo, evitando duplicação por clientes de alunos)
  const rankedEnd = cfg.rankedSeasonEndAt;
  if (rankedEnd && (!isPlayFabConfigured() || isAdminUnlockedSession())) {
    const dueRanked = new Date(rankedEnd).getTime();
    if (!Number.isNaN(dueRanked) && authoritativeNowMs >= dueRanked) {
      cfg = executeRankedSeasonReset({
        reason: `Encerramento automático da Temporada de Ranqueada ${cfg.rankedSeasonId ?? 1} agendado para ${new Date(rankedEnd).toLocaleString("pt-BR")}`,
      });
    }
  }

  return cfg;
}

export function executeRankingReset(options: {
  clearXp: boolean;
  newSeasonName?: string;
  reason?: string;
}): PlatformAdminConfig {
  return executeActivitySeasonReset({
    isBetaEnd: options.clearXp,
    newSeasonName: options.newSeasonName,
    reason: options.reason,
  });
}

/**
 * Executa o Reset da Temporada de Atividades (Geral & Beta):
 * - Se isBetaEnd === true:
 *   - Finaliza a fase Beta (isBetaActive = false).
 *   - Todos os alunos voltam para o Nível 1 (0 XP).
 *   - Revoga as 120 medalhas de atividades/jogos, preservando estritamente as 25 medalhas especiais acordadas.
 *   - Reseta os pioneiros de medalhas (invalidatePioneersCache).
 *   - Converte todo o saldo restante de pontos (pointsBalance) em moedas (coins) para a futura loja.
 *   - O ranking histórico permanente (careerPoints) NUNCA é reduzido!
 *   - Inicia a Temporada 1 Oficial de Atividades com duração pós-beta de 60 dias (2 meses).
 * - Se isBetaEnd === false (resets pós-beta a cada 2 meses):
 *   - Zera nível/XP para 1.
 *   - Converte pontos em moedas.
/**
 * Constrói a linha de base (`seasonMedalBaseline`) de um aluno no momento do encerramento
 * da Temporada de Atividades. Permite preservar `acc.stats` e os contadores gerais intactos
 * enquanto o avaliador de medalhas comuns conta apenas o progresso obtido na nova temporada.
 */
function buildSeasonMedalBaseline(
  acc: StoredAccount,
  nextSeasonId: number,
  nowIso: string,
  enabledGames?: Partial<Record<GameId, boolean>>,
): SeasonMedalBaseline {
  const p = acc.profile;
  const stats = Array.isArray(acc.stats) ? acc.stats : [];
  const aggregated = aggregateStatsByGame(stats, enabledGames);
  const byGame: Record<string, { plays: number; wins: number; flawlessWins: number }> = {};
  let totalStatsPlays = 0;
  let totalStatsWins = 0;
  for (const [gId, row] of aggregated.entries()) {
    const plays = Math.max(0, Math.floor(row.plays ?? 0));
    const wins = Math.max(0, Math.floor(row.wins ?? 0));
    const flawlessWins = Math.max(0, Math.floor(row.flawless_wins ?? 0));
    byGame[gId] = { plays, wins, flawlessWins };
    totalStatsPlays += plays;
    totalStatsWins += wins;
  }

  const normalMatches = stats
    .filter((s) => s.mode !== "x1_online" && s.mode !== "torneio_semanal")
    .reduce((sum, s) => sum + Math.max(0, Number(s.plays) || 0), 0);

  return {
    seasonId: nextSeasonId,
    resetAt: nowIso,
    matchesPlayed: Math.max(0, Math.floor(p.matchesPlayed ?? 0), totalStatsPlays),
    wins: Math.max(0, Math.floor(p.wins ?? 0), totalStatsWins),
    normalMatches,
    dailyMissionsCompleted: Math.max(0, Math.floor(p.dailyMissionsCompleted ?? 0)),
    weeklyMissionsCompleted: Math.max(0, Math.floor(p.weeklyMissionsCompleted ?? 0)),
    x1Wins: Math.max(0, Math.floor(p.x1Wins ?? 0)),
    x1Matches: Math.max(0, Math.floor(p.x1Matches ?? 0)),
    x1SameSchoolWins: Math.max(0, Math.floor(p.x1SameSchoolWins ?? 0)),
    x1OtherSchoolWins: Math.max(0, Math.floor(p.x1OtherSchoolWins ?? 0)),
    lifetimeCoins: Math.max(0, Math.floor(p.lifetimeCoins ?? 0), Math.floor(p.coins ?? 0)),
    coinsSpentTotal: Math.max(0, Math.floor(p.coinsSpentTotal ?? 0)),
    cosmeticsPurchasedCount: Array.isArray(p.purchasedCosmeticIds) ? p.purchasedCosmeticIds.length : 0,
    chestsOpenedTotal: Math.max(0, Math.floor(p.chestsOpenedTotal ?? 0)),
    byGame,
    seasonPlayedGames: [],
    seasonFlawlessGames: [],
    seasonBestLevelByGame: {},
    seasonBestScoreByGame: {},
  };
}

/**
 * Aplica as regras oficiais de encerramento da Temporada de Atividades a uma conta:
 * - MANTÉM estatísticas por jogo (`acc.stats`) e contadores gerais (`wins`, `matchesPlayed`, `distinctGamesPlayed`).
 * - ZERA XP (`xp`, `seasonXp`, `dailyXp`), Nível (`level = 1`, `levelStageProgress`) e `pointsBalance = 0` (SEM conversão em moedas).
 * - GRAVA `seasonMedalBaseline` para evitar re-desbloqueio instantâneo de medalhas comuns.
 * - REVOGA medalhas comuns em todo encerramento, preservando as 25 especiais fixas + medalhas customizadas/de evento do ADM.
 */
function applyActivitySeasonResetToAccount(
  acc: StoredAccount,
  nextSeasonId: number,
  customMedals: Array<{ id: string; category?: string }> | undefined,
  enabledGames: Partial<Record<GameId, boolean>> | undefined,
  nowIso: string,
  todayKey: string,
): void {
  acc.profile.seasonMedalBaseline = buildSeasonMedalBaseline(acc, nextSeasonId, nowIso, enabledGames);
  acc.profile.seasonId = nextSeasonId;
  acc.profile.seasonXp = 0;
  acc.profile.xp = 0;
  acc.profile.level = 1;
  acc.profile.levelStageProgress = {
    forLevel: 1,
    matches: 0,
    wins: 0,
    distinctGames: [],
  };
  acc.profile.dailyXp = 0;
  acc.profile.dailyXpDate = todayKey;

  // Saldo de pontos é zerado sem conversão em moedas (função removida; careerPoints e coins permanecem intactos)
  acc.profile.pointsBalance = 0;

  // Revoga medalhas comuns mantendo as 25 especiais fixas + todas as medalhas customizadas/de evento criadas pelo ADM
  acc.profile.unlockedMedals = (acc.profile.unlockedMedals ?? []).filter((m) =>
    isMedalPreservedOnSeasonEnd(m.medalId, customMedals),
  );
  acc.profile.badges = (acc.profile.badges ?? []).filter((b) =>
    isMedalPreservedOnSeasonEnd(b.id, customMedals),
  );

  acc.updatedAt = nowIso;
}

/**
 * Executa o Reset Anual da Temporada de Atividades (31/12 23:59:59 Coari/AM):
 * - MANTÉM estatísticas por jogo, contadores gerais e Pioneiros de Medalha (persistidos antes da revogação).
 * - ZERA XP, Nível (volta ao 1) e `pointsBalance` (sem conversão em moedas).
 * - REVOGA medalhas comuns em todo encerramento, preservando apenas as 25 especiais + customizadas/eventos do ADM.
 */
export function executeActivitySeasonReset(options: {
  isBetaEnd?: boolean;
  newSeasonName?: string;
  reason?: string;
}): PlatformAdminConfig {
  const cfg = loadAdminConfig();
  const nowIso = new Date().toISOString();
  const isBeta = options.isBetaEnd !== undefined ? options.isBetaEnd : (cfg.isBetaActive ?? true);
  const currentSeasonId = cfg.activitySeasonId ?? cfg.seasonId;
  const nextSeasonId = currentSeasonId + 1;

  // Ciclo anual: 01/01 00:00:00 até 31/12 23:59:59.999 (horário oficial de Coari/AM, UTC-4)
  const nextAnnual = computeNextAnnualActivitySeasonDates(
    cfg.activitySeasonEndAt ?? cfg.seasonEndAt ?? null,
    new Date(nowIso),
  );

  // Congela e persiste os Pioneiros de Medalha ANTES de revogar as medalhas comuns dos alunos
  const reg = loadRegistry();
  const allProfilesBeforeReset = Object.values(reg)
    .map((a) => a?.profile)
    .filter((p): p is PlayerProfile => Boolean(p));
  const computedPioneers = computeMedalPioneers(allProfilesBeforeReset, cfg.persistedMedalPioneers);
  const mergedPioneers = mergePersistedMedalPioneers(cfg.persistedMedalPioneers, computedPioneers);

  const entry: ResetHistoryEntry = {
    id: `rst_act_${Date.now()}`,
    seasonId: currentSeasonId,
    seasonName: cfg.activitySeasonName || cfg.seasonName,
    executedAt: nowIso,
    resetXp: true,
    reason:
      options.reason ||
      (isBeta
        ? "Encerramento Oficial da Fase Beta"
        : `Encerramento Anual da Temporada de Atividades (${nextAnnual.year - 1} → ${nextAnnual.year})`),
  };

  const nextConfig = saveAdminConfig({
    ...cfg,
    seasonId: nextSeasonId,
    activitySeasonId: nextSeasonId,
    activitySeasonName:
      options.newSeasonName?.trim() || `Temporada ${nextSeasonId} de Atividades (${nextAnnual.year}) • SEMED Coari`,
    activitySeasonStartAt: nextAnnual.start.toISOString(),
    activitySeasonEndAt: nextAnnual.end.toISOString(),
    seasonEndAt: nextAnnual.end.toISOString(),
    activitySeasonDurationDays: nextAnnual.durationDays,
    activitySeasonCycleMode: "annual",
    isBetaActive: false,
    persistedMedalPioneers: mergedPioneers,
    lastResetAt: nowIso,
    scheduledResetAt: nextAnnual.end.toISOString(),
    resetHistory: [entry, ...cfg.resetHistory].slice(0, 25),
  });

  // Processa todos os alunos registrados preservando stats, contadores gerais e pioneiros
  const todayKey = getAuthoritativeDateKey();
  for (const key of Object.keys(reg)) {
    const acc = reg[key];
    if (!acc || !acc.profile) continue;
    applyActivitySeasonResetToAccount(
      acc,
      nextConfig.seasonId,
      cfg.customMedals,
      cfg.enabledGames,
      nowIso,
      todayKey,
    );
  }
  saveRegistry(reg);

  // Atualiza cache de pioneiros mantendo integralmente os pioneiros persistidos
  invalidatePioneersCache();
  const updatedProfiles = Object.values(reg)
    .map((a) => a?.profile)
    .filter((p): p is PlayerProfile => Boolean(p));
  getCachedMedalPioneers(updatedProfiles, mergedPioneers);

  return nextConfig;
}

/**
 * Executa o Reset da Temporada de Ranqueada (Torneio Competitivo):
 * - Ciclo rápido de 2 semanas (14 dias).
 * - Reinicia a pontuação de todos os jogadores para 0 pontos ranqueados (tournamentPoints = 0).
 * - Retorna o rank inicial para Bronze I.
 * - TODAS as medalhas ranqueadas e pódios são 100% mantidos (cumulativas com contador 'count').
 * - Inicia a nova Temporada N+1 de Ranqueada.
 */
export function executeRankedSeasonReset(options?: {
  newSeasonName?: string;
  reason?: string;
}): PlatformAdminConfig {
  const cfg = loadAdminConfig();
  const nowIso = new Date().toISOString();
  const currentRankedSeasonId = cfg.rankedSeasonId ?? 1;
  const nextRankedSeasonId = currentRankedSeasonId + 1;

  // 1. Captura o snapshot do torneio antes de limpar o localStorage e dispara o encerramento oficial (troféus automáticos + prêmios no Correio)
  let pastStoreSnapshot: any = undefined;
  if (typeof window !== "undefined") {
    try {
      const rawStore = window.localStorage.getItem("desafios-weekly-tournament-v1");
      if (rawStore) {
        pastStoreSnapshot = JSON.parse(rawStore);
      }
    } catch {
      /* ignore */
    }
  }
  void finalizeRankedSeasonAndAwardMedalsViaInbox(currentRankedSeasonId, pastStoreSnapshot);

  // 2. Limpa o armazenamento local do Torneio para iniciar a nova Temporada com registros limpos
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem("desafios-weekly-tournament-v1");
    } catch {
      /* ignore */
    }
  }

  const isMonthlyCycle = cfg.rankedSeasonCycleMode !== "days";
  const monthlyWindow = isMonthlyCycle
    ? computeNextMonthlyTournamentDates(cfg.rankedSeasonEndAt, new Date(nowIso))
    : null;
  const durationDays = monthlyWindow
    ? monthlyWindow.durationDays
    : cfg.rankedSeasonDurationDays && cfg.rankedSeasonDurationDays > 0
      ? cfg.rankedSeasonDurationDays
      : 30;
  const { start: nStart, end: nEnd } = monthlyWindow
    ? { start: monthlyWindow.start, end: monthlyWindow.end }
    : computeSeasonDates(new Date(nowIso), durationDays);

  const entry: ResetHistoryEntry = {
    id: `rst_rnk_${Date.now()}`,
    seasonId: currentRankedSeasonId,
    seasonName: cfg.rankedSeasonName || `Temporada ${currentRankedSeasonId} Ranqueada`,
    executedAt: nowIso,
    resetXp: false,
    reason:
      options?.reason ||
      (isMonthlyCycle ? "Encerramento do Torneio Mensal Ranqueado" : "Reset da Temporada de Ranqueada"),
  };

  const nextConfig = saveAdminConfig({
    ...cfg,
    rankedSeasonId: nextRankedSeasonId,
    rankedSeasonName:
      options?.newSeasonName?.trim() ||
      (monthlyWindow
        ? `Torneio Mensal ${monthlyWindow.monthLabel} • SEMED Coari`
        : `Temporada ${nextRankedSeasonId} Ranqueada • SEMED Coari`),
    rankedSeasonStartAt: nStart.toISOString(),
    rankedSeasonEndAt: nEnd.toISOString(),
    rankedSeasonDurationDays: durationDays,
    rankedSeasonCycleMode: isMonthlyCycle ? "monthly" : "days",
    resetHistory: [entry, ...cfg.resetHistory].slice(0, 25),
  });

  // Zera os pontos ranqueados de todos os alunos registrados e alinha com a nova temporada
  const reg = loadRegistry();
  for (const key of Object.keys(reg)) {
    const acc = reg[key];
    acc.profile.tournamentPoints = 0;
    acc.profile.bestTournamentPoints = 0;
    acc.profile.tournamentRankId = "bronze_1";
    acc.profile.rankedSeasonId = nextRankedSeasonId;
    acc.profile.dailyTournamentEntries = 0;
    acc.updatedAt = nowIso;
  }
  saveRegistry(reg);
  invalidatePioneersCache();

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("desafios:weekly-tournament-updated"));
    window.dispatchEvent(new CustomEvent("desafios:profile-updated"));
  }

  return nextConfig;
}

/**
 * Execução assíncrona e ordenada do encerramento da Temporada Ranqueada (usada pelo ADM):
 * 1) Gera as cartas do Correio (Top 1 a Top 5) e coleta os troféus automáticos (Top 3 + histórico Top 5) antes de limpar o torneio.
 * 2) Avança `rankedSeasonId` e publica `AdminConfig` (com as cartas em `inboxMessages`) no PlayFab PRIMEIRO,
 *    impedindo que qualquer cliente/sanitizador trate `Season_N` como temporada em andamento.
 * 3) Zera `tournamentPoints` localmente e aplica os troféus no registro + Roster na nuvem PlayFab sem race condition.
 */
export async function executeRankedSeasonResetAsync(options?: {
  newSeasonName?: string;
  reason?: string;
}): Promise<PlatformAdminConfig> {
  const cfg = loadAdminConfig();
  const nowIso = new Date().toISOString();
  const currentRankedSeasonId = cfg.rankedSeasonId ?? 1;
  const nextRankedSeasonId = currentRankedSeasonId + 1;

  // 1. Sincroniza o ranking oficial da nuvem antes de capturar o pódio (evita pódio baseado em cache local stale)
  if (isPlayFabConfigured()) {
    try {
      await syncWeeklyTournamentWithPlayFab(true);
    } catch {
      /* segue com o snapshot local se a nuvem estiver indisponível */
    }
  }

  let pastStoreSnapshot: any = undefined;
  if (typeof window !== "undefined") {
    try {
      const rawStore = window.localStorage.getItem("desafios-weekly-tournament-v1");
      if (rawStore) {
        pastStoreSnapshot = JSON.parse(rawStore);
      }
    } catch {
      /* ignore */
    }
  }

  // Gera cartas determinísticas no Correio + AdminConfig.inboxMessages, adiando gravação de troféus para após o avanço de rankedSeasonId
  const finalization = await finalizeRankedSeasonAndAwardMedalsViaInbox(
    currentRankedSeasonId,
    pastStoreSnapshot,
    { deferTrophyGrant: true },
  );

  // 2. Limpa o armazenamento local do Torneio para a nova temporada
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem("desafios-weekly-tournament-v1");
    } catch {
      /* ignore */
    }
  }

  const isMonthlyCycle = cfg.rankedSeasonCycleMode !== "days";
  const monthlyWindow = isMonthlyCycle
    ? computeNextMonthlyTournamentDates(cfg.rankedSeasonEndAt, new Date(nowIso))
    : null;
  const durationDays = monthlyWindow
    ? monthlyWindow.durationDays
    : cfg.rankedSeasonDurationDays && cfg.rankedSeasonDurationDays > 0
      ? cfg.rankedSeasonDurationDays
      : 30;
  const { start: nStart, end: nEnd } = monthlyWindow
    ? { start: monthlyWindow.start, end: monthlyWindow.end }
    : computeSeasonDates(new Date(nowIso), durationDays);

  const entry: ResetHistoryEntry = {
    id: `rst_rnk_${Date.now()}`,
    seasonId: currentRankedSeasonId,
    seasonName: cfg.rankedSeasonName || `Temporada ${currentRankedSeasonId} Ranqueada`,
    executedAt: nowIso,
    resetXp: false,
    reason:
      options?.reason ||
      (isMonthlyCycle ? "Encerramento do Torneio Mensal Ranqueado" : "Reset da Temporada de Ranqueada"),
  };

  // Re-lê config vivo já contendo as cartas do Correio recém-adicionadas por finalizeRankedSeasonAndAwardMedalsViaInbox
  const cfgWithInbox = loadAdminConfig();
  const nextConfig = saveAdminConfig({
    ...cfgWithInbox,
    rankedSeasonId: nextRankedSeasonId,
    rankedSeasonName:
      options?.newSeasonName?.trim() ||
      (monthlyWindow
        ? `Torneio Mensal ${monthlyWindow.monthLabel} • SEMED Coari`
        : `Temporada ${nextRankedSeasonId} Ranqueada • SEMED Coari`),
    rankedSeasonStartAt: nStart.toISOString(),
    rankedSeasonEndAt: nEnd.toISOString(),
    rankedSeasonDurationDays: durationDays,
    rankedSeasonCycleMode: isMonthlyCycle ? "monthly" : "days",
    resetHistory: [entry, ...cfgWithInbox.resetHistory].slice(0, 25),
  });

  // 3. Publica AdminConfig (novo rankedSeasonId) e também o domínio "inbox" (cartas do Top 5) no PlayFab
  // ANTES de publicar troféus de Season_N no Roster.
  // Sem o push separado de domain: "inbox", mergeAdminConfigForCloudWrite descartaria inboxMessages por isolamento de domínio!
  let syncedCfg = await pushAdminConfigToPlayFab(nextConfig, {
    domain: "season",
    allowSeasonChange: true,
  });
  if ((finalization.createdMessages?.length ?? 0) > 0 || (nextConfig.inboxMessages?.length ?? 0) > 0) {
    try {
      const mergedWithInbox = saveAdminConfig({
        ...syncedCfg,
        inboxMessages: nextConfig.inboxMessages,
      });
      syncedCfg = await pushAdminConfigToPlayFab(mergedWithInbox, {
        domain: "inbox",
      });
    } catch {
      /* preserva syncedCfg caso falhe o push secundário */
    }
  }

  // 4. Zera pontos ranqueados no registro local e aplica os troféus automaticamente + push para o Roster na nuvem
  const reg = loadRegistry();
  for (const key of Object.keys(reg)) {
    const acc = reg[key];
    acc.profile.tournamentPoints = 0;
    acc.profile.bestTournamentPoints = 0;
    acc.profile.tournamentRankId = "bronze_1";
    acc.profile.rankedSeasonId = nextRankedSeasonId;
    acc.profile.dailyTournamentEntries = 0;
    acc.updatedAt = nowIso;
  }
  saveRegistry(reg);

  if (finalization.autoTrophyGrants.length > 0) {
    try {
      await grantTournamentMedalsBatchToPlayers(finalization.autoTrophyGrants);
    } catch {
      /* ignore */
    }
  }

  invalidatePioneersCache();

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("desafios:weekly-tournament-updated"));
    window.dispatchEvent(new CustomEvent("desafios:profile-updated"));
  }

  return syncedCfg;
}

/**
 * Restaura a Temporada de Ranqueada para a Temporada #1 (com +7 dias padrão e auto-renovação desativada)
 * para reverter um reset automático prematuro e preservar/reconciliar as patentes dos alunos a partir do PlayFab.
 */
export async function restoreRankedSeasonToOne(options?: {
  extendDays?: number;
}): Promise<PlatformAdminConfig> {
  const cfg = loadAdminConfig();
  const extendDays = Math.max(1, options?.extendDays ?? 7);
  const now = new Date();
  const nextEnd = extendSeasonDate(now, extendDays);
  const start = new Date(2026, 10, 1, 0, 0, 0, 0);
  const totalDays = Math.max(
    1,
    Math.round((nextEnd.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)),
  );

  const reg = loadRegistry();
  const nowIso = now.toISOString();
  for (const key of Object.keys(reg)) {
    const acc = reg[key];
    if ((acc.profile.rankedSeasonId ?? 1) > 1) {
      acc.profile.rankedSeasonId = 1;
      acc.updatedAt = nowIso;
    }
  }
  saveRegistry(reg);
  invalidatePioneersCache();
  alignedAccountSignatures.clear();
  alignedReadOnlyAccountCache = new WeakMap();

  const cleanedHistory = (cfg.resetHistory ?? []).filter(
    (entry) => !(entry.id.startsWith("rst_rnk_") && entry.seasonId === 1),
  );

  const nextConfig: PlatformAdminConfig = {
    ...cfg,
    autoRenewSeason: false,
    rankedSeasonId: 1,
    rankedSeasonName: "Temporada 1 Ranqueada • SEMED Coari",
    rankedSeasonStartAt: start.toISOString(),
    rankedSeasonEndAt: nextEnd.toISOString(),
    rankedSeasonDurationDays: totalDays,
    resetHistory: cleanedHistory,
  };

  const pushed = await pushAdminConfigToPlayFab(nextConfig, {
    domain: "season",
    allowSeasonChange: true,
  });

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("desafios:weekly-tournament-updated"));
    window.dispatchEvent(new CustomEvent("desafios:profile-updated"));
  }

  return pushed;
}

/* --------------------- Sync Admin Config with PlayFab --------------------- */

/**
 * A configuração global (jogos visíveis, trava SEMED26 etc.) é gravada pelo ADM nos
 * "User Data" PÚBLICOS da conta administradora no PlayFab. Qualquer outra sessão
 * (aluno logado ou visitante) consegue ler esses dados com GetUserData, sem precisar
 * fazer login na conta do ADM — evitando o bloqueio 429 (limite de logins por conta).
 */
const ADMIN_CONFIG_OWNER_PLAYFAB_ID = "1B2E1517154B2D49";
const ADMIN_CONFIG_USERDATA_KEY = "PlatformAdminConfig";
const ADMIN_NOTIFS_USERDATA_KEY = "PlatformAdminMedalsNotifs";
const ADMIN_INBOX_USERDATA_KEY = "PlatformAdminInbox";
const ADMIN_CATALOGS_USERDATA_KEY = "PlatformAdminCatalogs";
export const ADMIN_CARDS_META_USERDATA_KEY = "PlatformAdminCardsMeta";
export const ADMIN_CARDS_CHUNK_PREFIX = "PlatformAdminCards_";
const INITIAL_CARDS_CHUNK_READ_COUNT = 8;
const REMOTE_CONFIG_CACHE_KEY = "desafios-remote-admin-config-v1";
const LOCAL_CARDS_BACKUP_KEY = "desafios-cards-catalog-backup-v1";
const VIEWER_TICKET_KEY = "desafios-playfab-viewer-ticket-v1";
const VIEWER_USERNAME = "semedvisitante";
const VIEWER_PASSWORD = "SemedVisitante2026";
const VIEWER_TICKET_TTL_MS = 20 * 60 * 60 * 1000; // tickets PlayFab valem 24h

export interface PushAdminConfigOptions extends MergeAdminConfigWriteOptions {
  /** Domínio funcional que originou o salvamento (evita Lost Update entre abas/ADMs). */
  domain?: AdminConfigWriteDomain;
  /** Autoriza explicitamente gravar alterações no catálogo de cartas (usado pela aba Cartas & Pacotes). */
  allowCardsCatalogWrite?: boolean;
  /** Confirmação explícita para esvaziar o catálogo de cartas na nuvem (0 cartas). */
  allowEmptyCardsCatalog?: boolean;
}

function storeLocalCardsBackup(cards: CardDefinition[]) {
  if (typeof window === "undefined" || !Array.isArray(cards) || cards.length === 0) return;
  safeLocalStorageSet(LOCAL_CARDS_BACKUP_KEY, JSON.stringify(cards));
}

function loadLocalCardsBackup(): CardDefinition[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_CARDS_BACKUP_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CardDefinition[]) : [];
  } catch {
    return [];
  }
}

let cachedViewerTicket: string | null = null;
let cachedViewerTicketTime = 0;
let inFlightViewerTicketPromise: Promise<string | null> | null = null;
let inFlightConfigSyncPromise: Promise<PlatformAdminConfig> | null = null;
let lastAdminCloudSyncError: string | null = null;
let hasSyncedAdminConfigFromCloud = false;

/** Último erro ao publicar a configuração do ADM na nuvem (null = sucesso). */
export function getLastAdminCloudSyncError(): string | null {
  return lastAdminCloudSyncError;
}

function loadCachedRemoteConfig(): Partial<PlatformAdminConfig> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(REMOTE_CONFIG_CACHE_KEY);
    return raw ? (JSON.parse(raw) as Partial<PlatformAdminConfig>) : null;
  } catch {
    return null;
  }
}

function storeCachedRemoteConfig(_raw: string) {
  // Evita duplicar ~235 KB extras no localStorage (saveAdminConfig já persiste em desafios-logica-admin-config-v1).
  // Remove eventual cópia legada redundante para liberar cota no navegador.
  if (typeof window === "undefined") return;
  try {
    if (window.localStorage.getItem(REMOTE_CONFIG_CACHE_KEY) !== null) {
      window.localStorage.removeItem(REMOTE_CONFIG_CACHE_KEY);
    }
  } catch {
    /* ignore */
  }
}

export function isCanonicalViewerTicket(ticket: string | null | undefined): boolean {
  if (!ticket) return false;
  // No PlayFab real, o SessionTicket sempre começa com "<PlayFabId>-<TitleId>-...".
  // Apenas a conta oficial semedvisitante (1B2E1517154B2D49) é membro dos SharedGroups.
  // Tickets aleatórios de fallback ("semedv...") têm outro PlayFabId e não devem ficar cacheados.
  if (ticket.includes("-")) {
    return ticket.toUpperCase().startsWith(`${ADMIN_CONFIG_OWNER_PLAYFAB_ID.toUpperCase()}-`);
  }
  return true;
}

/** Ticket de leitura/serviço reaproveitado por até 20h no dispositivo (sempre priorizando semedvisitante). */
export async function getViewerPlayFabTicket(): Promise<string | null> {
  if (
    cachedViewerTicket &&
    isCanonicalViewerTicket(cachedViewerTicket) &&
    Date.now() - cachedViewerTicketTime < VIEWER_TICKET_TTL_MS
  ) {
    return cachedViewerTicket;
  }
  if (cachedViewerTicket && !isCanonicalViewerTicket(cachedViewerTicket)) {
    cachedViewerTicket = null;
    cachedViewerTicketTime = 0;
  }
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(VIEWER_TICKET_KEY);
      if (raw) {
        const cached = JSON.parse(raw) as { ticket: string; at: number };
        if (
          cached.ticket &&
          isCanonicalViewerTicket(cached.ticket) &&
          Date.now() - cached.at < VIEWER_TICKET_TTL_MS
        ) {
          cachedViewerTicket = cached.ticket;
          cachedViewerTicketTime = cached.at;
          return cached.ticket;
        }
        window.localStorage.removeItem(VIEWER_TICKET_KEY);
      }
    } catch {
      /* ignore */
    }
  }
  if (inFlightViewerTicketPromise) return inFlightViewerTicketPromise;

  inFlightViewerTicketPromise = (async () => {
    try {
      let res = await callPlayFabClient<PlayFabLoginPayload>("LoginWithPlayFab", {
        Username: VIEWER_USERNAME,
        Password: VIEWER_PASSWORD,
      });
      if (!res.data?.SessionTicket && res.errorCode === "AccountNotFound") {
        res = await callPlayFabClient<PlayFabLoginPayload>("RegisterPlayFabUser", {
          Username: VIEWER_USERNAME,
          Password: VIEWER_PASSWORD,
          RequireBothUsernameAndEmail: false,
        });
      }
      // Nunca criar contas descartáveis ("semedv*") no PlayFab em caso de 429/falha da conta compartilhada
      const ticket = res.data?.SessionTicket ?? null;
      if (ticket && isCanonicalViewerTicket(ticket)) {
        cachedViewerTicket = ticket;
        cachedViewerTicketTime = Date.now();
        if (typeof window !== "undefined") {
          safeLocalStorageSet(
            VIEWER_TICKET_KEY,
            JSON.stringify({ ticket, at: cachedViewerTicketTime }),
          );
        }
      }
      return ticket;
    } finally {
      inFlightViewerTicketPromise = null;
    }
  })();

  return inFlightViewerTicketPromise;
}

function clearViewerTicket() {
  cachedViewerTicket = null;
  cachedViewerTicketTime = 0;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(VIEWER_TICKET_KEY);
  } catch {
    /* ignore */
  }
}

async function readRemoteAdminConfigRaw(ticket: string): Promise<{ raw: string | null; ok: boolean }> {
  const initialKeys: string[] = [
    ADMIN_CONFIG_USERDATA_KEY,
    ADMIN_NOTIFS_USERDATA_KEY,
    ADMIN_INBOX_USERDATA_KEY,
    ADMIN_CATALOGS_USERDATA_KEY,
    ADMIN_CARDS_META_USERDATA_KEY,
  ];
  for (let i = 0; i < INITIAL_CARDS_CHUNK_READ_COUNT; i++) {
    initialKeys.push(`${ADMIN_CARDS_CHUNK_PREFIX}${i}`);
  }

  const res = await callPlayFabClient<{ Data?: Record<string, { Value: string }> }>(
    "GetUserData",
    {
      PlayFabId: ADMIN_CONFIG_OWNER_PLAYFAB_ID,
      Keys: initialKeys,
    },
    ticket,
  );

  // Nunca cai em fallback de SharedGroup congelado quando GetUserData falha por rede/429.
  if (res.error) {
    return { raw: null, ok: false };
  }

  const dataMap = res.data?.Data ?? {};
  const baseRaw = dataMap[ADMIN_CONFIG_USERDATA_KEY]?.Value ?? null;
  if (baseRaw) {
    let parsed: Partial<PlatformAdminConfig>;
    try {
      parsed = JSON.parse(baseRaw) as Partial<PlatformAdminConfig>;
    } catch {
      return { raw: null, ok: false };
    }

    // Parse isolado por chave: erro em notificações ou inbox JAMAIS descarta catálogos/cartas
    const notifsRaw = dataMap[ADMIN_NOTIFS_USERDATA_KEY]?.Value;
    if (notifsRaw) {
      try {
        parsed.adminMedalNotifications = JSON.parse(notifsRaw);
      } catch {
        /* mantém ausente/local sem afetar demais chaves */
      }
    }

    const inboxRaw = dataMap[ADMIN_INBOX_USERDATA_KEY]?.Value;
    if (inboxRaw) {
      try {
        parsed.inboxMessages = JSON.parse(inboxRaw);
      } catch {
        /* mantém ausente/local sem afetar demais chaves */
      }
    }

    let legacyCardsCatalog: CardDefinition[] | undefined;
    const catalogsRaw = dataMap[ADMIN_CATALOGS_USERDATA_KEY]?.Value;
    if (catalogsRaw) {
      try {
        const catObj = JSON.parse(catalogsRaw) as Partial<PlatformAdminConfig>;
        if (Array.isArray(catObj.cardsCatalog)) legacyCardsCatalog = catObj.cardsCatalog;
        if (catObj.cardPacks) parsed.cardPacks = catObj.cardPacks;
        if (catObj.chestsCatalog) parsed.chestsCatalog = catObj.chestsCatalog;
        if (catObj.avatarsCatalog) parsed.avatarsCatalog = catObj.avatarsCatalog;
        if (catObj.aurasCatalog) parsed.aurasCatalog = catObj.aurasCatalog;
      } catch {
        /* mantém ausente/local sem afetar demais chaves */
      }
    }

    const cardsMetaRaw = dataMap[ADMIN_CARDS_META_USERDATA_KEY]?.Value;
    if (cardsMetaRaw) {
      let expectedChunks = 0;
      try {
        const metaPreview = JSON.parse(cardsMetaRaw) as { chunkCount?: number };
        if (typeof metaPreview.chunkCount === "number" && Number.isFinite(metaPreview.chunkCount)) {
          expectedChunks = Math.max(0, Math.min(MAX_CARDS_CHUNKS, Math.floor(metaPreview.chunkCount)));
        }
      } catch {
        expectedChunks = 0;
      }

      const chunkRaws: Array<string | null | undefined> = [];
      for (let i = 0; i < Math.min(expectedChunks, INITIAL_CARDS_CHUNK_READ_COUNT); i++) {
        chunkRaws[i] = dataMap[`${ADMIN_CARDS_CHUNK_PREFIX}${i}`]?.Value;
      }

      // Busca chunks extras (8..expectedChunks-1) se o catálogo for muito grande
      if (expectedChunks > INITIAL_CARDS_CHUNK_READ_COUNT) {
        const extraKeys: string[] = [];
        for (let i = INITIAL_CARDS_CHUNK_READ_COUNT; i < expectedChunks; i++) {
          extraKeys.push(`${ADMIN_CARDS_CHUNK_PREFIX}${i}`);
        }
        const extraRes = await callPlayFabClient<{ Data?: Record<string, { Value: string }> }>(
          "GetUserData",
          {
            PlayFabId: ADMIN_CONFIG_OWNER_PLAYFAB_ID,
            Keys: extraKeys,
          },
          ticket,
        );
        if (!extraRes.error && extraRes.data?.Data) {
          for (let i = INITIAL_CARDS_CHUNK_READ_COUNT; i < expectedChunks; i++) {
            chunkRaws[i] = extraRes.data.Data[`${ADMIN_CARDS_CHUNK_PREFIX}${i}`]?.Value;
          }
        }
      }

      const chunkRes = deserializeCardsCatalogChunks(cardsMetaRaw, chunkRaws);
      if (chunkRes.ok) {
        parsed.cardsCatalog = chunkRes.cards;
        if (chunkRes.cards.length > 0) {
          storeLocalCardsBackup(chunkRes.cards);
        }
      } else if (legacyCardsCatalog && legacyCardsCatalog.length > 0) {
        parsed.cardsCatalog = legacyCardsCatalog;
        storeLocalCardsBackup(legacyCardsCatalog);
      } else {
        // Leitura parcial de chunks: omite cardsCatalog para não sobrescrever o cache local
        delete parsed.cardsCatalog;
      }
    } else if (Array.isArray(legacyCardsCatalog)) {
      parsed.cardsCatalog = legacyCardsCatalog;
      if (legacyCardsCatalog.length > 0) {
        storeLocalCardsBackup(legacyCardsCatalog);
      }
    }

    return { raw: JSON.stringify(parsed), ok: true };
  }

  // Não utiliza mais o SharedGroup legado congelado (SEMED_PLATFORM_CONFIG_V1) como fallback.
  return { raw: null, ok: true };
}

function applyRemoteConfig(
  localCfg: PlatformAdminConfig,
  remote: Partial<PlatformAdminConfig>,
): PlatformAdminConfig {
  // Se a leitura remota veio sem cardsCatalog (ex.: falha parcial de chunks), preserva o catálogo local/backup.
  const preservedLocalCards =
    Array.isArray(localCfg.cardsCatalog) && localCfg.cardsCatalog.length > 0
      ? localCfg.cardsCatalog
      : loadLocalCardsBackup();
  const nextCardsCatalog = Array.isArray(remote.cardsCatalog)
    ? remote.cardsCatalog
    : preservedLocalCards;
  if (nextCardsCatalog.length > 0) {
    storeLocalCardsBackup(nextCardsCatalog);
  }
  // A configuração publicada pelo ADM é sempre a fonte da verdade; preserva updatedAt remoto para evitar eventos redundantes.
  return saveAdminConfig(
    {
      ...localCfg,
      ...remote,
      cardsCatalog: nextCardsCatalog,
      enabledGames: { ...DEFAULT_ENABLED_GAMES, ...(remote.enabledGames ?? {}) },
      gameCodes: { ...localCfg.gameCodes, ...(remote.gameCodes ?? {}) },
    } as PlatformAdminConfig,
    { preserveUpdatedAt: true },
  );
}

export async function syncAdminConfigFromPlayFab(sessionTicket?: string): Promise<PlatformAdminConfig> {
  if (inFlightConfigSyncPromise && !sessionTicket) return inFlightConfigSyncPromise;

  const run = async (): Promise<PlatformAdminConfig> => {
    const localCfg = loadAdminConfig();
    if (!isPlayFabConfigured()) return checkAndApplyScheduledReset({ fromCloudSync: true });

    // 1. Sessão do próprio aluno (nunca marcador admin-*); 2. ticket de visitante (cacheado por dispositivo).
    const candidates: Array<() => Promise<string | null>> = [
      async () => {
        const tk = sessionTicket ?? loadStoredSession()?.sessionTicket ?? null;
        return tk && !tk.startsWith("admin-") ? tk : null;
      },
      () => getViewerPlayFabTicket(),
    ];

    for (let i = 0; i < candidates.length; i++) {
      try {
        const ticket = await candidates[i]();
        if (!ticket) continue;
        const [{ raw, ok }, titleRemote] = await Promise.all([
          readRemoteAdminConfigRaw(ticket),
          fetchTitleDataAdminConfig(callPlayFabClient, ticket),
        ]);
        if (!ok && !titleRemote) {
          if (i === 1) clearViewerTicket(); // ticket expirado: renova no próximo acesso
          continue;
        }
        hasSyncedAdminConfigFromCloud = true;
        if (!raw && !titleRemote) return checkAndApplyScheduledReset({ fromCloudSync: true }); // ADM ainda não publicou nada
        let remote: Partial<PlatformAdminConfig> = raw
          ? (JSON.parse(raw) as Partial<PlatformAdminConfig>)
          : {};
        if (titleRemote) {
          // Precedência absoluta do TitleData (escrito apenas por ADM verificado via CloudScript):
          // impede que alguém usando a conta legada semedvisitante sobrescreva configurações globais gravando configRevision alto em UserData.
          const titleRev = Math.max(0, Math.floor(Number(titleRemote.configRevision) || 0));
          if (!raw || titleRev > 0) {
            const preservedHeavy: Partial<PlatformAdminConfig> = {};
            const heavyKeys = [
              "cardsCatalog",
              "cardPacks",
              "chestsCatalog",
              "avatarsCatalog",
              "aurasCatalog",
              "inboxMessages",
              "adminMedalNotifications",
            ] as const;
            for (const hk of heavyKeys) {
              const remVal = remote[hk];
              const titVal = titleRemote[hk];
              if (
                Array.isArray(remVal) &&
                remVal.length > 0 &&
                (!Array.isArray(titVal) || titVal.length === 0)
              ) {
                (preservedHeavy as Record<string, unknown>)[hk] = remVal;
              }
            }
            remote = { ...remote, ...titleRemote, ...preservedHeavy };
          }
        }
        storeCachedRemoteConfig(JSON.stringify(remote));
        applyRemoteConfig(localCfg, remote);
        return checkAndApplyScheduledReset({ fromCloudSync: true });
      } catch {
        /* tenta o próximo caminho */
      }
    }

    // Sem conexão / bloqueio temporário: usa a última configuração recebida do ADM sem disparar reset prematuro.
    const cached = loadCachedRemoteConfig();
    return cached ? applyRemoteConfig(localCfg, cached) : localCfg;
  };

  if (sessionTicket) return run();
  inFlightConfigSyncPromise = run().finally(() => {
    inFlightConfigSyncPromise = null;
  });
  return inFlightConfigSyncPromise;
}

export async function acquireCanonicalConfigWriteTicket(): Promise<string | null> {
  let ticket = await getViewerPlayFabTicket();
  if (ticket && isCanonicalViewerTicket(ticket)) {
    return ticket;
  }
  clearViewerTicket();
  ticket = await getViewerPlayFabTicket();
  if (ticket && isCanonicalViewerTicket(ticket)) {
    return ticket;
  }
  return null;
}

export interface PlayFabStorageHealthReport {
  ok: boolean;
  error?: string;
  totalOwnerBytes: number;
  cardsCount: number;
  cardsChunksCount: number;
  configRevision: number;
  keys: Array<{ key: string; bytes: number; lastUpdated?: string }>;
  rosterKeysCount: number;
  rosterTotalBytes: number;
  notificationsKeysCount: number;
  promoCodesBytes: number;
  gameRecordsBytes: number;
}

/**
 * Consulta somente leitura do tamanho real das chaves críticas no PlayFab
 * para exibição no Monitor de Saúde do Painel ADM (aba Sistema).
 */
export async function fetchPlayFabStorageHealth(): Promise<PlayFabStorageHealthReport> {
  const empty: PlayFabStorageHealthReport = {
    ok: false,
    totalOwnerBytes: 0,
    cardsCount: 0,
    cardsChunksCount: 0,
    configRevision: 0,
    keys: [],
    rosterKeysCount: 0,
    rosterTotalBytes: 0,
    notificationsKeysCount: 0,
    promoCodesBytes: 0,
    gameRecordsBytes: 0,
  };
  if (!isPlayFabConfigured()) {
    return { ...empty, error: "PlayFab não configurado." };
  }
  const ticket = await getViewerPlayFabTicket();
  if (!ticket) {
    return { ...empty, error: "Não foi possível autenticar no PlayFab." };
  }

  const measureBytes = (text: string) =>
    typeof TextEncoder !== "undefined" ? new TextEncoder().encode(text).length : text.length * 2;

  const [udRes, rosterRes, notifsSgRes, promoSgRes, recordsSgRes] = await Promise.all([
    callPlayFabClient<{ Data?: Record<string, { Value: string; LastUpdated?: string }> }>(
      "GetUserData",
      { PlayFabId: ADMIN_CONFIG_OWNER_PLAYFAB_ID },
      ticket,
    ),
    callPlayFabClient<{ Data?: Record<string, { Value: string }> }>(
      "GetSharedGroupData",
      { SharedGroupId: ROSTER_SHARED_GROUP_ID },
      ticket,
    ),
    callPlayFabClient<{ Data?: Record<string, { Value: string }> }>(
      "GetSharedGroupData",
      { SharedGroupId: ADMIN_NOTIFICATIONS_SHARED_GROUP_ID },
      ticket,
    ),
    callPlayFabClient<{ Data?: Record<string, { Value: string }> }>(
      "GetSharedGroupData",
      { SharedGroupId: "SEMED_PROMO_CODES_V1" },
      ticket,
    ),
    callPlayFabClient<{ Data?: Record<string, { Value: string }> }>(
      "GetSharedGroupData",
      { SharedGroupId: "SEMED_GAME_RECORDS_V2" },
      ticket,
    ),
  ]);

  if (udRes.error) {
    return { ...empty, error: udRes.error };
  }

  const udMap = udRes.data?.Data ?? {};
  const keys: PlayFabStorageHealthReport["keys"] = [];
  let totalOwnerBytes = 0;
  let cardsCount = 0;
  let cardsChunksCount = 0;
  let configRevision = 0;

  for (const [k, entry] of Object.entries(udMap)) {
    const val = entry?.Value ?? "";
    const bytes = measureBytes(val);
    totalOwnerBytes += bytes;
    keys.push({ key: k, bytes, lastUpdated: entry?.LastUpdated });
    if (k === ADMIN_CARDS_META_USERDATA_KEY && val) {
      try {
        const meta = JSON.parse(val) as { totalCards?: number; chunkCount?: number };
        cardsCount = Math.max(0, Math.floor(Number(meta.totalCards) || 0));
        cardsChunksCount = Math.max(0, Math.floor(Number(meta.chunkCount) || 0));
      } catch {
        /* ignore */
      }
    }
    if (k === ADMIN_CONFIG_USERDATA_KEY && val) {
      try {
        const cfg = JSON.parse(val) as { configRevision?: number };
        configRevision = Math.max(0, Math.floor(Number(cfg.configRevision) || 0));
      } catch {
        /* ignore */
      }
    }
  }
  keys.sort((a, b) => b.bytes - a.bytes);

  const rosterData = rosterRes.data?.Data ?? {};
  const rosterKeysCount = Object.keys(rosterData).length;
  let rosterTotalBytes = 0;
  for (const v of Object.values(rosterData)) {
    rosterTotalBytes += measureBytes(v?.Value ?? "");
  }

  const notificationsKeysCount = Object.keys(notifsSgRes.data?.Data ?? {}).length;

  let promoCodesBytes = 0;
  for (const v of Object.values(promoSgRes.data?.Data ?? {})) {
    promoCodesBytes += measureBytes(v?.Value ?? "");
  }

  let gameRecordsBytes = 0;
  for (const v of Object.values(recordsSgRes.data?.Data ?? {})) {
    gameRecordsBytes += measureBytes(v?.Value ?? "");
  }

  return {
    ok: true,
    totalOwnerBytes,
    cardsCount,
    cardsChunksCount,
    configRevision,
    keys,
    rosterKeysCount,
    rosterTotalBytes,
    notificationsKeysCount,
    promoCodesBytes,
    gameRecordsBytes,
  };
}

export async function pushAdminConfigToPlayFab(
  config: PlatformAdminConfig,
  options?: PushAdminConfigOptions,
): Promise<PlatformAdminConfig> {
  const initialSaved = saveAdminConfig(config);
  if (!isPlayFabConfigured()) {
    lastAdminCloudSyncError = "PlayFab não configurado.";
    return initialSaved;
  }

  // Exige estritamente o ticket da conta oficial (semedvisitante = 1B2E1517154B2D49).
  // Nunca grava em contas descartáveis ("semedv...") ou contas pessoais de ADM para evitar falso positivo.
  let ticket = await acquireCanonicalConfigWriteTicket();
  if (!ticket) {
    lastAdminCloudSyncError =
      "Não foi possível autenticar a conta oficial de configuração no PlayFab (1B2E1517154B2D49). Aguarde alguns segundos e tente novamente.";
    return initialSaved;
  }

  const incomingCards = Array.isArray(initialSaved.cardsCatalog) ? initialSaved.cardsCatalog : [];
  if (incomingCards.length > 0) {
    storeLocalCardsBackup(incomingCards);
  }

  // Lê o estado atual completo do servidor (sem os chunks pesados de cartas) para:
  // 1) Isolamento por domínio (evita Lost Update entre dois ADMs/abas diferentes)
  // 2) Trava anti-wipe universal para TODAS as coleções críticas + proteção de temporada
  let remoteHasCardsMeta = false;
  let remoteCardsCount = 0;
  let remotePrevChunkCount = 0;
  let remoteLegacyCards: CardDefinition[] | null = null;
  let remoteMergedState: Partial<PlatformAdminConfig> | null = null;

  const inspectRes = await callPlayFabClient<{ Data?: Record<string, { Value: string }> }>(
    "GetUserData",
    {
      PlayFabId: ADMIN_CONFIG_OWNER_PLAYFAB_ID,
      Keys: [
        ADMIN_CONFIG_USERDATA_KEY,
        ADMIN_NOTIFS_USERDATA_KEY,
        ADMIN_INBOX_USERDATA_KEY,
        ADMIN_CATALOGS_USERDATA_KEY,
        ADMIN_CARDS_META_USERDATA_KEY,
      ],
    },
    ticket,
  );
  if (!inspectRes.error && inspectRes.data?.Data) {
    const inspectMap = inspectRes.data.Data;
    const baseRaw = inspectMap[ADMIN_CONFIG_USERDATA_KEY]?.Value;
    if (baseRaw) {
      try {
        remoteMergedState = JSON.parse(baseRaw) as Partial<PlatformAdminConfig>;
      } catch {
        remoteMergedState = {};
      }
    }
    const notifsRaw = inspectMap[ADMIN_NOTIFS_USERDATA_KEY]?.Value;
    if (notifsRaw && remoteMergedState) {
      try {
        remoteMergedState.adminMedalNotifications = JSON.parse(notifsRaw);
      } catch {
        /* ignore */
      }
    }
    const inboxRaw = inspectMap[ADMIN_INBOX_USERDATA_KEY]?.Value;
    if (inboxRaw && remoteMergedState) {
      try {
        remoteMergedState.inboxMessages = JSON.parse(inboxRaw);
      } catch {
        /* ignore */
      }
    }
    const legRaw = inspectMap[ADMIN_CATALOGS_USERDATA_KEY]?.Value;
    if (legRaw) {
      try {
        const legObj = JSON.parse(legRaw) as Partial<PlatformAdminConfig>;
        if (remoteMergedState) {
          if (legObj.cardPacks) remoteMergedState.cardPacks = legObj.cardPacks;
          if (legObj.chestsCatalog) remoteMergedState.chestsCatalog = legObj.chestsCatalog;
          if (legObj.avatarsCatalog) remoteMergedState.avatarsCatalog = legObj.avatarsCatalog;
          if (legObj.aurasCatalog) remoteMergedState.aurasCatalog = legObj.aurasCatalog;
        }
        if (Array.isArray(legObj.cardsCatalog) && legObj.cardsCatalog.length > 0) {
          remoteLegacyCards = legObj.cardsCatalog;
        }
      } catch {
        /* ignore */
      }
    }
    const metaRaw = inspectMap[ADMIN_CARDS_META_USERDATA_KEY]?.Value;
    if (metaRaw) {
      remoteHasCardsMeta = true;
      try {
        const metaObj = JSON.parse(metaRaw) as { totalCards?: number; chunkCount?: number };
        remoteCardsCount = Math.max(0, Math.floor(Number(metaObj.totalCards) || 0));
        remotePrevChunkCount = Math.max(0, Math.floor(Number(metaObj.chunkCount) || 0));
      } catch {
        /* ignore */
      }
    } else if (remoteLegacyCards) {
      remoteCardsCount = remoteLegacyCards.length;
    }
  }

  // Isolamento: somente a aba Cartas & Pacotes (allowCardsCatalogWrite / domain="cards") — ou migração inicial com cartas > 0 — grava nas chaves de cartas.
  const shouldWriteCards =
    Boolean(options?.allowCardsCatalogWrite) ||
    options?.domain === "cards" ||
    (incomingCards.length > 0 && !remoteHasCardsMeta);

  // Trava anti-wipe estrita para cardsCatalog baseada na contagem real em PlatformAdminCardsMeta
  if (
    shouldWriteCards &&
    remoteCardsCount > 0 &&
    incomingCards.length === 0 &&
    !options?.allowEmptyCardsCatalog
  ) {
    lastAdminCloudSyncError = `Proteção anti-perda ativada: o servidor possui ${remoteCardsCount} carta(s) e o envio com catálogo vazio foi bloqueado.`;
    return initialSaved;
  }

  // Aplica merge por domínio + anti-wipe universal em todas as coleções + incremento de configRevision
  const mergeRes = mergeAdminConfigForCloudWrite(remoteMergedState, initialSaved, options);
  if (mergeRes.blockedError) {
    lastAdminCloudSyncError = mergeRes.blockedError;
    return initialSaved;
  }

  const saved = saveAdminConfig(mergeRes.merged);
  const finalCards = Array.isArray(saved.cardsCatalog) ? saved.cardsCatalog : [];
  if (finalCards.length > 0) {
    storeLocalCardsBackup(finalCards);
  }

  // Separa arrays/catálogos pesados em chaves próprias para nunca estourar limites do PlayFab
  const {
    adminMedalNotifications,
    inboxMessages,
    cardsCatalog: _omitCardsFromCore,
    cardPacks,
    chestsCatalog,
    avatarsCatalog,
    aurasCatalog,
    ...coreConfig
  } = saved;
  const trimmedNotifs = Array.isArray(adminMedalNotifications)
    ? adminMedalNotifications.slice(0, 200)
    : [];
  const trimmedInbox = Array.isArray(inboxMessages)
    ? [...inboxMessages]
        .sort((a, b) => Date.parse(b?.createdAt || "") - Date.parse(a?.createdAt || ""))
        .slice(0, INBOX_RETENTION_LIMIT)
    : [];

  // PlatformAdminCatalogs armazena apenas pacotes, baús, avatares e auras.
  // Se o servidor ainda só tiver cartas no formato legado e esta chamada NÃO for da aba Cartas, preserva-as intactas.
  const catalogsPayload: Record<string, unknown> = {
    cardPacks,
    chestsCatalog,
    avatarsCatalog,
    aurasCatalog,
    ...(!remoteHasCardsMeta && !shouldWriteCards && remoteLegacyCards
      ? { cardsCatalog: remoteLegacyCards }
      : {}),
  };

  const dataPayload: Record<string, string> = {
    [ADMIN_CONFIG_USERDATA_KEY]: JSON.stringify(coreConfig),
    [ADMIN_NOTIFS_USERDATA_KEY]: JSON.stringify(trimmedNotifs),
    [ADMIN_INBOX_USERDATA_KEY]: JSON.stringify(trimmedInbox),
    [ADMIN_CATALOGS_USERDATA_KEY]: JSON.stringify(catalogsPayload),
  };

  const catalogsBytes =
    typeof TextEncoder !== "undefined"
      ? new TextEncoder().encode(dataPayload[ADMIN_CATALOGS_USERDATA_KEY]).length
      : dataPayload[ADMIN_CATALOGS_USERDATA_KEY].length;
  if (catalogsBytes > 98_000) {
    lastAdminCloudSyncError = `Catálogo da Loja/Baús (${Math.round(catalogsBytes / 1024)} KB) excedeu o limite de 98 KB do PlayFab. Reduza imagens base64 ou itens customizados.`;
    return saved;
  }

  const writeUpdateWithRetry = async (
    payload: { Data?: Record<string, string>; KeysToRemove?: string[]; Permission: "Public" },
  ) => {
    let attempt = await callPlayFabClient("UpdateUserData", payload, ticket!);
    if (attempt.error) {
      clearViewerTicket();
      clearCachedAdminPlayFabTicket();
      const renewed = await acquireCanonicalConfigWriteTicket();
      if (renewed) {
        ticket = renewed;
        attempt = await callPlayFabClient("UpdateUserData", payload, ticket);
      }
    }
    return attempt;
  };

  // 1. Se autorizado, grava primeiro as fatias do catálogo de cartas em chaves dedicadas (PlatformAdminCards_0..N + Meta por último)
  if (shouldWriteCards) {
    let serializedCards: { meta: ReturnType<typeof serializeCardsCatalogChunks>["meta"]; chunks: string[] };
    try {
      serializedCards = serializeCardsCatalogChunks(finalCards);
    } catch (err) {
      lastAdminCloudSyncError =
        err instanceof Error ? err.message : "Falha ao serializar blocos do catálogo de cartas.";
      return saved;
    }
    const { meta, chunks } = serializedCards;
    if (chunks.length > MAX_CARDS_CHUNKS) {
      lastAdminCloudSyncError = `Catálogo de cartas excedeu o limite máximo de ${MAX_CARDS_CHUNKS} blocos.`;
      return saved;
    }

    // Envia blocos de dados em lotes de até 4 chaves (~180 KB máx. por request, bem abaixo de 300 KB)
    const CHUNKS_PER_REQUEST = 4;
    for (let i = 0; i < chunks.length; i += CHUNKS_PER_REQUEST) {
      const batchData: Record<string, string> = {};
      for (let j = i; j < Math.min(chunks.length, i + CHUNKS_PER_REQUEST); j++) {
        batchData[`${ADMIN_CARDS_CHUNK_PREFIX}${j}`] = chunks[j];
      }
      const chunkWriteRes = await writeUpdateWithRetry({
        Data: batchData,
        Permission: "Public",
      });
      if (chunkWriteRes.error) {
        lastAdminCloudSyncError = chunkWriteRes.error;
        return saved;
      }
    }

    // Commit atômico: grava PlatformAdminCardsMeta primeiro e remove blocos antigos excedentes em lotes de até 10 chaves
    const keysToRemove: string[] = [];
    for (let k = chunks.length; k < remotePrevChunkCount; k++) {
      keysToRemove.push(`${ADMIN_CARDS_CHUNK_PREFIX}${k}`);
    }
    const metaWriteRes = await writeUpdateWithRetry({
      Data: { [ADMIN_CARDS_META_USERDATA_KEY]: JSON.stringify(meta) },
      Permission: "Public",
    });
    if (metaWriteRes.error) {
      lastAdminCloudSyncError = metaWriteRes.error;
      return saved;
    }
    if (keysToRemove.length > 0) {
      for (const removeBatch of splitIntoPlayFabKeyBatches(keysToRemove, 10)) {
        const pruneRes = await writeUpdateWithRetry({
          KeysToRemove: removeBatch,
          Permission: "Public",
        });
        if (pruneRes.error) {
          lastAdminCloudSyncError = pruneRes.error;
          return saved;
        }
      }
    }
  }

  // 2. Grava a configuração central e os catálogos auxiliares (sem risco de estourar payload junto com cartas)
  const res = await writeUpdateWithRetry({
    Data: dataPayload,
    Permission: "Public",
  });

  if (res.error) {
    lastAdminCloudSyncError = res.error;
  } else {
    lastAdminCloudSyncError = null;
    hasSyncedAdminConfigFromCloud = true;
    storeCachedRemoteConfig(JSON.stringify(saved));
    const realAdminTicket = await getAdminPlayFabTicket();
    if (realAdminTicket && !realAdminTicket.startsWith("admin-")) {
      // Espelha somente coreConfig no TitleData (preservando configRevision já incrementada e sem estourar cota de bytes com catálogos)
      const mirrorResult = await saveAdminConfigViaCloudScript(
        callPlayFabClient,
        coreConfig as PlatformAdminConfig,
        {
          domain: options?.domain,
          allowSeasonChange: options?.allowSeasonChange,
          allowEmptyCollections: options?.allowEmptyCollections,
          clearFields: options?.clearFields as readonly string[] | undefined,
          preserveIncomingRevision: true,
        },
        realAdminTicket,
      );
      if (mirrorResult && mirrorResult.ok === false && mirrorResult.error) {
        console.warn("[AdminConfig] Aviso ao espelhar TitleData via CloudScript:", mirrorResult.error);
      }
    }
  }
  return saved;
}

/* --------------------- Auth & Profile Operations --------------------- */

const weekKeyCacheByDate = new Map<string, string>();
function getCurrentWeekKey(now = getOfficialNow()): string {
  const dk = getLocalDateKey(now);
  const cached = weekKeyCacheByDate.get(dk);
  if (cached) return cached;
  const wk = getWeekInfo(now).weekKey;
  if (weekKeyCacheByDate.size > 64) weekKeyCacheByDate.clear();
  weekKeyCacheByDate.set(dk, wk);
  return wk;
}

const aligningPlayerKeys = new Set<string>();
const alignedAccountSignatures = new Map<string, string>();

function computeAccountAlignmentSignature(
  acc: StoredAccount,
  cfg: PlatformAdminConfig,
  todayKey: string,
  currentWeekKey: string,
  tourPoints: number,
  isCurrentActivePlayer: boolean,
  options?: { skipPodiumCleanse?: boolean; skipMedalPrune?: boolean },
): string {
  const p = acc.profile;
  const stats = Array.isArray(acc.stats) ? acc.stats : [];
  let sumPlays = 0;
  let sumWins = 0;
  let sumBestScore = 0;
  let sumBestLevel = 0;
  let sumFlawless = 0;
  for (let i = 0; i < stats.length; i++) {
    const s = stats[i];
    if (!s) continue;
    sumPlays += s.plays ?? 0;
    sumWins += s.wins ?? 0;
    sumBestScore += s.best_score ?? 0;
    sumBestLevel += s.best_level ?? 0;
    sumFlawless += s.flawless_wins ?? 0;
  }
  const disabledGames = ALL_GAME_IDS.filter((g) => cfg.enabledGames?.[g] === false).join(",");
  return `${p.id}|${p.nickNormalized}|${p.xp ?? 0}|${p.seasonXp ?? 0}|${p.level ?? 1}|${p.matchesPlayed ?? 0}|${p.totalMatches ?? 0}|${p.wins ?? 0}|${p.distinctGamesPlayed ?? 0}|${p.tournamentPoints ?? 0}|${p.bestTournamentPoints ?? 0}|${p.tournamentRankId ?? ""}|${p.rankedSeasonId ?? 1}|${p.seasonId ?? 1}|${p.dailyXpDate ?? ""}|${p.dailyPostCapDate ?? ""}|${p.weeklyX1WeekKey ?? ""}|${p.x1Wins ?? 0}|${p.x1Matches ?? 0}|${p.careerPoints ?? -1}|${p.pointsBalance ?? -1}|${p.birthdate ?? ""}|${p.school ?? ""}|${p.grade ?? ""}|${p.turma ?? ""}|${p.unlockedMedals?.length ?? 0}|${p.tournamentMedals?.length ?? 0}|${p.badges?.length ?? 0}|${stats.length}:${sumPlays}:${sumWins}:${sumBestScore}:${sumBestLevel}:${sumFlawless}|${cfg.seasonId}|${cfg.rankedSeasonId ?? 1}|${cfg.customMedals?.length ?? 0}|${disabledGames}|${todayKey}|${currentWeekKey}|${tourPoints}|${isCurrentActivePlayer ? (p.lastDailyLoginPointsDate ?? "") : "inactive"}|${options?.skipPodiumCleanse ? 1 : 0}:${options?.skipMedalPrune ? 1 : 0}`;
}

function computePreAlignmentSignature(
  acc: StoredAccount,
  cfg: PlatformAdminConfig,
  options?: { skipPodiumCleanse?: boolean; skipMedalPrune?: boolean },
) {
  const activeSession = loadStoredSession();
  const isCurrentActivePlayer = Boolean(
    activeSession?.playerId &&
      (acc.profile.nickNormalized === activeSession.playerId ||
        acc.profile.id === activeSession.playerId ||
        (activeSession.playfabId && acc.profile.playfabId === activeSession.playfabId)),
  );
  const authoritativeNow = getAuthoritativeNow();
  const todayKey = getAuthoritativeDateKey(authoritativeNow);
  const currentWeekKey = getCurrentWeekKey(authoritativeNow);
  const currentRankedSeason = cfg.rankedSeasonId ?? 1;
  const playerRankedSeason = acc.profile.rankedSeasonId ?? 1;
  const tourRec =
    playerRankedSeason >= currentRankedSeason
      ? getTournamentStoreRecord(acc.profile.id, acc.profile.nick) ||
        (acc.profile.playfabId ? getTournamentStoreRecord(acc.profile.playfabId, acc.profile.nick) : null) ||
        (acc.profile.nickNormalized ? getTournamentStoreRecord(acc.profile.nickNormalized, acc.profile.nickNormalized) : null)
      : null;
  const tourPoints =
    typeof tourRec?.tournamentPoints === "number" ? Math.max(0, tourRec.tournamentPoints) : 0;
  const preSig = computeAccountAlignmentSignature(
    acc,
    cfg,
    todayKey,
    currentWeekKey,
    tourPoints,
    isCurrentActivePlayer,
    options,
  );
  return {
    isCurrentActivePlayer,
    authoritativeNow,
    todayKey,
    currentWeekKey,
    currentRankedSeason,
    playerRankedSeason,
    tourRec,
    tourPoints,
    preSig,
  };
}

export function ensurePlayerSeasonAlignedReadOnly(
  rawAcc: StoredAccount,
  cfg: PlatformAdminConfig,
  options?: { skipPodiumCleanse?: boolean; skipMedalPrune?: boolean },
): StoredAccount {
  if (!rawAcc || !rawAcc.profile) return rawAcc;
  const { preSig } = computePreAlignmentSignature(rawAcc, cfg, options);
  const cached = alignedReadOnlyAccountCache.get(rawAcc);
  if (cached && cached.preSig === preSig) {
    return cached.aligned;
  }
  const aligned = ensurePlayerSeasonAligned(cloneAccountForRead(rawAcc), cfg, options);
  alignedReadOnlyAccountCache.set(rawAcc, { preSig, aligned });
  return aligned;
}

export function ensurePlayerSeasonAligned(
  acc: StoredAccount,
  cfg: PlatformAdminConfig,
  options?: { skipPodiumCleanse?: boolean; skipMedalPrune?: boolean },
): StoredAccount {
  if (!acc || !acc.profile) return acc;
  const pKey = (acc.profile.nickNormalized || acc.profile.id || "").toLowerCase().trim();
  if (pKey && aligningPlayerKeys.has(pKey)) {
    return acc;
  }
  if (pKey) aligningPlayerKeys.add(pKey);
  try {
  const {
    isCurrentActivePlayer,
    authoritativeNow,
    todayKey,
    currentWeekKey,
    currentRankedSeason,
    playerRankedSeason,
    tourRec,
    tourPoints,
    preSig,
  } = computePreAlignmentSignature(acc, cfg, options);

  if (pKey && acc.passwordHash) {
    if (alignedAccountSignatures.get(pKey) === preSig) {
      return acc;
    }
  }

  // Se o aluno está comprovadamente em uma Temporada de Atividades anterior (seasonId < cfg.seasonId),
  // aplica o reset anual ANTES de avaliar medalhas, preservando estatísticas por jogo e contadores gerais,
  // zerando XP/Nível/pointsBalance e criando seasonMedalBaseline.
  // Se seasonId estiver ausente/indefinido (perfil legado), apenas sincroniza sem resetar.
  if (typeof acc.profile.seasonId === "number" && acc.profile.seasonId < cfg.seasonId) {
    applyActivitySeasonResetToAccount(
      acc,
      cfg.seasonId,
      cfg.customMedals,
      cfg.enabledGames,
      authoritativeNow.toISOString(),
      todayKey,
    );
  } else if (acc.profile.seasonId === undefined || acc.profile.seasonId === null) {
    acc.profile.seasonId = cfg.seasonId;
  }

  // Captura as medalhas que o aluno já possuía antes de qualquer filtragem/alinhamento
  // para impedir concessão duplicada de XP ou Pontos de Carreira na mesma função
  const preExistingMedalIds = new Set<string>(
    (acc.profile.unlockedMedals ?? [])
      .map((m: any) => (typeof m === "string" ? m : (m?.medalId ?? m?.id ?? "")))
      .filter(Boolean),
  );

  // Sincroniza a senha estritamente com a data de nascimento atual do aluno
  if (acc.profile.birthdate && !acc.profile.isAdmin && !isSpecialAdminAccount(acc.profile)) {
    acc.passwordHash = simpleHash(passwordFromBirthdate(acc.profile.birthdate));
  }

  // Concede login diário automático legado APENAS se a Central Diária NÃO estiver ativa para este perfil
  if (
    isCurrentActivePlayer &&
    !acc.profile.isAdmin &&
    !isSpecialAdminAccount(acc.profile) &&
    !canAccessDailyRoutine(acc.profile, false, cfg)
  ) {
    checkAndApplyDailyLoginPoints(acc.profile, getAuthoritativeNow());
  }

  if (acc.profile.dailyXpDate !== todayKey) {
    acc.profile.dailyXp = 0;
    acc.profile.dailyX1Xp = 0;
    acc.profile.dailyTournamentXp = 0;
    acc.profile.dailyTournamentEntries = 0;
    acc.profile.dailyXpDate = todayKey;
  }
  if (acc.profile.dailyPostCapDate !== todayKey) {
    acc.profile.dailyPostCapMatches = 0;
    acc.profile.dailyPostCapDate = todayKey;
  }
  if (acc.profile.weeklyX1WeekKey && acc.profile.weeklyX1WeekKey !== currentWeekKey) {
    acc.profile.weeklyX1Wins = 0;
    acc.profile.weeklyX1WeekKey = currentWeekKey;
  }

  const currentSeasonId = cfg.rankedSeasonId ?? 1;
  const currentSeasonKey = `Season_${currentSeasonId}`;
  const isAdminAcc = isSpecialAdminAccount(acc.profile);

  const isCorruptedNovice =
    !isAdminAcc &&
    acc.profile.matchesPlayed !== undefined &&
    acc.profile.matchesPlayed <= 6 &&
    (acc.profile.xp ?? 0) <= 300 &&
    (acc.profile.level ?? 1) <= 2;

  // Se a temporada de ranqueada avançou no ADM, zera os pontos do jogador para a nova temporada
  if (playerRankedSeason < currentRankedSeason) {
    const prevSeasonPts = Math.max(0, Math.floor(acc.profile.tournamentPoints ?? 0));
    acc.profile.tournamentPoints = 0;
    acc.profile.bestTournamentPoints = 0;
    acc.profile.tournamentPointsSpentSeason = 0;
    acc.profile.tournamentRankId = "bronze_1";
    acc.profile.rankedSeasonId = currentRankedSeason;
    if (prevSeasonPts > 0) {
      try {
        const entry = recordScoreLedgerEntry({
          playerId: acc.profile.id || acc.profile.nickNormalized || acc.profile.nick,
          playerNick: acc.profile.nick,
          type: "tournament_pts",
          source: "sanitizacao",
          amount: -prevSeasonPts,
          balanceAfter: 0,
          reason: `Virada de Temporada Ranqueada (#${playerRankedSeason} -> #${currentRankedSeason})`,
        });
        acc.profile.scoreLedger = mergePlayerScoreLedgerEntries(
          [acc.profile.scoreLedger, [entry]],
          80,
        );
      } catch {
        /* ignore */
      }
    }
  } else {
    acc.profile.rankedSeasonId = currentRankedSeason;

    // Desacoplamento estrito: usa apenas tournamentPoints legítimos (nunca bestScore de jogo)
    const profPoints =
      typeof acc.profile.tournamentPoints === "number" ? Math.max(0, acc.profile.tournamentPoints) : 0;
    const paidSpentInSeason =
      (acc.profile.dailyTournamentEntries ?? 0) > TOURNAMENT_DAILY_FREE_ENTRIES ||
      (acc.profile.tournamentPointsSpentSeason ?? 0) > 0;
    const shouldRestoreFromBest =
      !paidSpentInSeason &&
      profPoints === 0 &&
      tourPoints === 0 &&
      (acc.profile.bestTournamentPoints ?? 0) > 0;
    const maxTournamentPts = shouldRestoreFromBest
      ? (acc.profile.bestTournamentPoints ?? 0)
      : resolveCanonicalTournamentPoints({
          level: acc.profile.level,
          isAdmin: isAdminAcc,
          tournamentPoints: acc.profile.tournamentPoints,
          bestTournamentPoints: acc.profile.bestTournamentPoints,
          record: tourRec,
        });

    if (isCorruptedNovice) {
      // Aluno iniciante corrompido (ex: caso banana123 com <= 3 vitórias e 295 XP): não pode ter patente alta herdada por resíduo de bestScore
      const noviceCap = Math.max(0, (acc.profile.matchesPlayed ?? 0) * 10);
      const clampedNovice = Math.min(maxTournamentPts, noviceCap);
      acc.profile.tournamentPoints = clampedNovice;
      acc.profile.bestTournamentPoints = clampedNovice;
      acc.profile.tournamentRankId = getTournamentRank(clampedNovice).currentRank.id;
    } else if (maxTournamentPts > 0) {
      acc.profile.tournamentPoints = maxTournamentPts;
      acc.profile.bestTournamentPoints = Math.max(acc.profile.bestTournamentPoints ?? 0, maxTournamentPts);
      acc.profile.tournamentRankId = getTournamentRank(maxTournamentPts).currentRank.id;
    } else {
      acc.profile.tournamentPoints = 0;
      acc.profile.tournamentRankId = "bronze_1";
    }
  }
  acc.profile.tournamentWeekKey = currentWeekKey;

  // As medalhas do Torneio Semanal são prêmios exclusivos concedidos no encerramento de ciclo (domingo às 23:59).
  // Remove qualquer medalha indevida emitida antes do término da semana corrente ou temporada ativa não encerrada:
  const totalM = Math.max(
    acc.profile.matchesPlayed ?? 0,
    (acc.profile as any)?.totalMatches ?? 0,
    Array.isArray(acc.stats) ? acc.stats.reduce((s, r) => s + (r.plays ?? 0), 0) : 0,
  );

  if (Array.isArray(acc.profile.tournamentMedals)) {
    if (isCorruptedNovice) {
      acc.profile.tournamentMedals = [];
    } else {
      acc.profile.tournamentMedals = acc.profile.tournamentMedals
        .filter((m): m is any => Boolean(m && typeof m === "object"))
        .map((m) => {
          if (Array.isArray(m.historyWeeks)) {
            m.historyWeeks = m.historyWeeks.filter(
              (w: string) => w !== currentWeekKey && w !== currentSeasonKey,
            );
            m.count = m.historyWeeks.length;
          }
          return m;
        })
        .filter(
          (m) => {
            if (!m) return false;
            const isOngoing =
              m.weekKey === currentWeekKey ||
              m.weekKey === currentSeasonKey ||
              String(m.id || "").startsWith("projected_");
            if (isOngoing) return false;
            if (Array.isArray(m.historyWeeks) && m.historyWeeks.length === 0) return false;
            return (m.count ?? 1) > 0;
          },
        );
    }
  }

  // Remove medalhas de pódio ranqueado emitidas apenas como projeção/ciclo em andamento:
  if (!options?.skipPodiumCleanse && Array.isArray(acc.profile.unlockedMedals)) {
    const medalsToPrune: string[] = [];
    acc.profile.unlockedMedals = acc.profile.unlockedMedals.filter((m: any) => {
      if (!m) return false;
      const rawId = typeof m === "string" ? m : (m?.medalId ?? m?.id ?? "");
      const medalId = typeof rawId === "string" ? rawId : String(rawId || "");
      if (!medalId) return false;
      const isPodiumMedal =
        medalId === "tournament_top_1_gold" ||
        medalId === "tournament_top_2_silver" ||
        medalId === "tournament_top_3_bronze" ||
        medalId.startsWith("secret_top5_weeks_") ||
        medalId.startsWith("secret_top1_consecutive_");
      if (isPodiumMedal && !isAdminAcc) {
        if (isCorruptedNovice) {
          medalsToPrune.push(medalId);
          return false;
        }
        const hasPastSeasonMedal =
          Array.isArray(acc.profile.tournamentMedals) &&
          acc.profile.tournamentMedals.some((tm) => {
            if (!tm || !tm.weekKey) return false;
            if (tm.weekKey === currentSeasonKey || tm.weekKey === currentWeekKey) return false;
            if (String(tm.id || "").startsWith("projected_")) return false;
            return true;
          });
        if (!hasPastSeasonMedal) {
          medalsToPrune.push(medalId);
          return false;
        }
        return true;
      }
      return true;
    });

    for (const pId of medalsToPrune) {
      const def = getAllAvailableMedals(cfg?.customMedals).find((d) => d.id === pId);
      const rarity = def?.rarity ?? (pId.includes("gold") ? "ouro" : pId.includes("silver") ? "prata" : "bronze");
      const pts = MEDAL_POINTS_REWARDS[rarity] ?? 20;
      const xp = MEDAL_XP_REWARDS[rarity] ?? 10;
      revokeCareerPoints(acc.profile, pts, `Sincronização: Estorno de medalha prematura (${def?.title ?? pId})`);
      acc.profile.xp = Math.max(0, (acc.profile.xp ?? 0) - xp);
      acc.profile.seasonXp = Math.max(0, (acc.profile.seasonXp ?? 0) - xp);
    }
  }

  // Zera contadores órfãos de vitórias X1 apenas se nunca houve partida X1 registrada
  if (acc.profile.x1Wins && (acc.profile.x1Matches ?? 0) === 0) {
    acc.profile.x1Wins = 0;
    acc.profile.weeklyX1Wins = 0;
  }

  // Filter out invalid, synthetic tournament, or disabled games from student stats
  if (!isAdminAcc && Array.isArray(acc.stats)) {
    acc.stats = acc.stats
      .filter(
        (s) =>
          s &&
          s.game_id &&
          ALL_GAME_IDS.includes(s.game_id) &&
          cfg.enabledGames[s.game_id] !== false &&
          ((s.plays ?? 0) > 0 || (s.best_score ?? 0) > 0 || (s.best_level ?? 1) > 1 || (s.wins ?? 0) > 0),
      )
      .map((s) => {
        const cleanBestScore = sanitizeGameBestScore(s.game_id, s.best_score);
        const plays = Math.max(1, s.plays ?? 0);
        const hasWinEvidence =
          (s.wins ?? 0) > 0 ||
          (s.flawless_wins ?? 0) >= 1 ||
          cleanBestScore >= 20 ||
          (s.best_level ?? 1) >= 2;
        return {
          ...s,
          best_score: cleanBestScore,
          plays,
          wins: Math.max(0, s.wins ?? 0, hasWinEvidence ? 1 : 0),
        };
      });
    const x1PlaysFromStats = acc.stats
      .filter((s) => s.mode === "x1_online")
      .reduce((sum, s) => sum + Math.max(0, s.plays ?? 0), 0);
    if (x1PlaysFromStats > (acc.profile.x1Matches ?? 0)) {
      acc.profile.x1Matches = x1PlaysFromStats;
    }
  }

  const statsMap = aggregateStatsByGame(acc.stats, cfg.enabledGames);
  const aggregatedRows = Array.from(statsMap.values()).filter((s) => s.plays > 0);

  const effProg = getEffectivePlayerProgression(
    acc.profile,
    acc.stats,
    cfg.enabledGames,
  );
  const distinctGames = effProg.distinctGames;
  const totalMatchesCount = effProg.matchesPlayed;
  const totalWins = effProg.wins;

  acc.profile.xp = effProg.xp;
  acc.profile.distinctGamesPlayed = distinctGames;
  acc.profile.matchesPlayed = totalMatchesCount;
  acc.profile.totalMatches = totalMatchesCount;
  acc.profile.wins = totalWins;
  acc.profile.level = effProg.level;
  acc.profile.levelStageProgress = effProg.stageProgress;

  // Sanitiza inflação indevida de XP em contas de alunos regulares (levando em conta XP legítimo da Rotina Diária/Semanal, Baús, Códigos e Medalhas)
  const routineAndChestXpAllowance =
    Math.max(0, Math.floor(acc.profile.dailyCheckInCount ?? 0)) * 120 +
    Math.max(
      Math.floor(acc.profile.dailyMissionsCompleted ?? 0),
      Array.isArray(acc.profile.dailyMissionProgress?.claimedIds)
        ? acc.profile.dailyMissionProgress!.claimedIds.length
        : 0,
    ) *
      45 +
    Math.max(
      Math.floor(acc.profile.weeklyMissionsCompleted ?? 0),
      Array.isArray(acc.profile.weeklyMissionProgress?.claimedIds)
        ? acc.profile.weeklyMissionProgress!.claimedIds.length
        : 0,
    ) *
      150 +
    Math.max(0, Math.floor(acc.profile.chestsOpenedTotal ?? 0)) * 300 +
    (Array.isArray(acc.profile.claimedPromoCodeIds) ? acc.profile.claimedPromoCodeIds.length : 0) *
      300 +
    (Array.isArray(acc.profile.claimedInboxRewardIds) ? acc.profile.claimedInboxRewardIds.length : 0) *
      200 +
    (Array.isArray(acc.profile.unlockedMedals) ? acc.profile.unlockedMedals.length : 0) * 60;

  const legitimateXpCeiling = Math.max(500, totalMatchesCount * 50) + routineAndChestXpAllowance;
  const isCorruptedStudentXp =
    !isAdminAcc &&
    (((acc.profile.xp ?? 0) > 8000 + routineAndChestXpAllowance && totalMatchesCount < 30) ||
      (acc.profile.xp ?? 0) > legitimateXpCeiling);

  if (isCorruptedStudentXp) {
    const legitimateXp = aggregatedRows.reduce((sum, r) => sum + Math.min(r.plays * 25, 1000), 0) + (totalWins * 15);
    acc.profile.xp = legitimateXp;
    acc.profile.seasonXp = legitimateXp;
    const stageRes = syncLevelStageProgress({
      xp: legitimateXp,
      lifetimeMatches: totalMatchesCount,
      lifetimeWins: totalWins,
      lifetimeDistinctGames: distinctGames,
      playedGameIds: aggregatedRows.map((r) => r.game_id),
      currentLevel: effProg.level > 4 ? (totalMatchesCount >= 20 ? 3 : 2) : effProg.level,
      existingStage: acc.profile.levelStageProgress ?? null,
      maxAvailableGames: ALL_GAME_IDS.length,
    });
    acc.profile.level = stageRes.level;
    acc.profile.levelStageProgress = stageRes.stageProgress;

    // Remove badges de XP e nível infladas
    if (Array.isArray(acc.profile.badges)) {
      acc.profile.badges = acc.profile.badges.filter(
        (b) => b && b.id !== "xp_1000" && b.id !== "xp_5000" && b.id !== "nivel_5" && b.id !== "nivel_10"
      );
    }
    // Remove medalhas de nível 5+
    if (Array.isArray(acc.profile.unlockedMedals)) {
      acc.profile.unlockedMedals = acc.profile.unlockedMedals.filter((m: any) => {
        if (!m) return false;
        const rawId = typeof m === "string" ? m : (m?.medalId ?? m?.id ?? "");
        const mId = typeof rawId === "string" ? rawId : String(rawId || "");
        if (!mId) return false;
        return !(
          mId.startsWith("lvl_5") ||
          mId.startsWith("lvl_6") ||
          mId.startsWith("lvl_7") ||
          mId.startsWith("lvl_8") ||
          mId.startsWith("lvl_9") ||
          mId.startsWith("lvl_10") ||
          mId === "xp_1000" ||
          mId === "xp_5000"
        );
      });
    }
  }

  acc.profile.badges = computeBadges({
    existing: acc.profile.badges ?? [],
    xp: acc.profile.xp,
    wins: totalWins,
    matchesPlayed: totalMatchesCount,
    distinctGamesPlayed: distinctGames,
    lastMatchScore: aggregatedRows.reduce((m, r) => Math.max(m, r.best_score ?? 0), 0),
  });
  acc.profile.stats = acc.stats;

  const allAvailable = getAllAvailableMedals(cfg.customMedals);
  const medalDefMap = new Map<string, MedalDefinition>(allAvailable.map((m) => [m.id, m]));
  const trueFlawlessSet = getDistinctFlawlessGames(
    acc.profile,
    acc.stats,
    undefined,
    cfg.enabledGames,
  );
  const trueFlawlessCount = trueFlawlessSet.size;
  // Contagem estrita de jogos com 2+ partidas concluídas (sem heurística)
  const gamesWith2Plays = aggregatedRows.filter((s) => s.plays >= 2).length;
  const gamesWith10Plays = aggregatedRows.filter((s) => s.plays >= 10).length;

  // Always verify and clamp streakDays to legitimate verified daily activity
  acc.profile.streakDays = getPlayerStreakDays(acc.profile);

  // Reconcile all unlocked medals so any improperly awarded medal returns to its proper progress
  if (
    !options?.skipPodiumCleanse &&
    !options?.skipMedalPrune &&
    acc.profile.unlockedMedals &&
    acc.profile.unlockedMedals.length > 0 &&
    !isAdminAcc
  ) {
    let filtered = acc.profile.unlockedMedals.filter((m: any) => {
      if (!m) return false;
      const rawId = typeof m === "string" ? m : (m?.medalId ?? m?.id ?? "");
      const mId = typeof rawId === "string" ? rawId : String(rawId || "");
      if (!mId) return false;
      // Legacy X1 IDs
      if (mId.startsWith("m_x1_win_") && (acc.profile.x1Wins ?? 0) === 0) {
        return false;
      }
      // Permanent immunity for Beta Tester and Special Robot boss medals
      if (
        mId === "m_rpg_ametista" ||
        mId === "m_rpg_carmesim" ||
        mId.startsWith("beta_tester_")
      ) {
        return true;
      }
      const def = medalDefMap.get(mId);
      if (!def) return true;
      const cond = def.condition;

      switch (cond.type) {
        case "player_level":
          return acc.profile.level >= (cond.threshold ?? 2);

        case "all_level_medals":
          return acc.profile.level >= 10;

        case "streak_days":
          return (
            Math.max(getPlayerStreakDays(acc.profile), acc.profile.dailyCheckInCount ?? 0) >=
            (cond.threshold ?? 3)
          );

        case "max_daily_xp":
          return acc.profile.xp >= (cond.threshold ?? 1000);

        case "daily_missions_completed":
          return (acc.profile.dailyMissionsCompleted ?? 0) >= (cond.threshold ?? 3);

        case "weekly_missions_completed":
          return (acc.profile.weeklyMissionsCompleted ?? 0) >= (cond.threshold ?? 2);

        case "total_matches_played":
          return totalMatchesCount >= (cond.threshold ?? 50);

        case "top5_weeks_count":
          return getTop5TotalWeeks(acc.profile) >= (cond.threshold ?? 2);

        case "top1_consecutive_weeks":
          return getTop1ConsecutiveWeeks(acc.profile) >= (cond.threshold ?? 2);

        case "tournament_rank":
          return Boolean(
            Array.isArray(acc.profile.tournamentMedals) &&
              acc.profile.tournamentMedals.some((tm) => tm.rank === cond.targetRank),
          );

        case "tournament_rank_mastery": {
          const pts = Math.max(
            acc.profile.tournamentPoints ?? 0,
            acc.profile.bestTournamentPoints ?? 0,
          );
          return pts >= (cond.threshold ?? 61);
        }

        case "game_best_level": {
          if (!cond.gameId || cfg.enabledGames[cond.gameId] === false) return false;
          const row = statsMap.get(cond.gameId);
          return Boolean(row && row.plays > 0 && row.best_level >= (cond.threshold ?? 3));
        }

        case "game_flawless": {
          if (!cond.gameId || cfg.enabledGames[cond.gameId] === false) return false;
          const row = statsMap.get(cond.gameId);
          const minScore = cond.threshold ?? 30;
          return Boolean(
            row &&
              row.flawless_wins >= 1 &&
              row.best_score >= minScore &&
              !(row.plays === 1 && (row.last_wrong ?? 0) > 0),
          );
        }

        case "game_match_count": {
          if (!cond.gameId || cfg.enabledGames[cond.gameId] === false) return false;
          const row = statsMap.get(cond.gameId);
          return Boolean(row && row.plays >= (cond.threshold ?? 10));
        }

        case "distinct_games":
          return distinctGames >= (cond.threshold ?? 3);

        case "distinct_flawless_games":
          return trueFlawlessCount >= (cond.threshold ?? 3);

        case "x1_wins_total":
          return (acc.profile.x1Wins ?? 0) >= (cond.threshold ?? 1);

        case "x1_wins_weekly":
          return (acc.profile.x1Wins ?? 0) >= (cond.threshold ?? 5);

        case "beta_tester_prata":
          return gamesWith2Plays >= 4;

        case "beta_tester_ouro":
          return gamesWith2Plays >= 6;

        case "beta_tester_platina":
          return gamesWith2Plays >= (def?.condition.threshold ?? 10);

        case "beta_tester_heroi":
          return gamesWith10Plays >= (def?.condition.threshold ?? 10) && acc.profile.level >= 5;

        case "all_game_medals":
          return ALL_GAME_IDS.filter((gId) => cfg.enabledGames[gId] !== false).every((gId) => {
            const r = statsMap.get(gId);
            return Boolean(r && r.plays > 0 && r.best_level >= 3);
          });

        default:
          return true;
      }
    });

    // Check total_medals_count (meta_collector_50 / meta_collector_80) after filtering
    filtered = filtered.filter((m: any) => {
      if (!m) return false;
      const rawId = typeof m === "string" ? m : (m?.medalId ?? m?.id ?? "");
      const mId = typeof rawId === "string" ? rawId : String(rawId || "");
      if (!mId) return false;
      // Permanent immunity for Beta Tester and Special Robot boss medals
      if (
        mId === "m_rpg_ametista" ||
        mId === "m_rpg_carmesim" ||
        mId.startsWith("beta_tester_")
      ) {
        return true;
      }
      const def = medalDefMap.get(mId);
      if (def?.condition.type === "total_medals_count") {
        return filtered.length >= (def.condition.threshold ?? 50);
      }
      if (mId.endsWith("_lvl_master") && !isAdminAcc) {
        const gId = mId.replace("game_", "").replace("_lvl_master", "") as GameId;
        const row = statsMap.get(gId);
        if (!row || (row.best_level ?? 1) < 3) return false;
      }
      if (mId.endsWith("_flawless") && !isAdminAcc) {
        const gId = mId.replace("game_", "").replace("_flawless", "") as GameId;
        const row = statsMap.get(gId);
        if (!row || (row.flawless_wins ?? 0) <= 0) return false;
      }
      return true;
    });

    acc.profile.unlockedMedals = filtered;
  }

  // Avalia e concede automaticamente medalhas legítimas que o aluno tem direito (ex: nível atualizado ou exploração)
  let medalsChangedInFirstPass = false;
  if (!isAdminAcc) {
    const legitimatelyAwarded = evaluatePlayerMedals(
      {
        profile: acc.profile,
        stats: acc.stats,
        enabledGames: cfg.enabledGames,
        todayXpEarned: acc.profile.dailyXp,
        streakDays: acc.profile.streakDays,
        weeklyX1Wins: acc.profile.weeklyX1Wins,
      },
      allAvailable,
    );
    if (legitimatelyAwarded.length > 0) {
      const unlocked = acc.profile.unlockedMedals ?? [];
      const nowIso = new Date().toISOString();
      let bonusXp = 0;
      for (const m of legitimatelyAwarded) {
        if (!unlocked.some((u) => u.medalId === m.id)) {
          unlocked.push({ medalId: m.id, unlockedAt: nowIso });
          medalsChangedInFirstPass = true;
          // Só concede XP, Pontos de Carreira e Moedas se a medalha realmente NÃO existia antes do filtro
          if (!preExistingMedalIds.has(m.id)) {
            const extraXp = MEDAL_XP_REWARDS[m.rarity] ?? 10;
            bonusXp += extraXp;
            const ptsReward = MEDAL_POINTS_REWARDS[m.rarity] ?? 20;
            awardCareerPoints(acc.profile, ptsReward, `Medalha: ${m.title}`);
            const coinsReward =
              cfg.coinRewardsConfig?.medalCoinsByRarity?.[m.rarity] ??
              MEDAL_COINS_REWARDS[m.rarity] ??
              5;
            if (coinsReward > 0) {
              awardCoins(acc.profile, coinsReward, `Medalha: ${m.title}`, "medalha");
            }
            acc.profile.coinRewardedMedalIds = {
              ...(acc.profile.coinRewardedMedalIds ?? {}),
              [m.id]: Math.max(1, (acc.profile.coinRewardedMedalIds?.[m.id] ?? 0) + 1),
            };
          }
        }
      }
      acc.profile.unlockedMedals = unlocked;
      if (bonusXp > 0) {
        acc.profile.xp += bonusXp;
        acc.profile.seasonXp = (acc.profile.seasonXp ?? 0) + bonusXp;
      }
    }
  }

  // Inicializa e sanitiza pontos de carreira após reconciliar stats, nível e medalhas
  const medalsBeforeCareerInit = acc.profile.unlockedMedals?.length ?? 0;
  ensurePlayerCareerPointsInitialized(acc.profile, { skipMedalPrune: options?.skipMedalPrune });
  const medalsAfterCareerInit = acc.profile.unlockedMedals?.length ?? 0;

  // Sanitization: Players in Etapa 3 (Comunidade) cannot belong to elementary SEMED schools or classes.
  // If institution is "Nenhuma" or "Outro", grade and turma are always null.
  const alignedStage = stageForProfile(acc.profile).id;
  if (alignedStage === "etapa_3") {
    if (isOfficialSemedSchool(acc.profile.school)) {
      acc.profile.school = "Outro";
    }
    acc.profile.grade = null;
    acc.profile.turma = null;
  } else if (acc.profile.school === "Nenhuma" || acc.profile.school === "Outro") {
    acc.profile.grade = null;
    acc.profile.turma = null;
  }

  // Ensure passive/cumulative medals (level, distinct games, total count, etc.) are awarded when criteria met
  if (isAdminAcc || medalsChangedInFirstPass || medalsBeforeCareerInit !== medalsAfterCareerInit) {
    const earnedPassively = evaluatePlayerMedals(
      {
        profile: acc.profile,
        stats: acc.stats,
        todayXpEarned: acc.profile.dailyXp,
        streakDays: acc.profile.streakDays,
        weeklyX1Wins: acc.profile.weeklyX1Wins,
        enabledGames: cfg.enabledGames,
      },
      allAvailable,
    );
    if (earnedPassively.length > 0) {
      const currentUnlocked = [...(acc.profile.unlockedMedals ?? [])];
      const nowIso = new Date().toISOString();
      let updated = false;
      for (const m of earnedPassively) {
        if (!currentUnlocked.some((u) => u.medalId === m.id)) {
          currentUnlocked.push({ medalId: m.id, unlockedAt: nowIso });
          // Evita pagamento duplicado caso a medalha já existisse antes do filtro ou já tenha recebido moedas
          if (!preExistingMedalIds.has(m.id) && !(acc.profile.coinRewardedMedalIds?.[m.id] ?? 0)) {
            const coinsReward =
              cfg.coinRewardsConfig?.medalCoinsByRarity?.[m.rarity] ??
              MEDAL_COINS_REWARDS[m.rarity] ??
              5;
            if (coinsReward > 0) {
              awardCoins(acc.profile, coinsReward, `Medalha: ${m.title}`, "medalha");
            }
            acc.profile.coinRewardedMedalIds = {
              ...(acc.profile.coinRewardedMedalIds ?? {}),
              [m.id]: Math.max(1, (acc.profile.coinRewardedMedalIds?.[m.id] ?? 0) + 1),
            };
          }
          updated = true;
        }
      }
      if (updated) {
        acc.profile.unlockedMedals = currentUnlocked;
      }
    }
  }

  acc.profile.totalMatches = acc.profile.matchesPlayed;
  acc.profile.stats = acc.stats;
  if (pKey) {
    alignedAccountSignatures.set(
      pKey,
      computeAccountAlignmentSignature(
        acc,
        cfg,
        todayKey,
        currentWeekKey,
        tourPoints,
        isCurrentActivePlayer,
        options,
      ),
    );
  }
  return acc;
  } finally {
    if (pKey) aligningPlayerKeys.delete(pKey);
  }
}

function findAccountByFullNameAndPassword(
  reg: Record<string, StoredAccount>,
  fullName: string,
  normalizedPass: string,
  birthdateIso?: string,
  rawPass?: string,
): StoredAccount | null {
  const targetName = fullNameSlug(fullName);
  if (!targetName) return null;
  const passHash = simpleHash(normalizedPass);
  const rawHash = rawPass ? simpleHash(rawPass) : null;

  for (const acc of Object.values(reg)) {
    const accName = fullNameSlug(acc.profile.full_name);
    if (accName !== targetName) continue;
    const accPassFromBirth = passwordFromBirthdate(acc.profile.birthdate);
    if (
      acc.passwordHash === passHash ||
      (rawHash !== null && acc.passwordHash === rawHash) ||
      (Boolean(accPassFromBirth) && accPassFromBirth === normalizedPass) ||
      (birthdateIso && acc.profile.birthdate === birthdateIso)
    ) {
      return acc;
    }
  }
  return null;
}

function findAccountByFullNameOnly(
  reg: Record<string, StoredAccount>,
  fullName: string,
): StoredAccount | null {
  const targetName = fullNameSlug(fullName);
  if (!targetName) return null;
  for (const acc of Object.values(reg)) {
    if (fullNameSlug(acc.profile.full_name) === targetName) {
      return acc;
    }
  }
  return null;
}

interface PlayFabLoginPayload {
  PlayFabId: string;
  SessionTicket: string;
  InfoResultPayload?: {
    UserData?: Record<string, { Value: string; LastUpdated?: string }>;
    PlayerStatistics?: { StatisticName: string; Value: number }[];
    AccountInfo?: { Created?: string; TitleInfo?: { DisplayName?: string; Created?: string }; Username?: string };
  };
}

function buildAccountFromPlayFabPayload(
  payload: PlayFabLoginPayload,
  fallbackNick: string,
  normalizedPassword: string,
  cfg: PlatformAdminConfig,
): StoredAccount {
  const playfabId = payload.PlayFabId;
  const userData = payload.InfoResultPayload?.UserData ?? {};
  const pfStats = payload.InfoResultPayload?.PlayerStatistics ?? [];
  const displayName =
    payload.InfoResultPayload?.AccountInfo?.TitleInfo?.DisplayName || fallbackNick.trim();

  let parsedProfile: Partial<PlayerProfile> = {};
  if (userData.PlayerProfile?.Value) {
    try {
      parsedProfile = JSON.parse(userData.PlayerProfile.Value);
    } catch {
      /* ignore */
    }
  }

  let parsedStats: GameStatRow[] = [];
  if (userData.GameStats?.Value) {
    try {
      parsedStats = JSON.parse(userData.GameStats.Value);
    } catch {
      /* ignore */
    }
  }

  let parsedUnlocked: GameId[] = [];
  if (userData.UnlockedGames?.Value) {
    try {
      parsedUnlocked = JSON.parse(userData.UnlockedGames.Value);
    } catch {
      /* ignore */
    }
  }

  const resolvedNick = parsedProfile.nick || displayName || fallbackNick;
  const slug = nickSlug(resolvedNick) || `pf_${playfabId.toLowerCase()}`;
  const statXp = pfStats.find((s) => s.StatisticName === "XP_Total")?.Value ?? 0;
  const xp = Math.max(parsedProfile.xp ?? 0, statXp);
  const distinctGamesPlayed = getDistinctGamesPlayed(parsedProfile, parsedStats);
  const wins = parsedProfile.wins ?? 0;
  const matchesPlayed = Math.max(
    parsedProfile.matchesPlayed ?? 0,
    parsedProfile.totalMatches ?? 0,
    (parsedProfile as any).totalPlays ?? 0,
  );

  const resolvedSchool =
    parsedProfile.school && isValidSchool(parsedProfile.school)
      ? parsedProfile.school
      : SCHOOLS[0].name;
  const resolvedAgeStage =
    parsedProfile.ageStage ??
    stageForProfile({
      school: resolvedSchool,
      birthdate: parsedProfile.birthdate,
      grade: parsedProfile.grade,
    }).id;
  const mergedProfile: PlayerProfile = {
    id: playfabId ?? `pf_${slug}`,
    playfabId,
    nick: resolvedNick,
    nickNormalized: slug,
    full_name: abbreviateStudentName((parsedProfile.full_name || displayName).trim()),
    school: resolvedSchool,
    grade: parsedProfile.grade ?? null,
    turma: parsedProfile.turma ?? null,
    pendingTurmaRequest: parsedProfile.pendingTurmaRequest ?? null,
    birthdate: "",
    ageStage: resolvedAgeStage,
    xp,
    seasonXp: parsedProfile.seasonXp ?? xp,
    level: calculatePlayerLevel({
      xp,
      matchesPlayed,
      wins,
      distinctGames: distinctGamesPlayed,
      currentLevel: parsedProfile.level,
      stageProgress: parsedProfile.levelStageProgress,
    }),
    levelStageProgress: parsedProfile.levelStageProgress,
    wins,
    x1Wins: parsedProfile.x1Wins ?? 0,
    x1Matches: parsedProfile.x1Matches ?? 0,
    x1Losses: parsedProfile.x1Losses ?? 0,
    x1Draws: parsedProfile.x1Draws ?? 0,
    x1WinStreak: parsedProfile.x1WinStreak ?? 0,
    x1BestWinStreak: parsedProfile.x1BestWinStreak ?? 0,
    x1LossStreak: parsedProfile.x1LossStreak ?? 0,
    x1Comeback3Unlocked: parsedProfile.x1Comeback3Unlocked,
    x1Comeback5Unlocked: parsedProfile.x1Comeback5Unlocked,
    x1SameSchoolWins: parsedProfile.x1SameSchoolWins ?? 0,
    x1OtherSchoolWins: parsedProfile.x1OtherSchoolWins ?? 0,
    weeklyX1Wins: parsedProfile.weeklyX1Wins ?? 0,
    weeklyX1WeekKey: parsedProfile.weeklyX1WeekKey,
    matchesPlayed,
    distinctGamesPlayed,
    dailyXp: parsedProfile.dailyXp ?? 0,
    dailyX1Xp: parsedProfile.dailyX1Xp ?? 0,
    dailyXpDate: parsedProfile.dailyXpDate ?? getAuthoritativeDateKey(),
    dailyPostCapMatches: parsedProfile.dailyPostCapMatches ?? 0,
    dailyPostCapDate: parsedProfile.dailyPostCapDate,
    dailyTournamentEntries: parsedProfile.dailyTournamentEntries ?? 0,
    dailyTournamentXp: parsedProfile.dailyTournamentXp ?? 0,
    tournamentPoints: parsedProfile.tournamentPoints ?? 0,
    bestTournamentPoints: Math.max(
      parsedProfile.bestTournamentPoints ?? 0,
      parsedProfile.tournamentPoints ?? 0,
    ),
    tournamentRankId: parsedProfile.tournamentRankId ?? "bronze_1",
    tournamentWeekKey: parsedProfile.tournamentWeekKey ?? getCurrentWeekKey(getAuthoritativeNow()),
    rankedSeasonId: parsedProfile.rankedSeasonId ?? cfg.rankedSeasonId ?? 1,
    streakDays: getPlayerStreakDays(parsedProfile),
    lastActiveDate: parsedProfile.lastActiveDate,
    activeDates: Array.isArray(parsedProfile.activeDates) ? parsedProfile.activeDates : [],
    tournamentMedals: Array.isArray(parsedProfile.tournamentMedals)
      ? parsedProfile.tournamentMedals
      : [],
    unlockedMedals: Array.isArray(parsedProfile.unlockedMedals)
      ? parsedProfile.unlockedMedals
      : [],
    scoreLedger: Array.isArray(parsedProfile.scoreLedger)
      ? parsedProfile.scoreLedger
      : [],
    badges: Array.isArray(parsedProfile.badges) ? parsedProfile.badges : [],
    careerPoints: parsedProfile.careerPoints ?? 0,
    pointsBalance: parsedProfile.pointsBalance ?? 0,
    pointsSpentTotal: parsedProfile.pointsSpentTotal ?? 0,
    coins: parsedProfile.coins ?? 0,
    lifetimeCoins: Math.max(
      parsedProfile.lifetimeCoins ?? 0,
      (parsedProfile.coins ?? 0) + (parsedProfile.coinsSpentTotal ?? 0),
    ),
    peakCoins: Math.max(
      parsedProfile.peakCoins ?? 0,
      parsedProfile.coins ?? 0,
    ),
    coinsSpentTotal: parsedProfile.coinsSpentTotal ?? 0,
    purchasedCosmeticIds: Array.isArray(parsedProfile.purchasedCosmeticIds)
      ? parsedProfile.purchasedCosmeticIds
      : [],
    purchasedPackCounts: mergeMonotonicCountRecords(parsedProfile.purchasedPackCounts),
    storeCoinsSpentByItem: mergeMonotonicCountRecords(parsedProfile.storeCoinsSpentByItem),
    storePurchaseHistory: mergeStorePurchaseHistory(parsedProfile.storePurchaseHistory),
    chestsOpenedTotal: parsedProfile.chestsOpenedTotal ?? 0,
    packsOpenedTotal: parsedProfile.packsOpenedTotal ?? 0,
    unlockedAvatars: Array.isArray(parsedProfile.unlockedAvatars)
      ? parsedProfile.unlockedAvatars
      : undefined,
    equippedAvatar: parsedProfile.equippedAvatar,
    level5InitialAvatarGrantedId: parsedProfile.level5InitialAvatarGrantedId,
    unlockedAuras: Array.isArray(parsedProfile.unlockedAuras)
      ? parsedProfile.unlockedAuras
      : undefined,
    equippedAuraId: parsedProfile.equippedAuraId,
    cards:
      parsedProfile.cards && typeof parsedProfile.cards === "object"
        ? parsedProfile.cards
        : {},
    unopenedPacks:
      parsedProfile.unopenedPacks && typeof parsedProfile.unopenedPacks === "object"
        ? parsedProfile.unopenedPacks
        : {},
    unopenedChests:
      parsedProfile.unopenedChests && typeof parsedProfile.unopenedChests === "object"
        ? parsedProfile.unopenedChests
        : {},
    dungeonState:
      parsedProfile.dungeonState && typeof parsedProfile.dungeonState === "object"
        ? parsedProfile.dungeonState
        : undefined,
    claimedInboxRewardIds: Array.isArray(parsedProfile.claimedInboxRewardIds)
      ? parsedProfile.claimedInboxRewardIds
      : [],
    claimedInboxRewardTimestamps:
      parsedProfile.claimedInboxRewardTimestamps &&
      typeof parsedProfile.claimedInboxRewardTimestamps === "object"
        ? parsedProfile.claimedInboxRewardTimestamps
        : {},
    claimedRankedMilestones: Array.isArray(parsedProfile.claimedRankedMilestones)
      ? parsedProfile.claimedRankedMilestones
      : [],
    claimedPromoCodeIds: Array.isArray(parsedProfile.claimedPromoCodeIds)
      ? parsedProfile.claimedPromoCodeIds
      : [],
    claimedPromoBatchIds: Array.isArray(parsedProfile.claimedPromoBatchIds)
      ? parsedProfile.claimedPromoBatchIds
      : [],
    claimedEventRewardKeys: Array.isArray(parsedProfile.claimedEventRewardKeys)
      ? parsedProfile.claimedEventRewardKeys
      : [],
    lastDailyLoginPointsDate: parsedProfile.lastDailyLoginPointsDate,
    lastDailyFirstGamePointsDate: parsedProfile.lastDailyFirstGamePointsDate,
    dailyCheckInCount: parsedProfile.dailyCheckInCount ?? 0,
    dailyMissionsCompleted: parsedProfile.dailyMissionsCompleted ?? 0,
    weeklyMissionsCompleted: parsedProfile.weeklyMissionsCompleted ?? 0,
    lastDailyRewardClaimDate: parsedProfile.lastDailyRewardClaimDate,
    dailyMissionProgress: parsedProfile.dailyMissionProgress,
    weeklyMissionProgress: parsedProfile.weeklyMissionProgress,
    retroactiveMedalCoinsGrantedAt: parsedProfile.retroactiveMedalCoinsGrantedAt,
    retroactiveDay1GrantedAt: parsedProfile.retroactiveDay1GrantedAt,
    coinRewardedMedalIds:
      parsedProfile.coinRewardedMedalIds && typeof parsedProfile.coinRewardedMedalIds === "object"
        ? parsedProfile.coinRewardedMedalIds
        : undefined,
    seasonMedalBaseline:
      parsedProfile.seasonMedalBaseline && typeof parsedProfile.seasonMedalBaseline === "object"
        ? parsedProfile.seasonMedalBaseline
        : undefined,
    achievedLevelsPoints: Array.isArray(parsedProfile.achievedLevelsPoints)
      ? parsedProfile.achievedLevelsPoints
      : [],
    achievedTournamentTiers: Array.isArray(parsedProfile.achievedTournamentTiers)
      ? parsedProfile.achievedTournamentTiers
      : [],
    eventProgress: parsedProfile.eventProgress,
    // Anti-auto-promoção: nunca aceita isAdmin=true vindo de UserData mutável para contas comuns
    isAdmin: Boolean(parsedProfile.isAdmin) && isSpecialAdminAccount(parsedProfile),
    ...(parsedProfile.lgpdConsent ? { lgpdConsent: parsedProfile.lgpdConsent } : {}),
    seasonId: parsedProfile.seasonId ?? cfg.seasonId,
    activeSessionId: parsedProfile.activeSessionId,
    activeSessionUpdatedAt: parsedProfile.activeSessionUpdatedAt,
    createdAt:
      parsedProfile.createdAt ||
      payload.InfoResultPayload?.AccountInfo?.Created ||
      payload.InfoResultPayload?.AccountInfo?.TitleInfo?.Created ||
      new Date().toISOString(),
  };

  const resolvedUserDataUpdatedAt =
    (parsedProfile as { updatedAt?: string }).updatedAt ||
    userData.PlayerProfile?.LastUpdated ||
    new Date(0).toISOString();

  return ensurePlayerSeasonAligned(
    {
      profile: mergedProfile,
      passwordHash: simpleHash(normalizedPassword),
      unlocked: parsedUnlocked,
      stats: parsedStats,
      updatedAt: resolvedUserDataUpdatedAt,
    },
    cfg,
  );
}

/**
 * Reconcilia alterações administrativas publicadas no ROSTER_SHARED_GROUP_ID
 * (moedas retroativas, retrocoleta do Dia 1, edições de perfil/turma e medalhas)
 * antes de o aluno enviar seu UserData para a nuvem no login ou recuperação.
 */
async function reconcileAccountWithCloudRoster(
  account: StoredAccount,
  sessionTicket: string,
): Promise<void> {
  try {
    const cloudKey = getStudentRosterCloudKey(account.profile);
    const rosterRes = await callPlayFabClient<{
      Data?: Record<string, { Value: string }>;
    }>(
      "GetSharedGroupData",
      { SharedGroupId: ROSTER_SHARED_GROUP_ID, Keys: [cloudKey] },
      sessionTicket,
    );
    const rawRoster = rosterRes.data?.Data?.[cloudKey]?.Value;
    if (!rawRoster) return;

    const rProf = JSON.parse(rawRoster) as Partial<PlayerProfile> & { updatedAt?: string };
    const rosterTs = rProf.updatedAt ? Date.parse(rProf.updatedAt) : 0;
    const udTs = account.updatedAt ? Date.parse(account.updatedAt) : 0;
    const adoptingRetroDay1 = Boolean(
      rProf.retroactiveDay1GrantedAt && !account.profile.retroactiveDay1GrantedAt,
    );

    // Propaga suspensão/lixeira administrativa do roster antes de qualquer push do aluno para a nuvem
    if (
      rProf.deletedAt &&
      !account.profile.isAdmin &&
      !isSpecialAdminAccount(account.profile)
    ) {
      account.profile.deletedAt = rProf.deletedAt;
      if (rProf.deleteScheduledPermanentAt) {
        account.profile.deleteScheduledPermanentAt = rProf.deleteScheduledPermanentAt;
      }
      return;
    }

    if (rosterTs > udTs) {
      if (rProf.full_name) account.profile.full_name = abbreviateStudentName(rProf.full_name);
      if (rProf.school && isValidSchool(rProf.school)) account.profile.school = rProf.school;
      if (rProf.grade !== undefined) account.profile.grade = rProf.grade;
      if (rProf.turma !== undefined) account.profile.turma = rProf.turma;
      if (typeof rProf.pointsBalance === "number") {
        account.profile.pointsBalance = Math.max(account.profile.pointsBalance ?? 0, rProf.pointsBalance);
      }
      if (typeof rProf.careerPoints === "number") {
        account.profile.careerPoints = Math.max(account.profile.careerPoints ?? 0, rProf.careerPoints);
      }
      if (typeof rProf.xp === "number") {
        account.profile.xp = Math.max(account.profile.xp ?? 0, rProf.xp);
      }
      if (typeof rProf.seasonXp === "number") {
        account.profile.seasonXp = Math.max(account.profile.seasonXp ?? 0, rProf.seasonXp);
      }
      if (typeof rProf.level === "number") {
        account.profile.level = Math.max(account.profile.level ?? 1, rProf.level);
      }
      if (Array.isArray(rProf.unlockedMedals)) {
        const mMap = new Map<string, PlayerUnlockedMedal>();
        for (const m of [...(account.profile.unlockedMedals ?? []), ...rProf.unlockedMedals]) {
          if (!m?.medalId) continue;
          const prev = mMap.get(m.medalId);
          if (!prev) mMap.set(m.medalId, { ...m });
          else mMap.set(m.medalId, { ...prev, count: Math.max(prev.count ?? 1, m.count ?? 1) });
        }
        account.profile.unlockedMedals = Array.from(mMap.values());
      }
    } else if (adoptingRetroDay1) {
      // Mesmo com relógio local adiantado, garante pontos/XP da retrocoleta do Dia 1
      if (typeof rProf.pointsBalance === "number") {
        account.profile.pointsBalance = Math.max(account.profile.pointsBalance ?? 0, rProf.pointsBalance);
      }
      if (typeof rProf.careerPoints === "number") {
        account.profile.careerPoints = Math.max(account.profile.careerPoints ?? 0, rProf.careerPoints);
      }
      if (typeof rProf.xp === "number") {
        account.profile.xp = Math.max(account.profile.xp ?? 0, rProf.xp);
      }
      if (typeof rProf.seasonXp === "number") {
        account.profile.seasonXp = Math.max(account.profile.seasonXp ?? 0, rProf.seasonXp);
      }
      if (typeof rProf.level === "number") {
        account.profile.level = Math.max(account.profile.level ?? 1, rProf.level);
      }
    }

    // Reconcilia moedas retroativas, retrocoleta do Dia 1, check-in e missões independente do relógio
    const mergedLifetime = Math.max(
      account.profile.lifetimeCoins ?? 0,
      rProf.lifetimeCoins ?? 0,
      account.profile.coins ?? 0,
      rProf.coins ?? 0,
    );
    const mergedSpent = Math.max(
      account.profile.coinsSpentTotal ?? 0,
      rProf.coinsSpentTotal ?? 0,
    );
    if (
      mergedLifetime > (account.profile.lifetimeCoins ?? 0) ||
      mergedSpent > (account.profile.coinsSpentTotal ?? 0) ||
      (rProf.coins ?? 0) > (account.profile.coins ?? 0)
    ) {
      account.profile.lifetimeCoins = mergedLifetime;
      account.profile.coinsSpentTotal = mergedSpent;
      account.profile.coins = Math.max(0, mergedLifetime - mergedSpent);
      account.profile.peakCoins = Math.max(
        account.profile.peakCoins ?? 0,
        rProf.peakCoins ?? 0,
        account.profile.coins,
      );
    }
    if (rProf.retroactiveMedalCoinsGrantedAt && !account.profile.retroactiveMedalCoinsGrantedAt) {
      account.profile.retroactiveMedalCoinsGrantedAt = rProf.retroactiveMedalCoinsGrantedAt;
    }
    if (rProf.coinRewardedMedalIds && typeof rProf.coinRewardedMedalIds === "object") {
      const mergedRewarded: Record<string, number> = {
        ...(account.profile.coinRewardedMedalIds ?? {}),
      };
      for (const [mId, cnt] of Object.entries(rProf.coinRewardedMedalIds)) {
        mergedRewarded[mId] = Math.max(mergedRewarded[mId] ?? 0, Number(cnt) || 0);
      }
      account.profile.coinRewardedMedalIds = mergedRewarded;
    }
    if ((rProf.dailyCheckInCount ?? 0) > (account.profile.dailyCheckInCount ?? 0)) {
      account.profile.dailyCheckInCount = rProf.dailyCheckInCount;
    }
    if (
      rProf.lastDailyRewardClaimDate &&
      (!account.profile.lastDailyRewardClaimDate ||
        rProf.lastDailyRewardClaimDate > account.profile.lastDailyRewardClaimDate)
    ) {
      account.profile.lastDailyRewardClaimDate = rProf.lastDailyRewardClaimDate;
    }
    if (rProf.retroactiveDay1GrantedAt && !account.profile.retroactiveDay1GrantedAt) {
      account.profile.retroactiveDay1GrantedAt = rProf.retroactiveDay1GrantedAt;
    }
    if (rProf.dailyMissionProgress) {
      account.profile.dailyMissionProgress = mergeDailyMissionProgress(
        account.profile.dailyMissionProgress,
        rProf.dailyMissionProgress,
      );
    }
    if (rProf.weeklyMissionProgress) {
      account.profile.weeklyMissionProgress = mergeWeeklyMissionProgress(
        account.profile.weeklyMissionProgress,
        rProf.weeklyMissionProgress,
      );
    }
    account.profile.dailyMissionsCompleted = Math.max(
      account.profile.dailyMissionsCompleted ?? 0,
      rProf.dailyMissionsCompleted ?? 0,
    );
    account.profile.weeklyMissionsCompleted = Math.max(
      account.profile.weeklyMissionsCompleted ?? 0,
      rProf.weeklyMissionsCompleted ?? 0,
    );
    // Reconcilia cosméticos, colecionáveis, marcadores de resgate e pontos gastos
    if (Array.isArray(rProf.unlockedAvatars)) {
      account.profile.unlockedAvatars = Array.from(
        new Set([...(account.profile.unlockedAvatars ?? []), ...rProf.unlockedAvatars]),
      );
    }
    if (Array.isArray(rProf.unlockedAuras)) {
      account.profile.unlockedAuras = Array.from(
        new Set([...(account.profile.unlockedAuras ?? []), ...rProf.unlockedAuras]),
      );
    }
    if (Array.isArray(rProf.purchasedCosmeticIds)) {
      account.profile.purchasedCosmeticIds = Array.from(
        new Set([...(account.profile.purchasedCosmeticIds ?? []), ...rProf.purchasedCosmeticIds]),
      );
    }
    if (rProf.purchasedPackCounts && typeof rProf.purchasedPackCounts === "object") {
      account.profile.purchasedPackCounts = mergeMonotonicCountRecords(
        account.profile.purchasedPackCounts,
        rProf.purchasedPackCounts,
      );
    }
    if (rProf.storeCoinsSpentByItem && typeof rProf.storeCoinsSpentByItem === "object") {
      account.profile.storeCoinsSpentByItem = mergeMonotonicCountRecords(
        account.profile.storeCoinsSpentByItem,
        rProf.storeCoinsSpentByItem,
      );
    }
    if (Array.isArray(rProf.storePurchaseHistory)) {
      account.profile.storePurchaseHistory = mergeStorePurchaseHistory(
        account.profile.storePurchaseHistory,
        rProf.storePurchaseHistory,
      );
    }
    if (Array.isArray(rProf.claimedInboxRewardIds)) {
      account.profile.claimedInboxRewardIds = Array.from(
        new Set([...(account.profile.claimedInboxRewardIds ?? []), ...rProf.claimedInboxRewardIds]),
      );
    }
    if (rProf.claimedInboxRewardTimestamps && typeof rProf.claimedInboxRewardTimestamps === "object") {
      account.profile.claimedInboxRewardTimestamps = mergeInboxRewardTimestamps(
        account.profile.claimedInboxRewardTimestamps,
        rProf.claimedInboxRewardTimestamps,
      );
    }
    if (Array.isArray(rProf.claimedRankedMilestones)) {
      account.profile.claimedRankedMilestones = Array.from(
        new Set([...(account.profile.claimedRankedMilestones ?? []), ...rProf.claimedRankedMilestones]),
      );
    }
    if (Array.isArray(rProf.claimedPromoCodeIds)) {
      account.profile.claimedPromoCodeIds = Array.from(
        new Set([...(account.profile.claimedPromoCodeIds ?? []), ...rProf.claimedPromoCodeIds]),
      );
    }
    if (Array.isArray(rProf.claimedPromoBatchIds)) {
      account.profile.claimedPromoBatchIds = Array.from(
        new Set([...(account.profile.claimedPromoBatchIds ?? []), ...rProf.claimedPromoBatchIds]),
      );
    }
    if (Array.isArray(rProf.claimedEventRewardKeys)) {
      account.profile.claimedEventRewardKeys = Array.from(
        new Set([...(account.profile.claimedEventRewardKeys ?? []), ...rProf.claimedEventRewardKeys]),
      );
    }
    if (Array.isArray(rProf.achievedLevelsPoints)) {
      account.profile.achievedLevelsPoints = Array.from(
        new Set([...(account.profile.achievedLevelsPoints ?? []), ...rProf.achievedLevelsPoints]),
      );
    }
    if (Array.isArray(rProf.achievedTournamentTiers)) {
      account.profile.achievedTournamentTiers = Array.from(
        new Set([...(account.profile.achievedTournamentTiers ?? []), ...rProf.achievedTournamentTiers]),
      );
    }
    if (Array.isArray(rProf.tournamentMedals) && rProf.tournamentMedals.length > 0) {
      account.profile.tournamentMedals = mergeTournamentMedalsList(
        account.profile.tournamentMedals,
        rProf.tournamentMedals,
      );
    }
    if (Array.isArray(rProf.scoreLedger) && rProf.scoreLedger.length > 0) {
      account.profile.scoreLedger = mergePlayerScoreLedgerEntries(
        [account.profile.scoreLedger, rProf.scoreLedger],
        80,
      );
    }
    // Reconcilia pontuação e temporada da Ranqueada com o Roster na nuvem (evita divergência UserData vs Roster)
    const rosterRankedSeason = rProf.rankedSeasonId ?? 1;
    const localRankedSeason = account.profile.rankedSeasonId ?? 1;
    if (rosterRankedSeason > localRankedSeason) {
      const nextPts = typeof rProf.tournamentPoints === "number" ? Math.max(0, Math.floor(rProf.tournamentPoints)) : 0;
      account.profile.rankedSeasonId = rosterRankedSeason;
      account.profile.tournamentPoints = nextPts;
      account.profile.bestTournamentPoints = Math.max(
        nextPts,
        typeof rProf.bestTournamentPoints === "number" ? Math.max(0, Math.floor(rProf.bestTournamentPoints)) : 0,
      );
      account.profile.tournamentRankId = getTournamentRank(nextPts).currentRank.id;
    } else if (rosterRankedSeason === localRankedSeason) {
      const rTourPts =
        typeof rProf.tournamentPoints === "number" ? Math.max(0, Math.floor(rProf.tournamentPoints)) : null;
      const rBestTourPts =
        typeof rProf.bestTournamentPoints === "number"
          ? Math.max(0, Math.floor(rProf.bestTournamentPoints))
          : 0;
      const curTourPts = Math.max(0, Math.floor(account.profile.tournamentPoints ?? 0));
      if (rTourPts !== null && (rosterTs > udTs || rTourPts > curTourPts)) {
        account.profile.tournamentPoints = rTourPts;
        account.profile.tournamentRankId = getTournamentRank(rTourPts).currentRank.id;
      }
      account.profile.bestTournamentPoints = Math.max(
        account.profile.bestTournamentPoints ?? 0,
        rBestTourPts,
        account.profile.tournamentPoints ?? 0,
      );
    }
    if (Array.isArray(rProf.activeDates)) {
      account.profile.activeDates = Array.from(
        new Set([...(account.profile.activeDates ?? []), ...rProf.activeDates]),
      ).sort();
    }
    if (rProf.cards && typeof rProf.cards === "object") {
      const mergedCards: Record<string, number> = { ...(account.profile.cards ?? {}) };
      for (const [ck, cv] of Object.entries(rProf.cards)) {
        const qty = Math.max(0, Math.floor(Number(cv) || 0));
        if (qty > 0) mergedCards[ck] = Math.max(mergedCards[ck] ?? 0, qty);
      }
      account.profile.cards = mergedCards;
    }
    const localPacksOpened = account.profile.packsOpenedTotal ?? 0;
    const rosterPacksOpened = rProf.packsOpenedTotal ?? 0;
    if (
      rProf.unopenedPacks &&
      typeof rProf.unopenedPacks === "object" &&
      (rosterPacksOpened > localPacksOpened || (rosterPacksOpened === localPacksOpened && rosterTs > udTs))
    ) {
      account.profile.unopenedPacks = { ...rProf.unopenedPacks };
    }
    account.profile.packsOpenedTotal = Math.max(localPacksOpened, rosterPacksOpened);

    const localChestsOpened = account.profile.chestsOpenedTotal ?? 0;
    const rosterChestsOpened = rProf.chestsOpenedTotal ?? 0;
    if (
      rProf.unopenedChests &&
      typeof rProf.unopenedChests === "object" &&
      (rosterChestsOpened > localChestsOpened || (rosterChestsOpened === localChestsOpened && rosterTs > udTs))
    ) {
      account.profile.unopenedChests = { ...rProf.unopenedChests };
    }
    account.profile.chestsOpenedTotal = Math.max(localChestsOpened, rosterChestsOpened);

    const mergedPointsSpent = Math.max(
      account.profile.pointsSpentTotal ?? 0,
      rProf.pointsSpentTotal ?? 0,
    );
    if (mergedPointsSpent > 0) {
      account.profile.pointsSpentTotal = mergedPointsSpent;
      account.profile.pointsBalance = Math.max(
        0,
        Math.min(
          account.profile.pointsBalance ?? 0,
          Math.max(0, (account.profile.careerPoints ?? 0) - mergedPointsSpent),
        ),
      );
    }

    // Reconcilia estatísticas detalhadas (stats) e contadores de partidas/vitórias com o Roster
    // Protege contra perda de progresso quando o UserData individual ficou congelado por expiração de SessionTicket.
    const rStats = (rProf as { stats?: GameStatRow[] }).stats;
    if (Array.isArray(rStats) && rStats.length > 0) {
      const mergedStatsMap = new Map<string, GameStatRow>();
      for (const st of [...(account.stats ?? []), ...rStats]) {
        if (!st || !st.game_id) continue;
        const cleanBest = sanitizeGameBestScore(st.game_id, st.best_score);
        const sKey = `${st.game_id}__${st.mode || "padrao"}`;
        const cur = mergedStatsMap.get(sKey);
        if (!cur) {
          mergedStatsMap.set(sKey, { ...st, best_score: cleanBest });
        } else {
          mergedStatsMap.set(sKey, {
            ...cur,
            plays: Math.max(cur.plays ?? 0, st.plays ?? 0),
            wins: Math.max(cur.wins ?? 0, st.wins ?? 0),
            flawless_wins: Math.max(cur.flawless_wins ?? 0, st.flawless_wins ?? 0),
            best_score: Math.max(sanitizeGameBestScore(st.game_id, cur.best_score), cleanBest),
            best_level: Math.max(cur.best_level ?? 1, st.best_level ?? 1),
            last_played_at:
              (st.last_played_at || "") > (cur.last_played_at || "")
                ? st.last_played_at
                : cur.last_played_at,
          });
        }
      }
      account.stats = Array.from(mergedStatsMap.values());
      account.profile.stats = account.stats;
    }

    const rMatches = Math.max(rProf.matchesPlayed ?? 0, (rProf as any).totalMatches ?? 0);
    const lMatches = Math.max(account.profile.matchesPlayed ?? 0, account.profile.totalMatches ?? 0);
    if (rMatches > lMatches) {
      account.profile.matchesPlayed = rMatches;
      account.profile.totalMatches = rMatches;
    }
    if ((rProf.wins ?? 0) > (account.profile.wins ?? 0)) {
      account.profile.wins = rProf.wins ?? account.profile.wins;
    }
    if ((rProf.distinctGamesPlayed ?? 0) > (account.profile.distinctGamesPlayed ?? 0)) {
      account.profile.distinctGamesPlayed = rProf.distinctGamesPlayed;
    }
    account.profile.x1Matches = Math.max(account.profile.x1Matches ?? 0, rProf.x1Matches ?? 0);
    account.profile.x1Wins = Math.max(account.profile.x1Wins ?? 0, rProf.x1Wins ?? 0);
    account.profile.x1Losses = Math.max(account.profile.x1Losses ?? 0, rProf.x1Losses ?? 0);
    account.profile.x1Draws = Math.max(account.profile.x1Draws ?? 0, rProf.x1Draws ?? 0);
    account.profile.x1BestWinStreak = Math.max(
      account.profile.x1BestWinStreak ?? 0,
      rProf.x1BestWinStreak ?? 0,
    );
    if (rProf.levelStageProgress) {
      const localStg = account.profile.levelStageProgress;
      const rStg = rProf.levelStageProgress;
      if (
        !localStg ||
        (rStg.forLevel ?? 1) > (localStg.forLevel ?? 1) ||
        ((rStg.forLevel ?? 1) === (localStg.forLevel ?? 1) &&
          (rStg.matches ?? 0) > (localStg.matches ?? 0))
      ) {
        account.profile.levelStageProgress = rStg;
      }
    }
  } catch {
    /* ignore optional roster merge on signIn / recovery */
  }
}

export async function playfabSignUp(data: SignUpData): Promise<{
  account: StoredAccount | null;
  error: string | null;
  recoveredNick?: string;
}> {
  const cfg = checkAndApplyScheduledReset();
  const slug = nickSlug(data.nick);
  if (slug.length < 3 || slug.length > 20) {
    return {
      account: null,
      error: "O apelido precisa ter entre 3 e 20 letras ou números (sem espaços).",
    };
  }
  if (isReservedPlayerNick(data.nick)) {
    return {
      account: null,
      error: "Este apelido é reservado pela plataforma. Por favor, escolha outro apelido.",
    };
  }
  const encodedUsernameLength = slug.replace(/_+/g, "0u").replace(/[^a-z0-9]/g, "").length;
  if (encodedUsernameLength > 20) {
    return {
      account: null,
      error: "Apelido muito longo com underlines (_). Encurte um pouco para evitar conflito de cadastro.",
    };
  }
  if (!data.fullName.trim()) {
    return { account: null, error: "Informe seu primeiro nome e inicial do sobrenome." };
  }
  if (!isValidSchool(data.school)) {
    return { account: null, error: "Selecione uma instituição válida." };
  }

  // Aceita senha informada diretamente (6+ caracteres) ou, por compatibilidade, derivada da data caso fornecida
  const rawPassword = data.password?.trim() || (data.birthdate ? passwordFromBirthdate(data.birthdate) : "");
  const derivedPassword = rawPassword;
  if (derivedPassword.length < 6) {
    return { account: null, error: "A senha deve ter pelo menos 6 caracteres (ex: 6 dígitos)." };
  }

  const reg = loadRegistry();

  const nickCleanLower = data.nick.trim().toLowerCase();
  const isNickTaken =
    Boolean(reg[slug]) ||
    isTombstoned(slug) ||
    Object.values(reg).some(
      (a) =>
        a.profile.nickNormalized === slug ||
        a.profile.nick.trim().toLowerCase() === nickCleanLower
    );
  if (isNickTaken) {
    return { account: null, error: "Esse apelido já está em uso por outro jogador. Por favor, escolha outro apelido." };
  }

  let playfabId: string | undefined;
  let sessionTicket: string | undefined;

  if (isPlayFabConfigured()) {
    // Mapeia o Username para formato alfanumérico seguro (PlayFab proíbe '_' no campo Username)
    // O apelido original com underlines é preservado integralmente no DisplayName e no perfil
    const pfUsername = playfabUsernameFromNick(data.nick);
    const res = await callPlayFabClient<{
      PlayFabId: string;
      SessionTicket: string;
    }>("RegisterPlayFabUser", {
      Username: pfUsername,
      Password: derivedPassword,
      DisplayName: data.nick.trim().slice(0, 25),
      RequireBothUsernameAndEmail: false,
    });

    if (res.error) {
      if (
        res.errorCode === "UsernameNotAvailable" ||
        res.errorCode === "NameNotAvailable" ||
        res.error.toLowerCase().includes("available") ||
        res.error.toLowerCase().includes("taken") ||
        res.error.toLowerCase().includes("already in use")
      ) {
        return { account: null, error: "Esse apelido já está em uso por outro jogador. Por favor, escolha outro apelido." };
      }
      const sanitizedError = res.error
        ? String(res.error).replace(/PlayFab:?\s*/gi, "").trim()
        : "Não foi possível concluir o registro na nuvem.";
      return { account: null, error: sanitizedError || "Falha ao registrar ou sincronizar perfil." };
    }

    playfabId = res.data?.PlayFabId;
    sessionTicket = res.data?.SessionTicket;
  }

  const resolvedAgeStage: AgeStageId =
    data.ageStage ??
    stageForProfile({
      school: data.school,
      birthdate: data.birthdate,
      grade: data.grade,
    }).id;
  const isOver15 = resolvedAgeStage === "etapa_3";
  let resolvedSchool = data.school;
  if (isOver15 && isOfficialSemedSchool(data.school)) {
    resolvedSchool = "Nenhuma";
  } else if (resolvedAgeStage === "etapa_2" && is5thGradeSchool(data.school)) {
    resolvedSchool = "Nenhuma";
  }
  const isNoSchool = resolvedSchool === "Nenhuma" || resolvedSchool === "Outro" || isOver15;
  const resolvedGrade = isNoSchool ? null : data.grade;
  const resolvedTurma = isNoSchool ? null : data.turma;

  const newActiveSessionId = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

  const profile: PlayerProfile = {
    id: playfabId ?? `pf_local_${slug}`,
    playfabId,
    nick: data.nick.trim(),
    nickNormalized: slug,
    full_name: abbreviateStudentName(data.fullName),
    school: resolvedSchool,
    grade: resolvedGrade,
    turma: resolvedTurma,
    birthdate: "",
    ageStage: resolvedAgeStage,
    xp: 0,
    seasonXp: 0,
    level: 1,
    wins: 0,
    matchesPlayed: 0,
    distinctGamesPlayed: 0,
    dailyXp: 0,
    dailyXpDate: getAuthoritativeDateKey(),
    streakDays: 0,
    activeDates: [],
    badges: [],
    isAdmin: false,
    seasonId: cfg.seasonId,
    rankedSeasonId: cfg.rankedSeasonId ?? 1,
    activeSessionId: newActiveSessionId,
    activeSessionUpdatedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    ...(data.lgpdConsent ? { lgpdConsent: data.lgpdConsent } : {}),
  };

  const account: StoredAccount = {
    profile,
    passwordHash: simpleHash(derivedPassword),
    unlocked: [],
    stats: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  if (!canAccessDailyRoutine(account.profile, false, loadAdminConfig())) {
    checkAndApplyDailyLoginPoints(account.profile, getAuthoritativeNow());
  }

  reg[slug] = account;
  saveRegistry(reg);
  invalidatePioneersCache();
  saveStoredSession({ playerId: slug, sessionTicket, playfabId, activeSessionId: newActiveSessionId });
  clearLocalStats();
  clearUnlocked();

  if (sessionTicket && isPlayFabConfigured()) {
    await pushProfileToPlayFab(account, sessionTicket);
  }

  return { account, error: null };
}

/**
 * Signs in a student using EITHER their Nickname (Apelido) OR their Full Name (Nome Completo),
 * and their Birthdate password (`DDMMAA`, e.g., `200114` for `20/01/2014`).
 */
export async function playfabSignIn(
  identifier: string,
  rawPassword: string,
): Promise<{
  account: StoredAccount | null;
  error: string | null;
  recoveredNick?: string;
  needsRecovery?: boolean;
}> {
  const cfg = checkAndApplyScheduledReset();
  const cleanId = identifier.trim();
  const normalizedPassword = normalizeBirthdatePasswordInput(rawPassword);

  if (!cleanId || !normalizedPassword) {
    return {
      account: null,
      error: "Informe seu apelido (ou nome completo) e sua data de nascimento (ex: 200114).",
    };
  }

  const reg = loadRegistry();
  // 0. Dedicated Administrators: JOSINEY and QUEMUEL
  // Autentica via PlayFab (Username/Password) OU via hash oficial / PIN ADM (garantindo SessionTicket real via CustomID).
  const ADMIN_PASSWORD_HASHES: Record<"josiney" | "quemuel", string> = {
    josiney: "f72b395f",
    quemuel: "f8429441",
  };
  const rawTrimmed = rawPassword.trim();
  const rawUpper = rawTrimmed.toUpperCase();
  const rawUpperHash = simpleHash(rawUpper);
  const cleanIdLower = cleanId.toLowerCase().trim();

  let matchedAdminKey: "josiney" | "quemuel" | null = null;
  if (cleanIdLower === "josiney" || cleanIdLower === "adminjosiney") {
    matchedAdminKey = "josiney";
  } else if (cleanIdLower === "quemuel" || cleanIdLower === "adminquemuel") {
    matchedAdminKey = "quemuel";
  } else if (cleanIdLower === "admin" || cleanIdLower === "adm") {
    if (rawUpperHash === ADMIN_PASSWORD_HASHES.josiney) {
      matchedAdminKey = "josiney";
    } else if (rawUpperHash === ADMIN_PASSWORD_HASHES.quemuel) {
      matchedAdminKey = "quemuel";
    }
  }

  if (matchedAdminKey) {
    const adminKey = matchedAdminKey;
    const adminNick = adminKey === "josiney" ? "JOSINEY" : "QUEMUEL";
    const adminFullName =
      adminKey === "josiney"
        ? "JOSINEY - ADMINISTRAÇÃO SEMED"
        : "QUEMUEL - ADMINISTRAÇÃO SEMED";

    let adminSessionTicket: string | undefined;
    let adminPlayFabId: string | undefined;
    let adminAuthenticated = false;

    const existingAdmin = reg[adminKey];
    const matchesOfficialAdminCredential =
      rawUpperHash === ADMIN_PASSWORD_HASHES[adminKey] ||
      Boolean(existingAdmin?.passwordHash && existingAdmin.passwordHash === rawUpperHash);

    if (isPlayFabConfigured()) {
      // 1. Tenta autenticação nativa por Username/Password no PlayFab
      const pfAdminUser = adminKey === "josiney" ? "adminjosiney" : "adminquemuel";
      const pfLogin = await callPlayFabClient<PlayFabLoginPayload>("LoginWithPlayFab", {
        Username: pfAdminUser,
        Password: rawTrimmed,
      });
      if (pfLogin.data?.SessionTicket) {
        adminSessionTicket = pfLogin.data.SessionTicket;
        adminPlayFabId = pfLogin.data.PlayFabId;
        adminAuthenticated = true;
        setCachedAdminPlayFabTicket(adminSessionTicket, adminKey);
        await verifyAdminSessionCloud(callPlayFabClient, adminSessionTicket).catch(() => null);
      } else if (matchesOfficialAdminCredential) {
        // Autenticado pela credencial oficial do ADM: sincroniza via SharedGroup (semedvisitante)
        // sem depender da senha cadastrada manualmente no PlayFab Game Manager.
        adminAuthenticated = true;
      }
    } else {
      const expectedPin = getAdminPin().toUpperCase();
      if (matchesOfficialAdminCredential || (expectedPin.length >= 4 && rawUpper === expectedPin)) {
        adminAuthenticated = true;
      }
    }

    if (!adminAuthenticated) {
      return {
        account: null,
        error: "Usuário ou senha de administrador incorretos.",
      };
    }

    let adminAcc = reg[adminKey];
    if (!adminAcc) {
      adminAcc = {
        profile: {
          id: `admin-${adminKey}`,
          playfabId: adminPlayFabId,
          nick: adminNick,
          nickNormalized: adminKey,
          full_name: adminFullName,
          school: "SEMED - Gestão Central",
          grade: "Gestão",
          turma: "ADM",
          birthdate: "1990-01-01",
          xp: 8500,
          seasonXp: 8500,
          level: 10,
          wins: 50,
          matchesPlayed: 60,
          distinctGamesPlayed: 10,
          badges: [],
          isAdmin: true,
          seasonId: cfg.seasonId,
        },
        passwordHash: rawUpperHash,
        unlocked: [...ALL_GAME_IDS],
        stats: [],
        updatedAt: new Date().toISOString(),
      };
      reg[adminKey] = adminAcc;
      saveRegistry(reg);
      invalidatePioneersCache();
    } else {
      adminAcc.profile.isAdmin = true;
      if (adminPlayFabId) adminAcc.profile.playfabId = adminPlayFabId;
      reg[adminKey] = adminAcc;
      saveRegistry(reg);
    }
    setAdminUnlockedSession(true);

    saveStoredSession({
      playerId: adminKey,
      sessionTicket: adminSessionTicket ?? `admin-${adminKey}-session-ticket`,
      playfabId: adminPlayFabId,
    });
    syncLocalBrowserFromAccount(adminAcc);
    return { account: adminAcc, error: null };
  }

  const slugCandidate = nickSlug(cleanId);
  const typedAsFullName = cleanId.includes(" ") || !reg[slugCandidate];

  // Resolve target account in local registry by Nick OR by Full Name
  const localByNick = reg[slugCandidate] ?? null;
  const localByFullName =
    findAccountByFullNameAndPassword(reg, cleanId, normalizedPassword) ??
    findAccountByFullNameOnly(reg, cleanId);
  const matchedLocal = localByNick ?? localByFullName;
  const resolvedSlug = matchedLocal ? matchedLocal.profile.nickNormalized : slugCandidate;

  if (isPlayFabConfigured()) {
    // 1. Monta lista deduplicada de Usernames candidatos (nick digitado primeiro, depois cache local e fallback legado sem '0u')
    const usernameCandidates: string[] = [];
    const addUsername = (u: string) => {
      if (u.length >= 3 && u.length <= 20 && !usernameCandidates.includes(u)) {
        usernameCandidates.push(u);
      }
    };
    addUsername(playfabUsernameFromNick(slugCandidate));
    addUsername(playfabUsernameFromNick(resolvedSlug));
    // Fallback para contas antigas com underline '_' criadas antes da codificação '0u'
    const legacyNoUnderscore = slugCandidate.replace(/[^a-z0-9]/g, "").slice(0, 20);
    addUsername(legacyNoUnderscore);

    // 2. Monta lista deduplicada de Senhas candidatas:
    //    - normalizedPassword: 6 dígitos DDMMAA padrão de todos os alunos antigos e novos (ex: 20/01/2014 -> 200114)
    //    - rawTrimmed: senha exata digitada (essencial para contas criadas com 8 dígitos literais ex: 12345678 ou 20012014)
    const passwordCandidates: string[] = [];
    const addPassword = (p: string) => {
      if (p.length >= 6 && !passwordCandidates.includes(p)) {
        passwordCandidates.push(p);
      }
    };
    addPassword(normalizedPassword);
    addPassword(rawTrimmed);

    let successRes: { data: PlayFabLoginPayload | null; error: string | null; errorCode?: string } | null = null;
    let usedPassword = normalizedPassword;
    let lastErrorCode: string | undefined;
    let lastErrorMessage: string | null = null;

    outerLoginLoop: for (const pfUsername of usernameCandidates) {
      for (const candidatePwd of passwordCandidates) {
        const res = await callPlayFabClient<PlayFabLoginPayload>("LoginWithPlayFab", {
          Username: pfUsername,
          Password: candidatePwd,
          InfoRequestParameters: {
            GetUserData: true,
            GetPlayerStatistics: true,
            GetUserAccountInfo: true,
          },
        });

        if (!res.error && res.data) {
          successRes = res;
          usedPassword = candidatePwd;
          break outerLoginLoop;
        }

        lastErrorCode = res.errorCode;
        lastErrorMessage = res.error;

        // Em rate limit (429) ou queda de rede, interrompe imediatamente para não agravar o throttling
        if (
          res.errorCode === "APIClientRequestRateLimitExceeded" ||
          (res.error && /rate limit|throttl|conexão|failed to fetch|network/i.test(res.error))
        ) {
          break outerLoginLoop;
        }

        // Se o Username não existe no PlayFab, não desperdiça outra tentativa de senha nele — passa para o próximo Username
        if (res.errorCode === "AccountNotFound") {
          break;
        }
      }
    }

    if (successRes && !successRes.error && successRes.data) {
      const res = successRes;
      const account = buildAccountFromPlayFabPayload(
        res.data!,
        matchedLocal?.profile.nick ?? cleanId,
        usedPassword,
        cfg,
      );

      // Reconcilia possíveis alterações feitas pelo ADM no ROSTER_SHARED_GROUP_ID enquanto o aluno estava desconectado
      await reconcileAccountWithCloudRoster(account, res.data!.SessionTicket);
      void syncPlayFabServerClock(false, res.data!.SessionTicket);
      account.updatedAt = new Date().toISOString();
      if (
        account.profile.deletedAt &&
        !account.profile.isAdmin &&
        !isSpecialAdminAccount(account.profile)
      ) {
        return {
          account: null,
          error:
            "Esta conta foi suspensa e movida para a lixeira pelo administrador. Procure a coordenação escolar.",
        };
      }

      // Sessão Única Modelo A: Gera novo activeSessionId e desloga aparelhos anteriores
      const previousSessionId = account.profile.activeSessionId;
      const currentLocalSessionId = loadStoredSession()?.activeSessionId;
      const newActiveSessionId = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

      if (previousSessionId && previousSessionId !== currentLocalSessionId) {
        recordDeviceSecurityAlert({
          studentNick: account.profile.nick,
          studentFullName: account.profile.full_name,
          studentId: account.profile.nickNormalized,
          deviceInfo: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 80) : "Navegador Web",
          timestamp: Date.now(),
        });
      }

      account.profile.activeSessionId = newActiveSessionId;
      account.profile.activeSessionUpdatedAt = new Date().toISOString();
      if (!canAccessDailyRoutine(account.profile, false, cfg)) {
        checkAndApplyDailyLoginPoints(account.profile, getAuthoritativeNow());
      }

      reg[account.profile.nickNormalized] = account;
      saveRegistry(reg);
      invalidatePioneersCache();
      saveStoredSession({
        playerId: account.profile.nickNormalized,
        sessionTicket: res.data!.SessionTicket,
        playfabId: res.data!.PlayFabId,
        activeSessionId: newActiveSessionId,
      });
      syncLocalBrowserFromAccount(account);
      try {
        await pushProfileToPlayFab(account, res.data!.SessionTicket);
      } catch {
        /* ignore network sync errors during login */
      }
      return {
        account,
        error: null,
        recoveredNick: typedAsFullName ? account.profile.nick : undefined,
      };
    }

    if (
      lastErrorCode === "APIClientRequestRateLimitExceeded" ||
      (lastErrorMessage && /rate limit|throttl/i.test(lastErrorMessage))
    ) {
      return {
        account: null,
        error:
          "Muitas tentativas de acesso seguidas nesta rede. Aguarde cerca de 15 segundos e tente entrar novamente.",
      };
    }

    if (
      lastErrorMessage &&
      !lastErrorCode &&
      /conexão|failed to fetch|network|indisponível/i.test(lastErrorMessage)
    ) {
      return {
        account: null,
        error:
          "Não foi possível conectar ao servidor no momento. Verifique sua internet e tente novamente.",
      };
    }

    return {
      account: null,
      error:
        "Apelido ou senha incorretos. Se esqueceu sua senha, procure seu professor ou a coordenação escolar.",
    };
  }

  // Local / Offline mode authentication (matches by Nick OR Full Name + Password/Birthdate)
  const localByFullNameRaw = cleanId
    ? findAccountByFullNameAndPassword(reg, cleanId, normalizedPassword, undefined, rawTrimmed)
    : null;
  const localByNickMatches =
    localByNick &&
    (localByNick.passwordHash === simpleHash(normalizedPassword) ||
      (Boolean(rawTrimmed) && localByNick.passwordHash === simpleHash(rawTrimmed)) ||
      (Boolean(passwordFromBirthdate(localByNick.profile.birthdate)) &&
        passwordFromBirthdate(localByNick.profile.birthdate) === normalizedPassword));
  const targetAcc = localByNickMatches ? localByNick : localByFullNameRaw;

  if (!targetAcc) {
    return {
      account: null,
      error:
        "Apelido ou senha incorretos no modo local. Verifique seus dados ou procure seu professor ou a coordenação/ADM para redefinir o acesso.",
    };
  }

  if (
    targetAcc.profile.deletedAt &&
    !targetAcc.profile.isAdmin &&
    !isSpecialAdminAccount(targetAcc.profile)
  ) {
    return {
      account: null,
      error:
        "Esta conta foi suspensa e movida para a lixeira pelo administrador. Procure a coordenação escolar.",
    };
  }

  const aligned = ensurePlayerSeasonAligned(targetAcc, cfg);
  if (aligned.profile.isAdmin || isSpecialAdminAccount(aligned.profile)) {
    aligned.profile.isAdmin = true;
    setAdminUnlockedSession(true);
  }
  const previousSessionId = aligned.profile.activeSessionId;
  const currentLocalSessionId = loadStoredSession()?.activeSessionId;
  const newActiveSessionId = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

  if (previousSessionId && previousSessionId !== currentLocalSessionId && !aligned.profile.isAdmin) {
    recordDeviceSecurityAlert({
      studentNick: aligned.profile.nick,
      studentFullName: aligned.profile.full_name,
      studentId: aligned.profile.nickNormalized,
      deviceInfo: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 80) : "Navegador Web",
      timestamp: Date.now(),
    });
  }

  aligned.profile.activeSessionId = newActiveSessionId;
  aligned.profile.activeSessionUpdatedAt = new Date().toISOString();
  if (
    !aligned.profile.isAdmin &&
    !isSpecialAdminAccount(aligned.profile) &&
    !canAccessDailyRoutine(aligned.profile, false, cfg)
  ) {
    checkAndApplyDailyLoginPoints(aligned.profile, getAuthoritativeNow());
  }

  reg[aligned.profile.nickNormalized] = aligned;
  saveRegistry(reg);
  invalidatePioneersCache();
  saveStoredSession({ playerId: aligned.profile.nickNormalized, activeSessionId: newActiveSessionId });
  syncLocalBrowserFromAccount(aligned);
  return {
    account: aligned,
    error: null,
    recoveredNick:
      cleanId.toLowerCase() !== aligned.profile.nick.toLowerCase()
        ? aligned.profile.nick
        : undefined,
  };
}

/**
 * Automatic account recovery & login by Full Name + Birthdate (`YYYY-MM-DD`).
 * If a matching student is found, logs them in immediately and returns their saved `nick`.
 */
export async function playfabRecoverByNameAndBirthdate(
  fullName: string,
  birthdate: string,
): Promise<{
  account: StoredAccount | null;
  error: string | null;
  recoveredNick?: string;
  derivedPassword?: string;
}> {
  const cfg = checkAndApplyScheduledReset();
  const cleanName = fullName.trim();
  const cleanDate = birthdate.trim();
  if (!cleanName || !cleanDate) {
    return {
      account: null,
      error: "Informe seu nome completo e selecione sua data de nascimento.",
    };
  }

  const derivedPassword = passwordFromBirthdate(cleanDate);
  const reg = loadRegistry();

  // Check PlayFab via CustomId or matched local username first when configured
  if (isPlayFabConfigured()) {
    const customRes = await callPlayFabClient<PlayFabLoginPayload>("LoginWithCustomID", {
      CustomId: studentCustomId(cleanName, derivedPassword),
      CreateAccount: false,
      InfoRequestParameters: {
        GetUserData: true,
        GetPlayerStatistics: true,
        GetUserAccountInfo: true,
      },
    });

    if (!customRes.error && customRes.data) {
      const account = buildAccountFromPlayFabPayload(
        customRes.data,
        cleanName,
        derivedPassword,
        cfg,
      );
      await reconcileAccountWithCloudRoster(account, customRes.data.SessionTicket);
      if (account.profile.deletedAt || isTombstoned(account.profile.nickNormalized)) {
        return {
          account: null,
          error: "Esta conta foi suspensa ou removida pela administração.",
        };
      }
      await syncPlayFabServerClock(false, customRes.data.SessionTicket);
      const previousSessionId = account.profile.activeSessionId;
      const currentLocalSessionId = loadStoredSession()?.activeSessionId;
      account.updatedAt = new Date().toISOString();
      const newActiveSessionId = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      if (previousSessionId && previousSessionId !== currentLocalSessionId && !account.profile.isAdmin) {
        recordDeviceSecurityAlert({
          studentNick: account.profile.nick,
          studentFullName: account.profile.full_name,
          studentId: account.profile.nickNormalized,
          deviceInfo: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 80) : "Navegador Web",
          timestamp: Date.now(),
        });
      }
      account.profile.activeSessionId = newActiveSessionId;
      account.profile.activeSessionUpdatedAt = new Date().toISOString();
      if (!canAccessDailyRoutine(account.profile, false, loadAdminConfig())) {
        checkAndApplyDailyLoginPoints(account.profile, getAuthoritativeNow());
      }
      reg[account.profile.nickNormalized] = account;
      saveRegistry(reg);
  invalidatePioneersCache();
      saveStoredSession({
        playerId: account.profile.nickNormalized,
        sessionTicket: customRes.data.SessionTicket,
        playfabId: customRes.data.PlayFabId,
        activeSessionId: newActiveSessionId,
      });
      syncLocalBrowserFromAccount(account);
      try {
        await pushProfileToPlayFab(account, customRes.data.SessionTicket);
      } catch {
        /* ignore network sync errors during recovery */
      }
      return {
        account,
        error: null,
        recoveredNick: account.profile.nick,
        derivedPassword,
      };
    }
  }

  // Check local registry by Full Name + Birthdate
  const found = findAccountByFullNameAndPassword(reg, cleanName, derivedPassword, cleanDate);
  if (!found) {
    return {
      account: null,
      error:
        "Nenhuma conta foi encontrada com esse Nome Completo e Data de Nascimento. Verifique se digitou igual ao cadastro ou clique em 'Criar perfil'.",
    };
  }

  if (found.profile.deletedAt || isTombstoned(found.profile.nickNormalized)) {
    return {
      account: null,
      error: "Esta conta foi suspensa ou removida pela administração.",
    };
  }
  const aligned = ensurePlayerSeasonAligned(found, cfg);
  const previousSessionId = aligned.profile.activeSessionId;
  const currentLocalSessionId = loadStoredSession()?.activeSessionId;
  const newActiveSessionId = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

  if (previousSessionId && previousSessionId !== currentLocalSessionId && !aligned.profile.isAdmin) {
    recordDeviceSecurityAlert({
      studentNick: aligned.profile.nick,
      studentFullName: aligned.profile.full_name,
      studentId: aligned.profile.nickNormalized,
      deviceInfo: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 80) : "Navegador Web",
      timestamp: Date.now(),
    });
  }

  aligned.profile.activeSessionId = newActiveSessionId;
  aligned.profile.activeSessionUpdatedAt = new Date().toISOString();
  if (
    !aligned.profile.isAdmin &&
    !isSpecialAdminAccount(aligned.profile) &&
    !canAccessDailyRoutine(aligned.profile, false, cfg)
  ) {
    checkAndApplyDailyLoginPoints(aligned.profile, getAuthoritativeNow());
  }

  reg[aligned.profile.nickNormalized] = aligned;
  saveRegistry(reg);
  invalidatePioneersCache();
  saveStoredSession({ playerId: aligned.profile.nickNormalized, activeSessionId: newActiveSessionId });
  syncLocalBrowserFromAccount(aligned);

  return {
    account: aligned,
    error: null,
    recoveredNick: aligned.profile.nick,
    derivedPassword,
  };
}

function syncLocalBrowserFromAccount(account: StoredAccount) {
  clearLocalStats();
  for (const s of account.stats) {
    updateBest(s.game_id, s.best_score, s.best_level);
  }
  saveUnlocked(account.unlocked);
}

export function playfabSignOut() {
  saveStoredSession(null);
  setAdminUnlockedSession(false);
  clearCachedAdminPlayFabTicket();
  clearServerVerifiedAdminTickets();
  clearLocalStats();
  clearUnlocked();
  if (typeof window !== "undefined") {
    try {
      const storage = window.sessionStorage;
      const appPrefixes = ["desafios-", "desafios_", "playfab-", "semed-"];
      for (let i = storage.length - 1; i >= 0; i--) {
        const k = storage.key(i);
        if (k && appPrefixes.some((prefix) => k.startsWith(prefix))) {
          storage.removeItem(k);
        }
      }
    } catch {
      /* ignore */
    }
  }
}

export function getActiveAccount(): StoredAccount | null {
  const cfg = checkAndApplyScheduledReset();
  const session = loadStoredSession();
  if (!session) return null;
  const reg = loadRegistry();
  const acc = reg[session.playerId];
  if (!acc) return null;
  const aligned = ensurePlayerSeasonAligned(acc, cfg);
  const lvl5 = ensureLevel5InitialLetterUnlock(aligned.profile);
  if (lvl5.profile !== aligned.profile) {
    aligned.profile = lvl5.profile;
    reg[session.playerId] = aligned;
    saveRegistry(reg);
  }
  return aligned;
}

const lastPushRosterReconcileAt = new Map<string, number>();

async function pushProfileToPlayFab(
  account: StoredAccount,
  sessionTicket?: string,
  options?: { requireUserDataSync?: boolean },
) {
  const ticket = sessionTicket ?? loadStoredSession()?.sessionTicket;
  if (!isPlayFabConfigured()) return;

  const p = account.profile;
  const isAdminSessionActive = isSpecialAdminAccount(p) && isAdminUnlockedSession();

  // Proteção anti-Lost Update: reconcilia o Roster periodicamente (15s se houver pendências/temporada nova,
  // ou 60s para contas já alinhadas) garantindo que concessões manuais do ADM (medalhas, moedas, pacotes, baús)
  // feitas enquanto o aluno estava logado nunca sejam sobrescritas pelo cliente.
  const activeRankedSeasonId = loadAdminConfig().rankedSeasonId ?? 1;
  const urgentRosterReconcile =
    !p.retroactiveMedalCoinsGrantedAt ||
    !p.retroactiveDay1GrantedAt ||
    (p.rankedSeasonId ?? 1) < activeRankedSeasonId;
  const reconcileCooldownMs = urgentRosterReconcile ? 15_000 : 60_000;
  if (
    ticket &&
    !ticket.startsWith("admin-") &&
    !isSpecialAdminAccount(p)
  ) {
    const nowMs = Date.now();
    const lastCheck = lastPushRosterReconcileAt.get(p.id) ?? 0;
    if (nowMs - lastCheck >= reconcileCooldownMs) {
      lastPushRosterReconcileAt.set(p.id, nowMs);
      const prevCoins = p.coins ?? 0;
      const prevRetroCoins = p.retroactiveMedalCoinsGrantedAt;
      const prevRetroDay1 = p.retroactiveDay1GrantedAt;
      const prevTrophySig = JSON.stringify(p.tournamentMedals ?? []);
      const prevInventorySig = JSON.stringify([
        p.unopenedPacks ?? {},
        p.unopenedChests ?? {},
        p.unlockedMedals?.length ?? 0,
      ]);
      await reconcileAccountWithCloudRoster(account, ticket);
      if (
        (p.coins ?? 0) !== prevCoins ||
        p.retroactiveMedalCoinsGrantedAt !== prevRetroCoins ||
        p.retroactiveDay1GrantedAt !== prevRetroDay1 ||
        JSON.stringify(p.tournamentMedals ?? []) !== prevTrophySig ||
        JSON.stringify([
          p.unopenedPacks ?? {},
          p.unopenedChests ?? {},
          p.unlockedMedals?.length ?? 0,
        ]) !== prevInventorySig
      ) {
        const reg = loadRegistry();
        const regKey = p.nickNormalized || nickSlug(p.nick) || p.id;
        if (reg[regKey]) {
          reg[regKey] = account;
          saveRegistry(reg);
        } else if (reg[p.id]) {
          reg[p.id] = account;
          saveRegistry(reg);
        }
      }
    }
  }

  const resolvedLastKnownActivityAt = computeAccountLastKnownActivityIso(p, account.stats);
  if (resolvedLastKnownActivityAt) {
    p.lastKnownActivityAt = resolvedLastKnownActivityAt;
  }

  if (options?.requireUserDataSync && (!ticket || (ticket.startsWith("admin-") && !isAdminSessionActive))) {
    throw new Error("Sua sessão expirou. Faça login novamente para salvar suas recompensas com segurança.");
  }

  let userDataSynced = false;
  if (ticket && !ticket.startsWith("admin-")) {
    prunePlayerProfileArrays(p);
    try {
      const udRes = await callPlayFabClient(
        "UpdateUserData",
        {
          Data: {
            PlayerProfile: JSON.stringify({
          nick: p.nick,
          full_name: abbreviateStudentName(p.full_name),
          school: p.school,
          grade: p.grade,
          turma: p.turma ?? null,
          pendingTurmaRequest: p.pendingTurmaRequest ?? null,
          ageStage: p.ageStage ?? stageForProfile(p).id,
          xp: p.xp,
          seasonXp: p.seasonXp,
          level: p.level,
          levelStageProgress: p.levelStageProgress,
          wins: p.wins,
          x1Wins: p.x1Wins ?? 0,
          x1Matches: p.x1Matches ?? 0,
          x1Losses: p.x1Losses ?? 0,
          x1Draws: p.x1Draws ?? 0,
          x1WinStreak: p.x1WinStreak ?? 0,
          x1BestWinStreak: p.x1BestWinStreak ?? 0,
          x1LossStreak: p.x1LossStreak ?? 0,
          x1Comeback3Unlocked: p.x1Comeback3Unlocked,
          x1Comeback5Unlocked: p.x1Comeback5Unlocked,
          x1SameSchoolWins: p.x1SameSchoolWins ?? 0,
          x1OtherSchoolWins: p.x1OtherSchoolWins ?? 0,
          weeklyX1Wins: p.weeklyX1Wins ?? 0,
          weeklyX1WeekKey: p.weeklyX1WeekKey,
          matchesPlayed: p.matchesPlayed,
          distinctGamesPlayed: p.distinctGamesPlayed ?? 0,
          dailyXp: p.dailyXp ?? 0,
          dailyX1Xp: p.dailyX1Xp ?? 0,
          dailyTournamentXp: p.dailyTournamentXp ?? 0,
          dailyTournamentEntries: p.dailyTournamentEntries ?? 0,
          tournamentPoints: p.tournamentPoints ?? 0,
          bestTournamentPoints: p.bestTournamentPoints ?? 0,
          tournamentRankId: p.tournamentRankId ?? "bronze_1",
          rankedSeasonId: p.rankedSeasonId ?? loadAdminConfig().rankedSeasonId ?? 1,
          tournamentWeekKey: p.tournamentWeekKey,
          dailyXpDate: p.dailyXpDate ?? getAuthoritativeDateKey(),
          dailyPostCapMatches: p.dailyPostCapMatches ?? 0,
          dailyPostCapDate: p.dailyPostCapDate ?? getAuthoritativeDateKey(),
          dailyMissionsCompleted: p.dailyMissionsCompleted ?? 0,
          weeklyMissionsCompleted: p.weeklyMissionsCompleted ?? 0,
          streakDays: p.streakDays ?? getPlayerStreakDays(p),
          lastActiveDate: p.lastActiveDate,
          activeDates: p.activeDates ?? [],
          ...(p.totalActiveDaysCount ? { totalActiveDaysCount: p.totalActiveDaysCount } : {}),
          tournamentMedals: p.tournamentMedals ?? [],
          unlockedMedals: p.unlockedMedals ?? [],
          badges: p.badges,
          careerPoints: p.careerPoints ?? 0,
          pointsBalance: p.pointsBalance ?? 0,
          pointsSpentTotal: p.pointsSpentTotal ?? 0,
          coins: p.coins ?? 0,
          lifetimeCoins: Math.max(p.lifetimeCoins ?? 0, (p.coins ?? 0) + (p.coinsSpentTotal ?? 0)),
          peakCoins: Math.max(p.peakCoins ?? 0, p.coins ?? 0),
          coinsSpentTotal: p.coinsSpentTotal ?? 0,
          purchasedCosmeticIds: p.purchasedCosmeticIds ?? [],
          purchasedPackCounts: mergeMonotonicCountRecords(p.purchasedPackCounts),
          storeCoinsSpentByItem: mergeMonotonicCountRecords(p.storeCoinsSpentByItem),
          storePurchaseHistory: mergeStorePurchaseHistory(p.storePurchaseHistory).slice(0, 15),
          chestsOpenedTotal: p.chestsOpenedTotal ?? 0,
          packsOpenedTotal: p.packsOpenedTotal ?? 0,
          unlockedAvatars: p.unlockedAvatars,
          equippedAvatar: p.equippedAvatar,
          ...(p.level5InitialAvatarGrantedId
            ? { level5InitialAvatarGrantedId: p.level5InitialAvatarGrantedId }
            : {}),
          unlockedAuras: p.unlockedAuras,
          equippedAuraId: p.equippedAuraId,
          cards: p.cards ?? {},
          unopenedPacks: p.unopenedPacks ?? {},
          unopenedChests: p.unopenedChests ?? {},
          ...(p.dungeonState ? { dungeonState: p.dungeonState } : {}),
          claimedInboxRewardIds: p.claimedInboxRewardIds ?? [],
          claimedInboxRewardTimestamps: p.claimedInboxRewardTimestamps ?? {},
          claimedRankedMilestones: p.claimedRankedMilestones ?? [],
          claimedPromoCodeIds: p.claimedPromoCodeIds ?? [],
          claimedPromoBatchIds: p.claimedPromoBatchIds ?? [],
          claimedEventRewardKeys: p.claimedEventRewardKeys ?? [],
          lastDailyLoginPointsDate: p.lastDailyLoginPointsDate,
          lastDailyFirstGamePointsDate: p.lastDailyFirstGamePointsDate,
          dailyCheckInCount: p.dailyCheckInCount ?? 0,
          lastDailyRewardClaimDate: p.lastDailyRewardClaimDate,
          ...(p.dailyMissionProgress ? { dailyMissionProgress: p.dailyMissionProgress } : {}),
          ...(p.weeklyMissionProgress ? { weeklyMissionProgress: p.weeklyMissionProgress } : {}),
          ...(p.retroactiveMedalCoinsGrantedAt
            ? { retroactiveMedalCoinsGrantedAt: p.retroactiveMedalCoinsGrantedAt }
            : {}),
          ...(p.retroactiveDay1GrantedAt
            ? { retroactiveDay1GrantedAt: p.retroactiveDay1GrantedAt }
            : {}),
          ...(p.coinRewardedMedalIds ? { coinRewardedMedalIds: p.coinRewardedMedalIds } : {}),
          ...(p.seasonMedalBaseline ? { seasonMedalBaseline: p.seasonMedalBaseline } : {}),
          achievedLevelsPoints: p.achievedLevelsPoints ?? [],
          achievedTournamentTiers: p.achievedTournamentTiers ?? [],
          scoreLedger: mergePlayerScoreLedgerEntries(
            [p.scoreLedger, getPlayerRawLedgerEntries(p.id || p.nickNormalized || p.nick, 80)],
            80,
          ),
          eventProgress: p.eventProgress,
          isAdmin: Boolean(p.isAdmin) && isSpecialAdminAccount(p),
          ...(p.lgpdConsent ? { lgpdConsent: p.lgpdConsent } : {}),
          seasonId: p.seasonId,
          activeSessionId: p.activeSessionId,
          activeSessionUpdatedAt: p.activeSessionUpdatedAt,
          lastKnownActivityAt: resolvedLastKnownActivityAt,
          updatedAt: account.updatedAt,
          createdAt: p.createdAt,
        }),
        GameStats: JSON.stringify(account.stats),
        UnlockedGames: JSON.stringify(account.unlocked),
      },
      Permission: "Public",
    },
    ticket,
  );
      if (!udRes.error) {
        userDataSynced = true;
      } else if (options?.requireUserDataSync && !isAdminSessionActive) {
        throw new Error(udRes.error || "Falha ao sincronizar recompensa com o servidor.");
      }
    } catch (err) {
      if (options?.requireUserDataSync && !isAdminSessionActive) {
        throw err instanceof Error
          ? err
          : new Error("Sua sessão expirou ou está sem conexão. Faça login novamente para resgatar.");
      }
      /* ignore UserData error so roster sync still runs */
    }
  }

  // Sync into shared student roster for ADM, teachers, and leaderboards across all devices
  // Usa a conta compartilhada semedvisitante (membro do ROSTER_SHARED_GROUP_ID) para evitar HTTP 401 NotAuthorized
  try {
    const rosterTicket = (await getViewerPlayFabTicket()) ?? (await getAdminPlayFabTicket()) ?? ticket;
    if (rosterTicket && !rosterTicket.startsWith("admin-")) {
      const rosterPayload = {
        SharedGroupId: ROSTER_SHARED_GROUP_ID,
        Data: {
          [getStudentRosterCloudKey(p)]: buildStudentRosterCloudEntry(
            account,
            loadAdminConfig(),
            resolvedLastKnownActivityAt,
          ),
        },
        Permission: "Public",
      };
      let rosterRes = await callPlayFabClient(
        "UpdateSharedGroupData",
        rosterPayload,
        rosterTicket,
      );
      if (
        rosterRes.errorCode === "SharedGroupNotFound" ||
        (rosterRes.error && /SharedGroupNotFound|not found/i.test(rosterRes.error))
      ) {
        await callPlayFabClient("CreateSharedGroup", { SharedGroupId: ROSTER_SHARED_GROUP_ID }, rosterTicket);
        rosterRes = await callPlayFabClient(
          "UpdateSharedGroupData",
          rosterPayload,
          rosterTicket,
        );
      }
      if (
        options?.requireUserDataSync &&
        isAdminSessionActive &&
        !userDataSynced &&
        rosterRes.error &&
        rosterRes.errorCode !== "NotAuthorized" &&
        !/NotAuthorized/i.test(rosterRes.error)
      ) {
        throw new Error(rosterRes.error || "Falha ao sincronizar com a nuvem.");
      }
    } else if (options?.requireUserDataSync && isAdminSessionActive && !userDataSynced) {
      throw new Error("Sem conexão com a nuvem no momento. Tente novamente em instantes.");
    }
  } catch (err) {
    if (options?.requireUserDataSync && isAdminSessionActive && !userDataSynced) {
      throw err instanceof Error ? err : new Error("Falha ao sincronizar com a nuvem.");
    }
    /* ignore network issues with shared group */
  }
}

let inFlightRosterSyncPromise: Promise<PlayerProfile[]> | null = null;
let lastRosterSyncCompletedAt = 0;
let ensuredRosterGroup = false;
const ROSTER_SYNC_TTL_MS = 60_000;

/**
 * Downloads and merges all registered students across all schools/devices from PlayFab.
 * When `options.lightweight` is true, performs a fast read-only sync from SharedGroupData
 * without bursting per-game GetLeaderboard / per-student GetUserData / UpdateSharedGroupData calls.
 */
export async function syncStudentRosterFromPlayFab(
  sessionTicket?: string,
  force = false,
  options?: { lightweight?: boolean },
): Promise<PlayerProfile[]> {
  const isLightweight = Boolean(options?.lightweight);
  if (!force && inFlightRosterSyncPromise) {
    return inFlightRosterSyncPromise;
  }
  if (!force && Date.now() - lastRosterSyncCompletedAt < ROSTER_SYNC_TTL_MS) {
    return getAllRegisteredPlayers();
  }

  const run = async (): Promise<PlayerProfile[]> => {
  const cfg = checkAndApplyScheduledReset();
  const ticket = (await getViewerPlayFabTicket()) ?? (await getAdminPlayFabTicket()) ?? sessionTicket ?? loadStoredSession()?.sessionTicket;
  if (!ticket || !isPlayFabConfigured()) {
    return getAllRegisteredPlayers();
  }

  try {
    if (!ensuredRosterGroup) {
      await callPlayFabClient("CreateSharedGroup", { SharedGroupId: ROSTER_SHARED_GROUP_ID }, ticket);
      ensuredRosterGroup = true;
    }
    const res = await callPlayFabClient<{ Data?: Record<string, { Value: string }> }>(
      "GetSharedGroupData",
      { SharedGroupId: ROSTER_SHARED_GROUP_ID },
      ticket,
    );

    const data = res.data?.Data;
    const reg = loadRegistry();
    let updated = false;
    const needsCloudSanitize = new Set<string>();
    const keysToRemoveFromCloud: string[] = [];

    // 0. Recover PlayFabIds, XP, and per-game best scores from PlayFab Leaderboards (skipped in lightweight mode)
    const playfabIdBySlug = new Map<string, string>();
    const leaderboardXpBySlug = new Map<string, number>();
    const leaderboardGameScoresBySlug = new Map<string, Map<GameId, number>>();
    const userDataBySlug = new Map<
      string,
      { profile?: Partial<PlayerProfile>; stats?: GameStatRow[]; profileLastUpdated?: string }
    >();

    if (!isLightweight) {
    const enabledGameIds = ALL_GAME_IDS.filter((g) => cfg.enabledGames[g] !== false);
    type LbRow = { PlayFabId: string; DisplayName?: string; StatValue: number };

    try {
      const xpLbPromises = [
        callPlayFabClient<{ Leaderboard?: LbRow[] }>(
          "GetLeaderboard",
          {
            StatisticName: "XP_Total",
            StartPosition: 0,
            MaxResultsCount: 100,
            ProfileConstraints: { ShowDisplayName: true },
          },
          ticket,
        ),
        callPlayFabClient<{ Leaderboard?: LbRow[] }>(
          "GetLeaderboard",
          {
            StatisticName: getSeasonXpStatName(cfg),
            StartPosition: 0,
            MaxResultsCount: 100,
            ProfileConstraints: { ShowDisplayName: true },
          },
          ticket,
        ),
      ];
      const gameLbPromises = enabledGameIds.flatMap((gId) => [
        callPlayFabClient<{ Leaderboard?: LbRow[] }>(
          "GetLeaderboard",
          {
            StatisticName: getGameBestStatName(gId, cfg),
            StartPosition: 0,
            MaxResultsCount: 100,
            ProfileConstraints: { ShowDisplayName: true },
          },
          ticket,
        ).then((r) => ({ gId, rows: r.data?.Leaderboard ?? [] })),
        callPlayFabClient<{ Leaderboard?: LbRow[] }>(
          "GetLeaderboard",
          {
            StatisticName: `Best_${gId}`,
            StartPosition: 0,
            MaxResultsCount: 100,
            ProfileConstraints: { ShowDisplayName: true },
          },
          ticket,
        ).then((r) => ({ gId, rows: r.data?.Leaderboard ?? [] })),
      ]);

      const [xpResults, gameResults] = await Promise.all([
        Promise.allSettled(xpLbPromises),
        Promise.allSettled(gameLbPromises),
      ]);

      // Map PlayFabId -> slug from known local and cloud profiles
      const slugByPlayFabId = new Map<string, string>();
      for (const [s, acc] of Object.entries(reg)) {
        if (acc.profile.playfabId) slugByPlayFabId.set(acc.profile.playfabId, s);
      }
      if (data) {
        for (const item of Object.values(data)) {
          if (!item?.Value) continue;
          try {
            const p = JSON.parse(item.Value) as Partial<PlayerProfile>;
            if (p.nickNormalized && p.playfabId) {
              slugByPlayFabId.set(p.playfabId, p.nickNormalized);
              playfabIdBySlug.set(p.nickNormalized, p.playfabId);
            }
          } catch {
            /* ignore */
          }
        }
      }

      for (const resItem of xpResults) {
        if (resItem.status !== "fulfilled") continue;
        for (const row of resItem.value.data?.Leaderboard ?? []) {
          const slug =
            slugByPlayFabId.get(row.PlayFabId) ||
            (row.DisplayName ? nickSlug(row.DisplayName) : "");
          if (!slug) continue;
          if (row.PlayFabId) {
            playfabIdBySlug.set(slug, row.PlayFabId);
            slugByPlayFabId.set(row.PlayFabId, slug);
          }
          if (row.StatValue > 0) {
            leaderboardXpBySlug.set(slug, Math.max(leaderboardXpBySlug.get(slug) ?? 0, row.StatValue));
          }
        }
      }

      for (const resItem of gameResults) {
        if (resItem.status !== "fulfilled") continue;
        const { gId, rows } = resItem.value;
        for (const row of rows) {
          const slug =
            slugByPlayFabId.get(row.PlayFabId) ||
            (row.DisplayName ? nickSlug(row.DisplayName) : "");
          if (!slug) continue;
          if (row.PlayFabId) {
            playfabIdBySlug.set(slug, row.PlayFabId);
            slugByPlayFabId.set(row.PlayFabId, slug);
          }
          if (row.StatValue > 0) {
            let gameMap = leaderboardGameScoresBySlug.get(slug);
            if (!gameMap) {
              gameMap = new Map<GameId, number>();
              leaderboardGameScoresBySlug.set(slug, gameMap);
            }
            gameMap.set(gId, Math.max(gameMap.get(gId) ?? 0, row.StatValue));
          }
        }
      }
    } catch {
      /* ignore leaderboard recovery network errors */
    }

    // 0b. Fetch individual Public UserData (PlayerProfile & GameStats) in controlled batches (prevents HTTP 429 throttling)
    try {
      const slugsWithPfId = Array.from(playfabIdBySlug.entries());
      const CONCURRENCY_BATCH = 6;
      for (let i = 0; i < slugsWithPfId.length; i += CONCURRENCY_BATCH) {
        const slice = slugsWithPfId.slice(i, i + CONCURRENCY_BATCH);
        const userDataResults = await Promise.allSettled(
          slice.map(async ([slug, pfId]) => {
            const udRes = await callPlayFabClient<{ Data?: Record<string, { Value: string; LastUpdated?: string }> }>(
              "GetUserData",
              { PlayFabId: pfId, Keys: ["PlayerProfile", "GameStats"] },
              ticket,
            );
            const ud = udRes.data?.Data;
            let udProfile: Partial<PlayerProfile> | undefined;
            let udStats: GameStatRow[] | undefined;
            const profileLastUpdated = ud?.PlayerProfile?.LastUpdated;
            if (ud?.PlayerProfile?.Value) {
              try {
                udProfile = JSON.parse(ud.PlayerProfile.Value);
              } catch {
                /* ignore */
              }
            }
            if (ud?.GameStats?.Value) {
              try {
                udStats = JSON.parse(ud.GameStats.Value);
              } catch {
                /* ignore */
              }
            }
            return { slug, udProfile, udStats, profileLastUpdated };
          }),
        );
        for (const r of userDataResults) {
          if (r.status === "fulfilled" && (r.value.udProfile || r.value.udStats)) {
            userDataBySlug.set(r.value.slug, {
              profile: r.value.udProfile,
              stats: r.value.udStats,
              profileLastUpdated: r.value.profileLastUpdated,
            });
          }
        }
        if (i + CONCURRENCY_BATCH < slugsWithPfId.length) {
          await new Promise((resolve) => setTimeout(resolve, 60));
        }
      }
    } catch {
      /* ignore userdata recovery errors */
    }
    } // end if (!isLightweight) for 0 & 0b

    // 0c. Consulta o grupo oficial da temporada de ranqueada (TOURNAMENT_SEASON_X) para paridade imediata entre ranking e perfil
    // Prioriza chaves individuais `rnk_<slug>` sobre a chave monolítica legada `Standings`
    const tourStandingsBySlug = new Map<string, number>();
    const tourAuthoritativeSlugs = new Set<string>();
    try {
      const tourSeasonGroupId = `TOURNAMENT_SEASON_${cfg.rankedSeasonId ?? 1}`;
      const tourRes = await callPlayFabClient<{ Data?: Record<string, { Value: string }> }>(
        "GetSharedGroupData",
        { SharedGroupId: tourSeasonGroupId },
        ticket,
      );
      const groupData = tourRes.data?.Data;
      const standingsVal = groupData?.Standings?.Value;
      if (standingsVal) {
        const parsedStandings = JSON.parse(standingsVal) as Record<
          string,
          { nick?: string; playerId?: string; tournamentPoints?: number }
        >;
        for (const [id, rec] of Object.entries(parsedStandings)) {
          const pts = typeof rec.tournamentPoints === "number" ? Math.max(0, rec.tournamentPoints) : 0;
          if (pts > 0) {
            if (rec.nick) {
              const s = nickSlug(rec.nick);
              tourStandingsBySlug.set(s, Math.max(tourStandingsBySlug.get(s) ?? 0, pts));
            }
            const cleanId = id.toLowerCase().trim();
            tourStandingsBySlug.set(cleanId, Math.max(tourStandingsBySlug.get(cleanId) ?? 0, pts));
            if (rec.playerId) {
              const pId = rec.playerId.toLowerCase().trim();
              tourStandingsBySlug.set(pId, Math.max(tourStandingsBySlug.get(pId) ?? 0, pts));
            }
          }
        }
      }
      if (groupData) {
        for (const [key, item] of Object.entries(groupData)) {
          if (!key.startsWith("rnk_") || !item?.Value) continue;
          try {
            const rec = JSON.parse(item.Value) as {
              nick?: string;
              playerId?: string;
              tournamentPoints?: number;
            };
            const pts = typeof rec.tournamentPoints === "number" ? Math.max(0, rec.tournamentPoints) : 0;
            const slugKey = key.slice(4).toLowerCase().trim();
            if (slugKey) {
              tourStandingsBySlug.set(slugKey, pts);
              tourAuthoritativeSlugs.add(slugKey);
            }
            if (rec.nick) {
              const s = nickSlug(rec.nick);
              tourStandingsBySlug.set(s, pts);
              tourAuthoritativeSlugs.add(s);
            }
            if (rec.playerId) {
              const pId = rec.playerId.toLowerCase().trim();
              tourStandingsBySlug.set(pId, pts);
              tourAuthoritativeSlugs.add(pId);
            }
          } catch {
            /* ignore malformed per-player ranked key */
          }
        }
      }
    } catch {
      /* ignore tournament shared group errors */
    }

    // 1. If we received students from the cloud, deduplicate and merge them into local registry
    if (data && Object.keys(data).length > 0) {
      // Pré-passo de deduplicação e higienização:
      // Agrupa todas as entradas por slug canônico de nick.
      // Se houver mais de uma entrada para o mesmo aluno (ex: chaves legadas com PlayFabId),
      // combina as informações retendo o maior progresso e agenda a exclusão da chave legada na nuvem.
      const cloudItemsBySlug = new Map<string, { primary: Partial<PlayerProfile>; allKeys: string[] }>();

      for (const [key, item] of Object.entries(data)) {
        if (!item?.Value || key.startsWith("_")) continue;
        try {
          const parsedItem = JSON.parse(item.Value) as Partial<PlayerProfile>;
          const rawNick = parsedItem.nickNormalized || parsedItem.nick || parsedItem.id || "";
          if (!rawNick) {
            keysToRemoveFromCloud.push(key);
            continue;
          }
          const itemSlug = nickSlug(rawNick);
          const canonicalKey = getStudentRosterCloudKey(itemSlug);
          if (key !== canonicalKey) {
            keysToRemoveFromCloud.push(key);
          }

          const existingEntry = cloudItemsBySlug.get(itemSlug);
          if (!existingEntry) {
            cloudItemsBySlug.set(itemSlug, { primary: parsedItem, allKeys: [key] });
          } else {
            existingEntry.allKeys.push(key);
            const p = existingEntry.primary;
            const pMatches = Math.max(p.matchesPlayed ?? 0, (p as any)?.totalMatches ?? 0);
            const incMatches = Math.max(parsedItem.matchesPlayed ?? 0, (parsedItem as any)?.totalMatches ?? 0);

            // Combina medalhas
            const combinedMedals = [...(p.unlockedMedals ?? []), ...(parsedItem.unlockedMedals ?? [])];
            const dedupMedals = new Map<string, PlayerUnlockedMedal>();
            for (const m of combinedMedals) {
              if (m?.medalId) {
                const prev = dedupMedals.get(m.medalId);
                if (!prev) dedupMedals.set(m.medalId, { ...m });
                else dedupMedals.set(m.medalId, { ...prev, count: Math.max(prev.count ?? 1, m.count ?? 1) });
              }
            }

            // Combina estatísticas
            const combinedStats = [...((p as any).stats ?? []), ...((parsedItem as any).stats ?? [])];
            const statMap = new Map<string, any>();
            for (const s of combinedStats) {
              if (s?.game_id) {
                const sBest = sanitizeGameBestScore(s.game_id, s.best_score);
                const sKey = `${s.game_id}__${s.mode || "padrao"}`;
                const cur = statMap.get(sKey);
                if (!cur) statMap.set(sKey, { ...s, best_score: sBest });
                else {
                  statMap.set(sKey, {
                    ...cur,
                    plays: Math.max(cur.plays ?? 0, s.plays ?? 0),
                    wins: Math.max(cur.wins ?? 0, s.wins ?? 0),
                    flawless_wins: Math.max(cur.flawless_wins ?? 0, s.flawless_wins ?? 0),
                    best_score: Math.max(
                      sanitizeGameBestScore(s.game_id, cur.best_score),
                      sBest,
                    ),
                    best_level: Math.max(cur.best_level ?? 1, s.best_level ?? 1),
                    last_played_at:
                      (s.last_played_at || "") > (cur.last_played_at || "")
                        ? s.last_played_at
                        : cur.last_played_at,
                  });
                }
              }
            }

            // Escolhe stageProgress com maior forLevel
            const pStage = p.levelStageProgress;
            const incStage = parsedItem.levelStageProgress;
            let chosenStage = pStage;
            if (incStage && (!pStage || (incStage.forLevel ?? 1) > (pStage.forLevel ?? 1))) {
              chosenStage = incStage;
            } else if (incStage && pStage && incStage.forLevel === pStage.forLevel && (incStage.matches ?? 0) > (pStage.matches ?? 0)) {
              chosenStage = incStage;
            }

            existingEntry.primary = {
              ...p,
              id: p.id || parsedItem.id,
              playfabId: p.playfabId || parsedItem.playfabId,
              nick: incMatches > pMatches ? (parsedItem.nick || p.nick) : p.nick,
              full_name: abbreviateStudentName(p.full_name || parsedItem.full_name),
              school: p.school || parsedItem.school,
              grade: p.grade ?? parsedItem.grade,
              turma: p.turma ?? parsedItem.turma,
              birthdate: "",
              ageStage:
                p.ageStage ??
                parsedItem.ageStage ??
                stageForProfile({
                  school: p.school || parsedItem.school,
                  birthdate: p.birthdate || parsedItem.birthdate,
                  grade: p.grade ?? parsedItem.grade,
                }).id,
              xp: Math.max(p.xp ?? 0, parsedItem.xp ?? 0),
              seasonXp: Math.max(p.seasonXp ?? 0, parsedItem.seasonXp ?? 0),
              level: Math.max(p.level ?? 1, parsedItem.level ?? 1),
              levelStageProgress: chosenStage,
              wins: Math.max(p.wins ?? 0, parsedItem.wins ?? 0),
              matchesPlayed: Math.max(pMatches, incMatches),
              distinctGamesPlayed: Math.max(p.distinctGamesPlayed ?? 0, parsedItem.distinctGamesPlayed ?? 0),
              careerPoints: Math.max(p.careerPoints ?? 0, parsedItem.careerPoints ?? 0),
              pointsBalance: Math.max(p.pointsBalance ?? 0, parsedItem.pointsBalance ?? 0),
              tournamentPoints: Math.max(p.tournamentPoints ?? 0, parsedItem.tournamentPoints ?? 0),
              bestTournamentPoints: Math.max(p.bestTournamentPoints ?? 0, parsedItem.bestTournamentPoints ?? 0),
              unlockedMedals: Array.from(dedupMedals.values()),
              stats: Array.from(statMap.values()),
              activeSessionId: parsedItem.activeSessionId || p.activeSessionId,
              activeSessionUpdatedAt: pickLatestIsoTimestamp(
                p.activeSessionUpdatedAt,
                parsedItem.activeSessionUpdatedAt,
              ),
              lastKnownActivityAt: pickLatestIsoTimestamp(
                p.lastKnownActivityAt,
                parsedItem.lastKnownActivityAt,
                p.activeSessionUpdatedAt,
                parsedItem.activeSessionUpdatedAt,
              ),
            };
          }
        } catch {
          keysToRemoveFromCloud.push(key);
        }
      }

      for (const [slug, { primary: parsed, allKeys }] of cloudItemsBySlug.entries()) {
        try {
          if (!parsed.nickNormalized) parsed.nickNormalized = slug;

          if (isTombstoned(slug) || isTombstoned(parsed.id)) {
            keysToRemoveFromCloud.push(...allKeys);
            keysToRemoveFromCloud.push(getStudentRosterCloudKey(slug));
            if (parsed.id && parsed.id !== slug) keysToRemoveFromCloud.push(`stu_${parsed.id}`);
            delete reg[slug];
            if (parsed.id) delete reg[parsed.id];
            updated = true;
            continue;
          }

          const existing = reg[slug];
          const recoveredUd = userDataBySlug.get(slug);
          const udProf = recoveredUd?.profile;
          const lbXp = leaderboardXpBySlug.get(slug) ?? 0;

          const isStudent =
            !isSpecialAdminAccount(parsed) &&
            !parsed.isAdmin &&
            slug !== "quemuel" &&
            slug !== "josiney" &&
            slug !== "admin" &&
            slug !== "semed_admin";
          const existingMatches = Math.max(
            parsed.matchesPlayed ?? 0,
            existing?.profile.matchesPlayed ?? 0,
            (parsed as any)?.totalMatches ?? 0,
            (existing?.profile as any)?.totalMatches ?? 0,
          );

          // Considera XP legítimo de Rotina Diária/Semanal, Baús, Códigos e Correio para evitar falsos rebaixamentos de nível
          const calcRoutineXpAllowance = (prof?: Partial<PlayerProfile> | null): number => {
            if (!prof) return 0;
            return (
              Math.max(0, Math.floor(prof.dailyCheckInCount ?? 0)) * 120 +
              Math.max(
                Math.floor(prof.dailyMissionsCompleted ?? 0),
                Array.isArray(prof.dailyMissionProgress?.claimedIds)
                  ? prof.dailyMissionProgress!.claimedIds.length
                  : 0,
              ) *
                45 +
              Math.max(
                Math.floor(prof.weeklyMissionsCompleted ?? 0),
                Array.isArray(prof.weeklyMissionProgress?.claimedIds)
                  ? prof.weeklyMissionProgress!.claimedIds.length
                  : 0,
              ) *
                150 +
              Math.max(0, Math.floor(prof.chestsOpenedTotal ?? 0)) * 300 +
              (Array.isArray(prof.claimedPromoCodeIds) ? prof.claimedPromoCodeIds.length : 0) * 300 +
              (Array.isArray(prof.claimedInboxRewardIds) ? prof.claimedInboxRewardIds.length : 0) * 200 +
              (Array.isArray(prof.unlockedMedals) ? prof.unlockedMedals.length : 0) * 60
            );
          };
          const routineAllowance = Math.max(
            calcRoutineXpAllowance(parsed),
            calcRoutineXpAllowance(existing?.profile),
            calcRoutineXpAllowance(udProf),
          );
          const rosterXpCeiling = Math.max(500, existingMatches * 50) + routineAllowance;

          // Validação e detecção universal de corrupção ou inflação de XP/níveis (inclusive vinda da nuvem parsed):
          const isCorruptedParsed =
            isStudent &&
            (((parsed.xp ?? 0) > 8000 + routineAllowance && existingMatches < 30) ||
              (parsed.xp ?? 0) > rosterXpCeiling ||
              ((parsed.level ?? 1) >= 5 && existingMatches < 15));

          const isCorruptedExisting =
            isStudent &&
            (((existing?.profile.xp ?? 0) > 8000 + routineAllowance && existingMatches < 30) ||
              (existing?.profile.xp ?? 0) > rosterXpCeiling ||
              ((existing?.profile.level ?? 1) >= 5 && existingMatches < 15));

          const isCorruptedUd =
            isStudent &&
            (((udProf?.xp ?? 0) > 8000 + routineAllowance && existingMatches < 30) ||
              (udProf?.xp ?? 0) > rosterXpCeiling ||
              ((udProf?.level ?? 1) >= 5 && existingMatches < 15));

          const isCorruptedLb =
            isStudent &&
            ((lbXp > 8000 + routineAllowance && existingMatches < 30) || lbXp > rosterXpCeiling);
          const validLbXp = isCorruptedLb ? 0 : lbXp;

          if (isCorruptedParsed || isCorruptedExisting || isCorruptedUd || isCorruptedLb) {
            needsCloudSanitize.add(slug);
          }

          // Merge unlockedMedals union across cloud roster, local registry, and individual PlayFab UserData
          const medalMap = new Map<string, PlayerUnlockedMedal>();
          for (const srcMedals of [
            !isCorruptedExisting ? existing?.profile.unlockedMedals : undefined,
            !isCorruptedUd ? udProf?.unlockedMedals : undefined,
            parsed.unlockedMedals,
          ]) {
            if (!Array.isArray(srcMedals)) continue;
            for (const m of srcMedals) {
              if (m && m.medalId) {
                if (
                  isStudent &&
                  ((parsed.xp ?? 0) < 2000 || isCorruptedParsed || isCorruptedExisting) &&
                  (m.medalId.startsWith("lvl_5") ||
                    m.medalId.startsWith("lvl_6") ||
                    m.medalId.startsWith("lvl_7") ||
                    m.medalId.startsWith("lvl_8") ||
                    m.medalId.startsWith("lvl_9") ||
                    m.medalId.startsWith("lvl_10") ||
                    m.medalId === "xp_1000" ||
                    m.medalId === "xp_5000")
                ) {
                  needsCloudSanitize.add(slug);
                  continue;
                }
                const prev = medalMap.get(m.medalId);
                if (!prev) {
                  medalMap.set(m.medalId, { ...m, count: m.count ?? 1 });
                } else {
                  const maxCount = Math.max(prev.count ?? 1, m.count ?? 1);
                  medalMap.set(m.medalId, {
                    ...prev,
                    count: maxCount,
                    lastUnlockedAt: m.lastUnlockedAt || prev.lastUnlockedAt,
                  });
                }
              }
            }
          }

          // Merge badges union
          const badgeMap = new Map<string, Badge>();
          for (const srcBadges of [
            !isCorruptedExisting ? existing?.profile.badges : undefined,
            !isCorruptedUd ? udProf?.badges : undefined,
            parsed.badges,
          ]) {
            if (!Array.isArray(srcBadges)) continue;
            for (const b of srcBadges) {
              if (b && b.id) {
                if (
                  isStudent &&
                  (parsed.xp ?? 0) < 2000 &&
                  (b.id === "nivel_5" || b.id === "xp_1000" || b.id === "xp_5000")
                ) {
                  continue;
                }
                if (!badgeMap.has(b.id)) {
                  badgeMap.set(b.id, b);
                }
              }
            }
          }

          const mergedProfile: PlayerProfile = {
            id: parsed.id || existing?.profile.id || udProf?.id || `pf_${slug}`,
            playfabId:
              parsed.playfabId ||
              existing?.profile.playfabId ||
              udProf?.playfabId ||
              playfabIdBySlug.get(slug),
            nick: parsed.nick || existing?.profile.nick || udProf?.nick || slug,
            nickNormalized: slug,
            full_name: abbreviateStudentName(
              parsed.full_name || existing?.profile.full_name || udProf?.full_name || "",
            ),
            school:
              parsed.school && isValidSchool(parsed.school)
                ? parsed.school
                : existing?.profile.school || udProf?.school || SCHOOLS[0].name,
            grade: parsed.grade ?? existing?.profile.grade ?? udProf?.grade ?? null,
            turma: parsed.turma ?? existing?.profile.turma ?? udProf?.turma ?? null,
            birthdate: "",
            ageStage:
              parsed.ageStage ??
              existing?.profile.ageStage ??
              udProf?.ageStage ??
              stageForProfile({
                school:
                  parsed.school && isValidSchool(parsed.school)
                    ? parsed.school
                    : existing?.profile.school || udProf?.school || SCHOOLS[0].name,
                birthdate: parsed.birthdate || existing?.profile.birthdate || udProf?.birthdate,
                grade: parsed.grade ?? existing?.profile.grade ?? udProf?.grade ?? null,
              }).id,
            xp: (() => {
              const existingIsAdmin = isSpecialAdminAccount(existing?.profile) || existing?.profile.isAdmin;
              if (existingIsAdmin && isStudent) return 0;
              const validParsedXp = isCorruptedParsed ? 0 : (parsed.xp ?? 0);
              const validExistingXp = isCorruptedExisting ? 0 : (existing?.profile.xp ?? 0);
              const validUdXp = isCorruptedUd ? 0 : (udProf?.xp ?? 0);
              const maxVal = Math.max(validParsedXp, validExistingXp, validUdXp, validLbXp);
              if (maxVal > 0) return maxVal;
              return Math.min(8433, Math.max(0, existingMatches * 25));
            })(),
            seasonXp: (() => {
              const existingIsAdmin = isSpecialAdminAccount(existing?.profile) || existing?.profile.isAdmin;
              if (existingIsAdmin && isStudent) return 0;
              const validParsedSeasonXp = isCorruptedParsed ? 0 : (parsed.seasonXp ?? 0);
              const validExistingSeasonXp = isCorruptedExisting ? 0 : (existing?.profile.seasonXp ?? 0);
              const validUdSeasonXp = isCorruptedUd ? 0 : (udProf?.seasonXp ?? 0);
              const maxVal = Math.max(validParsedSeasonXp, validExistingSeasonXp, validUdSeasonXp, validLbXp);
              if (maxVal > 0) return maxVal;
              return Math.min(8433, Math.max(0, existingMatches * 25));
            })(),
            level: (() => {
              const validParsedLvl = isCorruptedParsed ? 1 : (parsed.level ?? 1);
              const validExistingLvl = isCorruptedExisting ? 1 : (existing?.profile.level ?? 1);
              const validUdLvl = isCorruptedUd ? 1 : (udProf?.level ?? 1);
              const maxLvl = Math.max(validParsedLvl, validExistingLvl, validUdLvl);
              if (isCorruptedParsed || isCorruptedExisting || isCorruptedUd) {
                return existingMatches >= 20 ? 3 : existingMatches >= 10 ? 2 : 1;
              }
              return maxLvl;
            })(),
            levelStageProgress: (() => {
              const existingStage = existing?.profile.levelStageProgress;
              const incomingStage = parsed.levelStageProgress ?? udProf?.levelStageProgress;
              if (!incomingStage) return existingStage;
              if (!existingStage) return incomingStage;
              // Invariante anti-regressão: se o estágio recebido for de nível inferior ao atual do aluno, preserva o estágio mais avançado
              if ((incomingStage.forLevel ?? 1) < (existingStage.forLevel ?? 1)) {
                return existingStage;
              }
              if ((incomingStage.forLevel ?? 1) > (existingStage.forLevel ?? 1)) {
                return incomingStage;
              }
              const incMatches = incomingStage.matches ?? 0;
              const exMatches = existingStage.matches ?? 0;
              return incMatches >= exMatches ? incomingStage : existingStage;
            })(),
            wins: Math.max(parsed.wins ?? 0, existing?.profile.wins ?? 0, udProf?.wins ?? 0),
            x1Wins: Math.max(parsed.x1Wins ?? 0, existing?.profile.x1Wins ?? 0, udProf?.x1Wins ?? 0),
            x1Matches: Math.max(parsed.x1Matches ?? 0, existing?.profile.x1Matches ?? 0, udProf?.x1Matches ?? 0),
            x1WinStreak: Math.max(parsed.x1WinStreak ?? 0, existing?.profile.x1WinStreak ?? 0, udProf?.x1WinStreak ?? 0),
            x1BestWinStreak: Math.max(
              parsed.x1BestWinStreak ?? 0,
              existing?.profile.x1BestWinStreak ?? 0,
              udProf?.x1BestWinStreak ?? 0,
            ),
            x1LossStreak: parsed.x1LossStreak ?? existing?.profile.x1LossStreak ?? udProf?.x1LossStreak ?? 0,
            x1Comeback3Unlocked: Boolean(
              parsed.x1Comeback3Unlocked ||
                existing?.profile.x1Comeback3Unlocked ||
                udProf?.x1Comeback3Unlocked,
            ),
            x1Comeback5Unlocked: Boolean(
              parsed.x1Comeback5Unlocked ||
                existing?.profile.x1Comeback5Unlocked ||
                udProf?.x1Comeback5Unlocked,
            ),
            x1SameSchoolWins: Math.max(
              parsed.x1SameSchoolWins ?? 0,
              existing?.profile.x1SameSchoolWins ?? 0,
              udProf?.x1SameSchoolWins ?? 0,
            ),
            x1OtherSchoolWins: Math.max(
              parsed.x1OtherSchoolWins ?? 0,
              existing?.profile.x1OtherSchoolWins ?? 0,
              udProf?.x1OtherSchoolWins ?? 0,
            ),
            weeklyX1Wins: Math.max(
              parsed.weeklyX1Wins ?? 0,
              existing?.profile.weeklyX1Wins ?? 0,
              udProf?.weeklyX1Wins ?? 0,
            ),
            weeklyX1WeekKey:
              parsed.weeklyX1WeekKey ??
              existing?.profile.weeklyX1WeekKey ??
              udProf?.weeklyX1WeekKey,
            matchesPlayed: Math.max(
              parsed.matchesPlayed ?? 0,
              existing?.profile.matchesPlayed ?? 0,
              udProf?.matchesPlayed ?? 0,
            ),
            distinctGamesPlayed: Math.max(
              parsed.distinctGamesPlayed ?? 0,
              existing?.profile.distinctGamesPlayed ?? 0,
              udProf?.distinctGamesPlayed ?? 0,
            ),
            dailyXp: mergeDateScopedDailyCounter(getAuthoritativeDateKey(), [
              { date: existing?.profile.dailyXpDate, value: existing?.profile.dailyXp },
              { date: udProf?.dailyXpDate, value: udProf?.dailyXp },
              { date: parsed.dailyXpDate, value: parsed.dailyXp },
            ]),
            dailyXpDate:
              [existing?.profile.dailyXpDate, udProf?.dailyXpDate, parsed.dailyXpDate]
                .filter((d): d is string => Boolean(d))
                .sort()
                .pop(),
            dailyX1Xp: mergeDateScopedDailyCounter(getAuthoritativeDateKey(), [
              { date: existing?.profile.dailyXpDate, value: existing?.profile.dailyX1Xp },
              { date: udProf?.dailyXpDate, value: udProf?.dailyX1Xp },
              { date: parsed.dailyXpDate, value: parsed.dailyX1Xp },
            ]),
            dailyMissionsCompleted: Math.max(
              parsed.dailyMissionsCompleted ?? 0,
              existing?.profile.dailyMissionsCompleted ?? 0,
              udProf?.dailyMissionsCompleted ?? 0,
            ),
            weeklyMissionsCompleted: Math.max(
              parsed.weeklyMissionsCompleted ?? 0,
              existing?.profile.weeklyMissionsCompleted ?? 0,
              udProf?.weeklyMissionsCompleted ?? 0,
            ),
            x1Losses: Math.max(
              parsed.x1Losses ?? 0,
              existing?.profile.x1Losses ?? 0,
              udProf?.x1Losses ?? 0,
            ),
            x1Draws: Math.max(
              parsed.x1Draws ?? 0,
              existing?.profile.x1Draws ?? 0,
              udProf?.x1Draws ?? 0,
            ),
            dailyPostCapMatches: mergeDateScopedDailyCounter(getAuthoritativeDateKey(), [
              { date: parsed.dailyPostCapDate, value: parsed.dailyPostCapMatches },
              { date: existing?.profile.dailyPostCapDate, value: existing?.profile.dailyPostCapMatches },
              { date: udProf?.dailyPostCapDate, value: udProf?.dailyPostCapMatches },
            ]),
            dailyPostCapDate:
              parsed.dailyPostCapDate ??
              existing?.profile.dailyPostCapDate ??
              udProf?.dailyPostCapDate,
            streakDays: getPlayerStreakDays({
              matchesPlayed: Math.max(
                parsed.matchesPlayed ?? 0,
                existing?.profile.matchesPlayed ?? 0,
                udProf?.matchesPlayed ?? 0,
              ),
              streakDays: Math.max(
                parsed.streakDays ?? 1,
                existing?.profile.streakDays ?? 1,
                udProf?.streakDays ?? 1,
              ),
              lastActiveDate:
                parsed.lastActiveDate ?? existing?.profile.lastActiveDate ?? udProf?.lastActiveDate,
              activeDates: Array.from(
                new Set([
                  ...(Array.isArray(parsed.activeDates) ? parsed.activeDates : []),
                  ...(Array.isArray(existing?.profile.activeDates) ? existing.profile.activeDates : []),
                  ...(Array.isArray(udProf?.activeDates) ? udProf.activeDates : []),
                  ...(parsed.lastActiveDate ? [parsed.lastActiveDate] : []),
                  ...(existing?.profile.lastActiveDate ? [existing.profile.lastActiveDate] : []),
                  ...(udProf?.lastActiveDate ? [udProf.lastActiveDate] : []),
                ]),
              ),
              totalActiveDaysCount:
                Math.max(
                  parsed.totalActiveDaysCount ?? 0,
                  existing?.profile.totalActiveDaysCount ?? 0,
                  udProf?.totalActiveDaysCount ?? 0,
                ) || undefined,
            }),
            lastActiveDate:
              parsed.lastActiveDate ?? existing?.profile.lastActiveDate ?? udProf?.lastActiveDate,
            activeDates: Array.from(
              new Set([
                ...(Array.isArray(parsed.activeDates) ? parsed.activeDates : []),
                ...(Array.isArray(existing?.profile.activeDates) ? existing.profile.activeDates : []),
                ...(Array.isArray(udProf?.activeDates) ? udProf.activeDates : []),
                ...(parsed.lastActiveDate ? [parsed.lastActiveDate] : []),
                ...(existing?.profile.lastActiveDate ? [existing.profile.lastActiveDate] : []),
                ...(udProf?.lastActiveDate ? [udProf.lastActiveDate] : []),
              ]),
            ).sort(),
            totalActiveDaysCount:
              Math.max(
                parsed.totalActiveDaysCount ?? 0,
                existing?.profile.totalActiveDaysCount ?? 0,
                udProf?.totalActiveDaysCount ?? 0,
              ) || undefined,
            tournamentMedals: (() => {
              const activeSeasonKey = `Season_${cfg.rankedSeasonId ?? 1}`;
              const activeWeekKey = getCurrentWeekKey();
              const combined = [
                ...(Array.isArray(udProf?.tournamentMedals) ? udProf.tournamentMedals : []),
                ...(Array.isArray(existing?.profile.tournamentMedals) ? existing.profile.tournamentMedals : []),
                ...(Array.isArray(parsed.tournamentMedals) ? parsed.tournamentMedals : []),
              ];
              let unioned: TournamentMedal[] = [];
              let removedInvalid = false;
              for (const m of combined) {
                if (!m) continue;
                if (
                  m.weekKey === activeWeekKey ||
                  m.weekKey === activeSeasonKey ||
                  m.id?.startsWith("projected_")
                ) {
                  removedInvalid = true;
                  continue;
                }
                unioned = accumulateTournamentMedal(unioned, m);
              }
              if (removedInvalid) {
                needsCloudSanitize.add(slug);
              }
              return unioned;
            })(),
            dailyTournamentEntries: mergeDateScopedDailyCounter(getAuthoritativeDateKey(), [
              { date: existing?.profile.dailyXpDate, value: existing?.profile.dailyTournamentEntries },
              { date: udProf?.dailyXpDate, value: udProf?.dailyTournamentEntries },
              { date: parsed.dailyXpDate, value: parsed.dailyTournamentEntries },
            ]),
            dailyTournamentXp: mergeDateScopedDailyCounter(getAuthoritativeDateKey(), [
              { date: existing?.profile.dailyXpDate, value: existing?.profile.dailyTournamentXp },
              { date: udProf?.dailyXpDate, value: udProf?.dailyTournamentXp },
              { date: parsed.dailyXpDate, value: parsed.dailyTournamentXp },
            ]),
            tournamentPoints: (() => {
              const idLower = parsed.id?.toLowerCase().trim() ?? "";
              const pfLower = parsed.playfabId?.toLowerCase().trim() ?? "";
              const nickLower = parsed.nick?.toLowerCase().trim() ?? "";
              const hasAuthoritativeTourKey =
                tourAuthoritativeSlugs.has(slug) ||
                (idLower && tourAuthoritativeSlugs.has(idLower)) ||
                (nickLower && tourAuthoritativeSlugs.has(nickSlug(nickLower)));
              const cloudTourPts = Math.max(
                tourStandingsBySlug.get(slug) ?? 0,
                tourStandingsBySlug.get(idLower) ?? 0,
                tourStandingsBySlug.get(pfLower) ?? 0,
                tourStandingsBySlug.get(nickLower) ?? 0,
              );
              const effLevel = Math.max(
                Number(parsed.level ?? 0),
                Number(existing?.profile.level ?? 0),
                Number(udProf?.level ?? 0),
                1,
              );
              const isAccAdmin = Boolean(parsed.isAdmin || existing?.profile.isAdmin || udProf?.isAdmin);
              if (hasAuthoritativeTourKey) {
                const authPts = resolveCanonicalTournamentPoints({
                  level: effLevel,
                  isAdmin: isAccAdmin,
                  tournamentPoints: cloudTourPts,
                  bestTournamentPoints: cloudTourPts,
                });
                if (authPts !== (parsed.tournamentPoints ?? 0)) {
                  needsCloudSanitize.add(slug);
                }
                return authPts;
              }
              const tourRec = getTournamentStoreRecord(parsed.id, slug) || (parsed.playfabId ? getTournamentStoreRecord(parsed.playfabId, slug) : null);
              const maxProfileTourPts = Math.max(
                parsed.tournamentPoints ?? 0,
                existing?.profile.tournamentPoints ?? 0,
                udProf?.tournamentPoints ?? 0,
              );
              const finalPts = resolveCanonicalTournamentPoints({
                level: effLevel,
                isAdmin: isAccAdmin,
                tournamentPoints: Math.max(cloudTourPts, maxProfileTourPts),
                bestTournamentPoints: Math.max(
                  parsed.bestTournamentPoints ?? 0,
                  existing?.profile.bestTournamentPoints ?? 0,
                  udProf?.bestTournamentPoints ?? 0,
                ),
                record: tourRec,
              });
              if (finalPts > (parsed.tournamentPoints ?? 0)) {
                needsCloudSanitize.add(slug);
              }
              return finalPts;
            })(),
            bestTournamentPoints: (() => {
              const cloudTourPts = Math.max(
                tourStandingsBySlug.get(slug) ?? 0,
                tourStandingsBySlug.get(parsed.id?.toLowerCase().trim() ?? "") ?? 0,
                tourStandingsBySlug.get(parsed.playfabId?.toLowerCase().trim() ?? "") ?? 0,
                tourStandingsBySlug.get(parsed.nick?.toLowerCase().trim() ?? "") ?? 0,
              );
              const tourRec = getTournamentStoreRecord(parsed.id, slug) || (parsed.playfabId ? getTournamentStoreRecord(parsed.playfabId, slug) : null);
              const curPts = Math.max(
                cloudTourPts,
                parsed.tournamentPoints ?? 0,
                existing?.profile.tournamentPoints ?? 0,
                udProf?.tournamentPoints ?? 0,
                typeof tourRec?.tournamentPoints === "number" ? Math.max(0, tourRec.tournamentPoints) : 0,
              );
              return Math.max(
                parsed.bestTournamentPoints ?? 0,
                existing?.profile.bestTournamentPoints ?? 0,
                udProf?.bestTournamentPoints ?? 0,
                curPts,
              );
            })(),
            tournamentRankId: (() => {
              const idLower = parsed.id?.toLowerCase().trim() ?? "";
              const pfLower = parsed.playfabId?.toLowerCase().trim() ?? "";
              const nickLower = parsed.nick?.toLowerCase().trim() ?? "";
              const hasAuthoritativeTourKey =
                tourAuthoritativeSlugs.has(slug) ||
                (idLower && tourAuthoritativeSlugs.has(idLower)) ||
                (nickLower && tourAuthoritativeSlugs.has(nickSlug(nickLower)));
              const cloudTourPts = Math.max(
                tourStandingsBySlug.get(slug) ?? 0,
                tourStandingsBySlug.get(idLower) ?? 0,
                tourStandingsBySlug.get(pfLower) ?? 0,
                tourStandingsBySlug.get(nickLower) ?? 0,
              );
              const effLevel = Math.max(
                Number(parsed.level ?? 0),
                Number(existing?.profile.level ?? 0),
                Number(udProf?.level ?? 0),
                1,
              );
              const isAccAdmin = Boolean(parsed.isAdmin || existing?.profile.isAdmin || udProf?.isAdmin);
              if (hasAuthoritativeTourKey) {
                const authPts = resolveCanonicalTournamentPoints({
                  level: effLevel,
                  isAdmin: isAccAdmin,
                  tournamentPoints: cloudTourPts,
                  bestTournamentPoints: cloudTourPts,
                });
                return getTournamentRank(authPts).currentRank.id;
              }
              const tourRec = getTournamentStoreRecord(parsed.id, slug) || (parsed.playfabId ? getTournamentStoreRecord(parsed.playfabId, slug) : null);
              const curPts = resolveCanonicalTournamentPoints({
                level: effLevel,
                isAdmin: isAccAdmin,
                tournamentPoints: Math.max(
                  cloudTourPts,
                  parsed.tournamentPoints ?? 0,
                  existing?.profile.tournamentPoints ?? 0,
                  udProf?.tournamentPoints ?? 0,
                ),
                bestTournamentPoints: Math.max(
                  parsed.bestTournamentPoints ?? 0,
                  existing?.profile.bestTournamentPoints ?? 0,
                  udProf?.bestTournamentPoints ?? 0,
                ),
                record: tourRec,
              });
              return getTournamentRank(curPts).currentRank.id;
            })(),
            rankedSeasonId:
              parsed.rankedSeasonId ??
              existing?.profile.rankedSeasonId ??
              udProf?.rankedSeasonId ??
              cfg.rankedSeasonId ??
              1,
            tournamentWeekKey:
              parsed.tournamentWeekKey ??
              existing?.profile.tournamentWeekKey ??
              udProf?.tournamentWeekKey ??
              getCurrentWeekKey(),
            unlockedMedals: Array.from(medalMap.values()),
            scoreLedger: mergePlayerScoreLedgerEntries(
              [
                parsed.scoreLedger,
                existing?.profile.scoreLedger,
                udProf?.scoreLedger,
                getPlayerRawLedgerEntries(parsed.id || slug, 80),
              ],
              80,
            ),
            badges: Array.from(badgeMap.values()),
            eventProgress:
              parsed.eventProgress ?? existing?.profile.eventProgress ?? udProf?.eventProgress,
            deletedAt: parsed.deletedAt ?? existing?.profile.deletedAt ?? udProf?.deletedAt,
            deleteScheduledPermanentAt:
              parsed.deleteScheduledPermanentAt ??
              existing?.profile.deleteScheduledPermanentAt ??
              udProf?.deleteScheduledPermanentAt,
            isAdmin: parsed.isAdmin ?? existing?.profile.isAdmin,
            seasonId: parsed.seasonId ?? existing?.profile.seasonId ?? 1,
            careerPoints: (() => {
              if (isCorruptedParsed || isCorruptedExisting || isCorruptedUd) {
                return parsed.careerPoints ?? existing?.profile.careerPoints ?? 0;
              }
              return Math.max(
                parsed.careerPoints ?? 0,
                existing?.profile.careerPoints ?? 0,
                (udProf as any)?.careerPoints ?? 0,
              );
            })(),
            pointsSpentTotal: Math.max(
              parsed.pointsSpentTotal ?? 0,
              existing?.profile.pointsSpentTotal ?? 0,
              (udProf as any)?.pointsSpentTotal ?? 0,
            ),
            pointsBalance: (() => {
              const mCareer = Math.max(
                parsed.careerPoints ?? 0,
                existing?.profile.careerPoints ?? 0,
                (udProf as any)?.careerPoints ?? 0,
              );
              const mPtsSpent = Math.max(
                parsed.pointsSpentTotal ?? 0,
                existing?.profile.pointsSpentTotal ?? 0,
                (udProf as any)?.pointsSpentTotal ?? 0,
              );
              if (mPtsSpent > 0) {
                return Math.max(0, mCareer - mPtsSpent);
              }
              return Math.max(
                parsed.pointsBalance ?? 0,
                existing?.profile.pointsBalance ?? 0,
                (udProf as any)?.pointsBalance ?? 0,
              );
            })(),
            coins: (() => {
              const mLifetime = Math.max(
                parsed.lifetimeCoins ?? 0,
                existing?.profile.lifetimeCoins ?? 0,
                (udProf as any)?.lifetimeCoins ?? 0,
                (parsed.coins ?? 0) + (parsed.coinsSpentTotal ?? 0),
                (existing?.profile.coins ?? 0) + (existing?.profile.coinsSpentTotal ?? 0),
                ((udProf as any)?.coins ?? 0) + ((udProf as any)?.coinsSpentTotal ?? 0),
              );
              const mSpent = Math.max(
                parsed.coinsSpentTotal ?? 0,
                existing?.profile.coinsSpentTotal ?? 0,
                (udProf as any)?.coinsSpentTotal ?? 0,
              );
              return Math.max(0, mLifetime - mSpent);
            })(),
            lifetimeCoins: Math.max(
              parsed.lifetimeCoins ?? 0,
              existing?.profile.lifetimeCoins ?? 0,
              (udProf as any)?.lifetimeCoins ?? 0,
              (parsed.coins ?? 0) + (parsed.coinsSpentTotal ?? 0),
              (existing?.profile.coins ?? 0) + (existing?.profile.coinsSpentTotal ?? 0),
              ((udProf as any)?.coins ?? 0) + ((udProf as any)?.coinsSpentTotal ?? 0),
            ),
            peakCoins: Math.max(
              parsed.peakCoins ?? 0,
              existing?.profile.peakCoins ?? 0,
              (udProf as any)?.peakCoins ?? 0,
              parsed.coins ?? 0,
              existing?.profile.coins ?? 0,
              (udProf as any)?.coins ?? 0,
            ),
            coinsSpentTotal: Math.max(
              parsed.coinsSpentTotal ?? 0,
              existing?.profile.coinsSpentTotal ?? 0,
              (udProf as any)?.coinsSpentTotal ?? 0,
            ),
            purchasedCosmeticIds: Array.from(
              new Set([
                ...(Array.isArray(parsed.purchasedCosmeticIds) ? parsed.purchasedCosmeticIds : []),
                ...(Array.isArray(existing?.profile.purchasedCosmeticIds) ? existing.profile.purchasedCosmeticIds : []),
                ...(Array.isArray((udProf as any)?.purchasedCosmeticIds) ? (udProf as any).purchasedCosmeticIds : []),
              ]),
            ),
            purchasedPackCounts: mergeMonotonicCountRecords(
              parsed.purchasedPackCounts,
              existing?.profile.purchasedPackCounts,
              (udProf as any)?.purchasedPackCounts,
            ),
            storeCoinsSpentByItem: mergeMonotonicCountRecords(
              parsed.storeCoinsSpentByItem,
              existing?.profile.storeCoinsSpentByItem,
              (udProf as any)?.storeCoinsSpentByItem,
            ),
            storePurchaseHistory: mergeStorePurchaseHistory(
              mergeStorePurchaseHistory(
                parsed.storePurchaseHistory,
                existing?.profile.storePurchaseHistory,
              ),
              (udProf as { storePurchaseHistory?: StorePurchaseRecord[] } | undefined)?.storePurchaseHistory,
            ),
            claimedPromoCodeIds: Array.from(
              new Set([
                ...(Array.isArray(parsed.claimedPromoCodeIds) ? parsed.claimedPromoCodeIds : []),
                ...(Array.isArray(existing?.profile.claimedPromoCodeIds) ? existing.profile.claimedPromoCodeIds : []),
                ...(Array.isArray((udProf as any)?.claimedPromoCodeIds) ? (udProf as any).claimedPromoCodeIds : []),
              ]),
            ),
            claimedPromoBatchIds: Array.from(
              new Set([
                ...(Array.isArray(parsed.claimedPromoBatchIds) ? parsed.claimedPromoBatchIds : []),
                ...(Array.isArray(existing?.profile.claimedPromoBatchIds) ? existing.profile.claimedPromoBatchIds : []),
                ...(Array.isArray((udProf as any)?.claimedPromoBatchIds) ? (udProf as any).claimedPromoBatchIds : []),
              ]),
            ),
            claimedEventRewardKeys: Array.from(
              new Set([
                ...(Array.isArray(parsed.claimedEventRewardKeys) ? parsed.claimedEventRewardKeys : []),
                ...(Array.isArray(existing?.profile.claimedEventRewardKeys) ? existing.profile.claimedEventRewardKeys : []),
                ...(Array.isArray((udProf as any)?.claimedEventRewardKeys) ? (udProf as any).claimedEventRewardKeys : []),
              ]),
            ),
            chestsOpenedTotal: Math.max(
              parsed.chestsOpenedTotal ?? 0,
              existing?.profile.chestsOpenedTotal ?? 0,
              (udProf as any)?.chestsOpenedTotal ?? 0,
            ),
            packsOpenedTotal: Math.max(
              parsed.packsOpenedTotal ?? 0,
              existing?.profile.packsOpenedTotal ?? 0,
              (udProf as any)?.packsOpenedTotal ?? 0,
            ),
            cards: (() => {
              const mergedCards: Record<string, number> = {};
              for (const src of [
                parsed.cards,
                existing?.profile.cards,
                (udProf as any)?.cards,
              ]) {
                if (!src || typeof src !== "object") continue;
                for (const [k, v] of Object.entries(src)) {
                  const qty = Math.max(0, Math.floor(Number(v) || 0));
                  if (qty > 0) mergedCards[k] = Math.max(mergedCards[k] ?? 0, qty);
                }
              }
              return mergedCards;
            })(),
            unopenedPacks: (() => {
              const localOpened = existing?.profile.packsOpenedTotal ?? 0;
              const cloudOpened = Math.max(
                parsed.packsOpenedTotal ?? 0,
                (udProf as any)?.packsOpenedTotal ?? 0,
              );
              const cloudPacks =
                ((udProf as any)?.packsOpenedTotal ?? 0) > (parsed.packsOpenedTotal ?? 0)
                  ? ((udProf as any)?.unopenedPacks ?? parsed.unopenedPacks)
                  : (parsed.unopenedPacks && typeof parsed.unopenedPacks === "object"
                      ? parsed.unopenedPacks
                      : (udProf as any)?.unopenedPacks);
              if (cloudOpened > localOpened && cloudPacks && typeof cloudPacks === "object") {
                return cloudPacks;
              }
              if (localOpened > cloudOpened && existing?.profile.unopenedPacks) {
                return existing.profile.unopenedPacks;
              }
              const localTs = existing?.updatedAt ? Date.parse(existing.updatedAt) : 0;
              const parsedTs = Math.max(
                (parsed as any).updatedAt ? Date.parse((parsed as any).updatedAt) : 0,
                (udProf as any)?.updatedAt ? Date.parse((udProf as any).updatedAt) : 0,
              );
              if (localTs > parsedTs && existing?.profile.unopenedPacks) {
                return existing.profile.unopenedPacks;
              }
              return (
                (cloudPacks && typeof cloudPacks === "object" ? cloudPacks : undefined) ??
                existing?.profile.unopenedPacks ??
                {}
              );
            })(),
            unopenedChests: (() => {
              const localOpened = existing?.profile.chestsOpenedTotal ?? 0;
              const cloudOpened = Math.max(
                parsed.chestsOpenedTotal ?? 0,
                (udProf as any)?.chestsOpenedTotal ?? 0,
              );
              const cloudChests =
                ((udProf as any)?.chestsOpenedTotal ?? 0) > (parsed.chestsOpenedTotal ?? 0)
                  ? ((udProf as any)?.unopenedChests ?? parsed.unopenedChests)
                  : (parsed.unopenedChests && typeof parsed.unopenedChests === "object"
                      ? parsed.unopenedChests
                      : (udProf as any)?.unopenedChests);
              if (cloudOpened > localOpened && cloudChests && typeof cloudChests === "object") {
                return cloudChests;
              }
              if (localOpened > cloudOpened && existing?.profile.unopenedChests) {
                return existing.profile.unopenedChests;
              }
              const localTs = existing?.updatedAt ? Date.parse(existing.updatedAt) : 0;
              const parsedTs = Math.max(
                (parsed as any).updatedAt ? Date.parse((parsed as any).updatedAt) : 0,
                (udProf as any)?.updatedAt ? Date.parse((udProf as any).updatedAt) : 0,
              );
              if (localTs > parsedTs && existing?.profile.unopenedChests) {
                return existing.profile.unopenedChests;
              }
              return (
                (cloudChests && typeof cloudChests === "object" ? cloudChests : undefined) ??
                existing?.profile.unopenedChests ??
                {}
              );
            })(),
            dungeonState: (() => {
              const pDungeon = (parsed as any).dungeonState as PlayerDungeonState | undefined;
              const eDungeon = existing?.profile.dungeonState;
              const uDungeon = (udProf as any)?.dungeonState as PlayerDungeonState | undefined;
              if (!pDungeon && !eDungeon && !uDungeon) return undefined;
              const serverNowMs = getAuthoritativeNow().getTime();
              const localTs = existing?.updatedAt ? Date.parse(existing.updatedAt) : 0;
              const parsedTs = (parsed as any).updatedAt ? Date.parse((parsed as any).updatedAt) : 0;
              const cloudMerged = mergeDungeonStates(pDungeon, uDungeon, true, serverNowMs);
              return mergeDungeonStates(eDungeon, cloudMerged, localTs >= parsedTs, serverNowMs);
            })(),
            unlockedAvatars: Array.from(
              new Set([
                ...(Array.isArray(parsed.unlockedAvatars) ? parsed.unlockedAvatars : []),
                ...(Array.isArray(existing?.profile.unlockedAvatars) ? existing.profile.unlockedAvatars : []),
                ...(Array.isArray((udProf as any)?.unlockedAvatars) ? (udProf as any).unlockedAvatars : []),
              ]),
            ),
            equippedAvatar: (() => {
              const localTs = existing?.updatedAt ? Date.parse(existing.updatedAt) : 0;
              const parsedTs = (parsed as any).updatedAt ? Date.parse((parsed as any).updatedAt) : 0;
              return localTs >= parsedTs
                ? (existing?.profile.equippedAvatar ?? parsed.equippedAvatar ?? (udProf as any)?.equippedAvatar)
                : (parsed.equippedAvatar ?? existing?.profile.equippedAvatar ?? (udProf as any)?.equippedAvatar);
            })(),
            level5InitialAvatarGrantedId:
              parsed.level5InitialAvatarGrantedId ??
              existing?.profile.level5InitialAvatarGrantedId ??
              (udProf as any)?.level5InitialAvatarGrantedId,
            unlockedAuras: Array.from(
              new Set([
                ...(Array.isArray(parsed.unlockedAuras) ? parsed.unlockedAuras : []),
                ...(Array.isArray(existing?.profile.unlockedAuras) ? existing.profile.unlockedAuras : []),
                ...(Array.isArray((udProf as any)?.unlockedAuras) ? (udProf as any).unlockedAuras : []),
              ]),
            ),
            equippedAuraId: (() => {
              const localTs = existing?.updatedAt ? Date.parse(existing.updatedAt) : 0;
              const parsedTs = (parsed as any).updatedAt ? Date.parse((parsed as any).updatedAt) : 0;
              if (localTs >= parsedTs) {
                if (typeof existing?.profile.equippedAuraId === "string") {
                  return existing.profile.equippedAuraId;
                }
                if (typeof parsed.equippedAuraId === "string") return parsed.equippedAuraId;
                return (udProf as any)?.equippedAuraId;
              }
              if (typeof parsed.equippedAuraId === "string") return parsed.equippedAuraId;
              if (typeof existing?.profile.equippedAuraId === "string") {
                return existing.profile.equippedAuraId;
              }
              return (udProf as any)?.equippedAuraId;
            })(),
            claimedInboxRewardIds: Array.from(
              new Set([
                ...(Array.isArray(parsed.claimedInboxRewardIds) ? parsed.claimedInboxRewardIds : []),
                ...(Array.isArray(existing?.profile.claimedInboxRewardIds) ? existing.profile.claimedInboxRewardIds : []),
                ...(Array.isArray((udProf as any)?.claimedInboxRewardIds) ? (udProf as any).claimedInboxRewardIds : []),
              ])
            ),
            claimedInboxRewardTimestamps: mergeInboxRewardTimestamps(
              parsed.claimedInboxRewardTimestamps,
              existing?.profile.claimedInboxRewardTimestamps,
              (udProf as any)?.claimedInboxRewardTimestamps,
            ),
            claimedRankedMilestones: Array.from(
              new Set([
                ...(Array.isArray(parsed.claimedRankedMilestones) ? parsed.claimedRankedMilestones : []),
                ...(Array.isArray(existing?.profile.claimedRankedMilestones) ? existing.profile.claimedRankedMilestones : []),
                ...(Array.isArray((udProf as any)?.claimedRankedMilestones) ? (udProf as any).claimedRankedMilestones : []),
              ])
            ),
            lastDailyLoginPointsDate:
              [
                parsed.lastDailyLoginPointsDate,
                existing?.profile.lastDailyLoginPointsDate,
                (udProf as any)?.lastDailyLoginPointsDate,
              ]
                .filter((d): d is string => Boolean(d))
                .sort()
                .pop(),
            lastDailyFirstGamePointsDate:
              [
                parsed.lastDailyFirstGamePointsDate,
                existing?.profile.lastDailyFirstGamePointsDate,
                (udProf as any)?.lastDailyFirstGamePointsDate,
              ]
                .filter((d): d is string => Boolean(d))
                .sort()
                .pop(),
            dailyCheckInCount: Math.max(
              parsed.dailyCheckInCount ?? 0,
              existing?.profile.dailyCheckInCount ?? 0,
              (udProf as any)?.dailyCheckInCount ?? 0,
            ),
            lastDailyRewardClaimDate:
              [
                parsed.lastDailyRewardClaimDate,
                existing?.profile.lastDailyRewardClaimDate,
                (udProf as any)?.lastDailyRewardClaimDate,
              ]
                .filter((d): d is string => Boolean(d))
                .sort()
                .pop(),
            dailyMissionProgress: mergeDailyMissionProgress(
              mergeDailyMissionProgress(parsed.dailyMissionProgress, existing?.profile.dailyMissionProgress),
              (udProf as any)?.dailyMissionProgress,
            ),
            weeklyMissionProgress: mergeWeeklyMissionProgress(
              mergeWeeklyMissionProgress(parsed.weeklyMissionProgress, existing?.profile.weeklyMissionProgress),
              (udProf as any)?.weeklyMissionProgress,
            ),
            retroactiveMedalCoinsGrantedAt:
              parsed.retroactiveMedalCoinsGrantedAt ??
              existing?.profile.retroactiveMedalCoinsGrantedAt ??
              (udProf as any)?.retroactiveMedalCoinsGrantedAt,
            retroactiveDay1GrantedAt:
              parsed.retroactiveDay1GrantedAt ??
              existing?.profile.retroactiveDay1GrantedAt ??
              (udProf as any)?.retroactiveDay1GrantedAt,
            coinRewardedMedalIds: (() => {
              const out: Record<string, number> = {};
              for (const src of [
                parsed.coinRewardedMedalIds,
                existing?.profile.coinRewardedMedalIds,
                (udProf as any)?.coinRewardedMedalIds,
              ]) {
                if (!src || typeof src !== "object") continue;
                for (const [mId, cnt] of Object.entries(src)) {
                  out[mId] = Math.max(out[mId] ?? 0, Number(cnt) || 0);
                }
              }
              return Object.keys(out).length > 0 ? out : undefined;
            })(),
            seasonMedalBaseline:
              parsed.seasonMedalBaseline ??
              existing?.profile.seasonMedalBaseline ??
              (udProf as any)?.seasonMedalBaseline,
            achievedLevelsPoints: Array.from(
              new Set([
                ...(Array.isArray(parsed.achievedLevelsPoints) ? parsed.achievedLevelsPoints : []),
                ...(Array.isArray(existing?.profile.achievedLevelsPoints) ? existing.profile.achievedLevelsPoints : []),
                ...(Array.isArray((udProf as any)?.achievedLevelsPoints) ? (udProf as any).achievedLevelsPoints : []),
              ])
            ),
            achievedTournamentTiers: Array.from(
              new Set([
                ...(Array.isArray(parsed.achievedTournamentTiers) ? parsed.achievedTournamentTiers : []),
                ...(Array.isArray(existing?.profile.achievedTournamentTiers) ? existing.profile.achievedTournamentTiers : []),
                ...(Array.isArray((udProf as any)?.achievedTournamentTiers) ? (udProf as any).achievedTournamentTiers : []),
              ])
            ),
            activeSessionId: (() => {
              const candidates = [
                { id: parsed.activeSessionId, ts: parsed.activeSessionUpdatedAt ? Date.parse(parsed.activeSessionUpdatedAt) : 0 },
                { id: existing?.profile.activeSessionId, ts: existing?.profile.activeSessionUpdatedAt ? Date.parse(existing.profile.activeSessionUpdatedAt) : 0 },
                { id: udProf?.activeSessionId, ts: udProf?.activeSessionUpdatedAt ? Date.parse(udProf.activeSessionUpdatedAt) : 0 },
              ].filter((c) => Boolean(c.id));
              candidates.sort((a, b) => (b.ts || 0) - (a.ts || 0));
              return candidates[0]?.id;
            })(),
            activeSessionUpdatedAt: pickLatestIsoTimestamp(
              parsed.activeSessionUpdatedAt,
              existing?.profile.activeSessionUpdatedAt,
              udProf?.activeSessionUpdatedAt,
            ),
            lastKnownActivityAt: pickLatestIsoTimestamp(
              parsed.lastKnownActivityAt,
              existing?.profile.lastKnownActivityAt,
              udProf?.lastKnownActivityAt,
              parsed.activeSessionUpdatedAt,
              existing?.profile.activeSessionUpdatedAt,
              udProf?.activeSessionUpdatedAt,
              recoveredUd?.profileLastUpdated,
            ),
          };

          if (mergedProfile.claimedInboxRewardIds && mergedProfile.claimedInboxRewardIds.length > 0) {
            mergeStudentClaims(
              mergedProfile.claimedInboxRewardIds.map((mId) => ({
                studentKey: mergedProfile.id,
                messageId: mId,
              }))
            );
            mergeStudentClaims(
              mergedProfile.claimedInboxRewardIds.map((mId) => ({
                studentKey: mergedProfile.nickNormalized,
                messageId: mId,
              }))
            );
          }

          // Merge stats per game_id keeping highest best_score, best_level, plays, wins, and flawless_wins
          const incomingStats: GameStatRow[] = Array.isArray((parsed as any).stats)
            ? (parsed as any).stats
            : [];
          const existingStats: GameStatRow[] = existing?.stats ?? [];
          const udStats: GameStatRow[] = Array.isArray(recoveredUd?.stats) ? recoveredUd!.stats! : [];
          const udProfileStats: GameStatRow[] = Array.isArray((udProf as any)?.stats)
            ? (udProf as any).stats
            : [];
          const statsMap = new Map<string, GameStatRow>();
          for (const st of [...existingStats, ...udStats, ...udProfileStats, ...incomingStats]) {
            if (!st || !st.game_id) continue;
            const stBest = sanitizeGameBestScore(st.game_id, st.best_score);
            if ((st.best_score ?? 0) !== stBest) {
              needsCloudSanitize.add(slug);
            }
            const key = `${st.game_id}__${st.mode || "padrao"}`;
            const cur = statsMap.get(key);
            if (!cur) {
              statsMap.set(key, { ...st, best_score: stBest });
            } else {
              statsMap.set(key, {
                game_id: st.game_id,
                mode: st.mode || "padrao",
                plays: Math.max(cur.plays ?? 0, st.plays ?? 0),
                wins: Math.max(cur.wins ?? 0, st.wins ?? 0),
                flawless_wins: Math.max(cur.flawless_wins ?? 0, st.flawless_wins ?? 0),
                last_wrong: st.last_wrong ?? cur.last_wrong,
                best_score: Math.max(
                  sanitizeGameBestScore(st.game_id, cur.best_score),
                  stBest,
                ),
                best_level: Math.max(cur.best_level ?? 1, st.best_level ?? 1),
                last_played_at:
                  (st.last_played_at || "") > (cur.last_played_at || "")
                    ? st.last_played_at
                    : cur.last_played_at,
              });
            }
          }

          // Reconstruct any missing game rows discovered in PlayFab per-game leaderboards
          const lbGames = leaderboardGameScoresBySlug.get(slug);
          if (lbGames) {
            for (const [gId, rawLbScore] of lbGames.entries()) {
              const lbScore = sanitizeGameBestScore(gId, rawLbScore);
              if (lbScore <= 0) continue;
              const key = `${gId}__padrao`;
              const cur = statsMap.get(key);
              if (!cur) {
                statsMap.set(key, {
                  game_id: gId,
                  mode: "padrao",
                  plays: 1,
                  wins: lbScore >= 20 ? 1 : 0,
                  flawless_wins: 0,
                  best_score: lbScore,
                  best_level: lbScore >= 60 ? 2 : 1,
                  last_played_at: (parsed as any).activeSessionUpdatedAt || undefined,
                });
              } else {
                statsMap.set(key, {
                  ...cur,
                  plays: Math.max(1, cur.plays ?? 0),
                  wins: Math.max(cur.wins ?? 0, lbScore >= 20 ? 1 : 0),
                  best_score: Math.max(sanitizeGameBestScore(gId, cur.best_score), lbScore),
                });
              }
            }
          }

          const incomingMedalsCount = Array.isArray(parsed.unlockedMedals)
            ? parsed.unlockedMedals.length
            : 0;
          const incomingDistinct = parsed.distinctGamesPlayed ?? 0;
          const incomingLevel = parsed.level ?? 1;
          const incomingMatches = parsed.matchesPlayed ?? 0;
          const incomingCareerPoints = parsed.careerPoints ?? 0;

          const finalStats = Array.from(statsMap.values());
          const computedLastKnown = computeAccountLastKnownActivityIso(
            mergedProfile,
            finalStats,
            recoveredUd?.profileLastUpdated,
          );
          if (computedLastKnown) {
            mergedProfile.lastKnownActivityAt = computedLastKnown;
          }

          const aligned = ensurePlayerSeasonAligned(
            {
              profile: mergedProfile,
              passwordHash:
                existing?.passwordHash ||
                simpleHash(passwordFromBirthdate(mergedProfile.birthdate)),
              unlocked: existing?.unlocked || [],
              stats: finalStats,
              updatedAt: (parsed as any).updatedAt || new Date().toISOString(),
            },
            cfg,
          );

          if (
            (aligned.profile.unlockedMedals?.length ?? 0) !== incomingMedalsCount ||
            (aligned.profile.distinctGamesPlayed ?? 0) !== incomingDistinct ||
            aligned.profile.level !== incomingLevel ||
            (aligned.profile.matchesPlayed ?? 0) !== incomingMatches ||
            (aligned.stats?.length ?? 0) !== incomingStats.length ||
            (aligned.profile.careerPoints ?? 0) !== incomingCareerPoints
          ) {
            needsCloudSanitize.add(slug);
          }

          reg[slug] = aligned;
          updated = true;
        } catch {
          /* ignore JSON parse error */
        }
      }
    }

    // 2. Push any local students that are not yet in the cloud roster (skipped in lightweight read-only mode)
    const missingInCloud: Record<string, string> = {};
    if (!isLightweight) {
    for (const [slug, rawAcc] of Object.entries(reg)) {
      if (isTombstoned(slug) || isTombstoned(rawAcc.profile.id)) {
        keysToRemoveFromCloud.push(`stu_${slug}`);
        delete reg[slug];
        updated = true;
        continue;
      }
      const acc = ensurePlayerSeasonAligned(rawAcc, cfg);
      reg[slug] = acc;
      if (isSpecialAdminAccount(acc.profile)) continue;
      const key = getStudentRosterCloudKey(slug);
      if (!data || !data[key] || needsCloudSanitize.has(slug) || acc.profile.deletedAt) {
        missingInCloud[key] = buildStudentRosterCloudEntry(acc, cfg);
      }
    }
    }

    if (!isLightweight && Object.keys(missingInCloud).length > 0) {
      const writeBatches = splitRecordIntoPlayFabBatches(missingInCloud, 10);
      for (const batchData of writeBatches) {
        await callPlayFabClient(
          "UpdateSharedGroupData",
          {
            SharedGroupId: ROSTER_SHARED_GROUP_ID,
            Data: batchData,
            Permission: "Public",
          },
          ticket,
        );
      }
    }

    if (!isLightweight && keysToRemoveFromCloud.length > 0) {
      const uniqueRemoveKeys = Array.from(new Set(keysToRemoveFromCloud));
      const removeBatches = splitIntoPlayFabKeyBatches(uniqueRemoveKeys, 10);
      for (const batchKeys of removeBatches) {
        try {
          await callPlayFabClient(
            "UpdateSharedGroupData",
            {
              SharedGroupId: ROSTER_SHARED_GROUP_ID,
              KeysToRemove: batchKeys,
            },
            ticket,
          );
        } catch {
          /* ignore cloud removal error */
        }
      }
    }

    if (updated) {
      saveRegistry(reg);
      invalidatePioneersCache();
    }
    lastRosterSyncCompletedAt = Date.now();
  } catch {
    /* ignore network issues */
  }

  return getAllRegisteredPlayers();
  };

  inFlightRosterSyncPromise = run().finally(() => {
    inFlightRosterSyncPromise = null;
  });
  return inFlightRosterSyncPromise;
}

/**
 * Valida se o identificador de sessão local coincide com a sessão ativa mais recente da conta.
 * Se outro aparelho efetuou login, esta validação retornará false, disparando a desconexão automática (Modelo A).
 */
export function validateActiveSession(playerId: string, currentSessionId?: string): boolean {
  if (!playerId) return false;
  const reg = loadRegistry();
  const slug = nickSlug(playerId);
  const acc = reg[slug] || Object.values(reg).find((a) => a.profile.nickNormalized === slug);
  if (!acc || !acc.profile.activeSessionId) return true;
  const expected = acc.profile.activeSessionId;
  const activeLocal = currentSessionId ?? loadStoredSession()?.activeSessionId;
  if (!activeLocal) return true;
  return expected === activeLocal;
}

/**
 * Consulta o PlayFab (GetUserData) para verificar se outro dispositivo assumiu a sessão
 * da conta (Modelo A). Em caso de erro de rede/offline, retorna true para não desconectar
 * indevidamente por instabilidade de conexão. Contas administrativas são isentas.
 */
export async function validateActiveSessionRemote(playerId: string): Promise<boolean> {
  if (!validateActiveSession(playerId)) return false;
  if (!isPlayFabConfigured()) return true;

  const session = loadStoredSession();
  if (!session?.sessionTicket || !session?.activeSessionId) return true;

  const reg = loadRegistry();
  const slug = nickSlug(playerId);
  const acc = reg[slug] || Object.values(reg).find((a) => a.profile.nickNormalized === slug);
  if (acc && (acc.profile.isAdmin || isSpecialAdminAccount(acc.profile))) {
    return true;
  }

  try {
    const res = await callPlayFabClient<{ Data?: Record<string, { Value: string }> }>(
      "GetUserData",
      { Keys: ["PlayerProfile"] },
      session.sessionTicket,
    );
    if (res.error || !res.data?.Data?.PlayerProfile?.Value) return true;
    const remoteProfile = JSON.parse(res.data.Data.PlayerProfile.Value) as Partial<PlayerProfile>;
    if (
      remoteProfile.activeSessionId &&
      remoteProfile.activeSessionId !== session.activeSessionId
    ) {
      if (acc) {
        acc.profile.activeSessionId = remoteProfile.activeSessionId;
        acc.profile.activeSessionUpdatedAt = remoteProfile.activeSessionUpdatedAt;
        reg[acc.profile.nickNormalized] = acc;
        saveRegistry(reg);
      }
      return false;
    }
    return true;
  } catch {
    return true;
  }
}

/**
 * Reconcilia e sincroniza todas as senhas de todos os alunos registrados
 * para que correspondam rigorosamente à data de nascimento atual de seus perfis (DDMMAA).
 */
export function syncAllPasswordsWithBirthdate(): number {
  const reg = loadRegistry();
  let updatedCount = 0;
  for (const acc of Object.values(reg)) {
    if (acc.profile.birthdate && !acc.profile.isAdmin && !isSpecialAdminAccount(acc.profile)) {
      const expectedHash = simpleHash(passwordFromBirthdate(acc.profile.birthdate));
      if (acc.passwordHash !== expectedHash) {
        acc.passwordHash = expectedHash;
        acc.updatedAt = new Date().toISOString();
        updatedCount++;
      }
    }
  }
  if (updatedCount > 0) {
    saveRegistry(reg);
  invalidatePioneersCache();
  }
  return updatedCount;
}

/**
 * Sincroniza uma notificação de medalha Ouro+ com a nuvem PlayFab (SharedGroupData)
 * permitindo que o ADM receba as notificações em qualquer computador ou dispositivo.
 */
export async function pushAdminMedalNotificationToPlayFab(
  notif: AdminMedalNotification,
  sessionTicket?: string
): Promise<void> {
  if (!isPlayFabConfigured()) return;
  try {
    const rawTk = sessionTicket ?? loadStoredSession()?.sessionTicket;
    const ticket = (rawTk && !rawTk.startsWith("admin-") ? rawTk : null) ?? (await getAdminPlayFabTicket());
    if (!ticket) return;
    await callPlayFabClient(
      "UpdateSharedGroupData",
      {
        SharedGroupId: ADMIN_NOTIFICATIONS_SHARED_GROUP_ID,
        Data: {
          [`notif_${notif.id}`]: JSON.stringify(notif),
        },
        Permission: "Public",
      },
      ticket,
    );
  } catch (err) {
    console.warn("Falha ao sincronizar notificação de medalha no PlayFab:", err);
  }
}

/**
 * Consulta a nuvem PlayFab e o catálogo oficial de alunos para baixar e reconciliar
 * todas as notificações de medalhas Ouro, Platina, Diamante, Herói e Secretas conquistadas pelos alunos.
 */
export async function syncAdminMedalNotificationsFromPlayFab(
  sessionTicket?: string
): Promise<AdminMedalNotification[]> {
  const cfg = loadAdminConfig();
  const localNotifs = cfg.adminMedalNotifications ?? [];

  const map = new Map<string, AdminMedalNotification>();
  for (const n of localNotifs) {
    if (n && n.id) {
      map.set(n.id, n);
    }
  }

  // 1. Tenta baixar notificações salvas na nuvem PlayFab (SharedGroup)
  if (isPlayFabConfigured()) {
    try {
      const ticket = sessionTicket ?? (await getAdminPlayFabTicket()) ?? loadStoredSession()?.sessionTicket;
      if (ticket) {
        const res = await callPlayFabClient<{ Data?: Record<string, { Value: string; LastUpdated?: string }> }>(
          "GetSharedGroupData",
          { SharedGroupId: ADMIN_NOTIFICATIONS_SHARED_GROUP_ID },
          ticket,
        );

        if (res.data?.Data) {
          const ninetyDaysAgoMs = Date.now() - 90 * 24 * 60 * 60 * 1000;
          const activeMessageIds = new Set(
            (cfg.inboxMessages ?? []).map((m) => m.id).filter((id): id is string => Boolean(id)),
          );
          const expiredReceipts = pruneExpiredInboxReceiptsFromData(
            res.data.Data,
            activeMessageIds,
          );
          const expiredKeys: string[] = [...expiredReceipts];
          for (const [k, v] of Object.entries(res.data.Data)) {
            const lastMs = v?.LastUpdated ? Date.parse(v.LastUpdated) : NaN;
            if (!Number.isNaN(lastMs) && lastMs < ninetyDaysAgoMs && k.startsWith("notif_")) {
              expiredKeys.push(k);
            }
            if (!k.startsWith("notif_") || !v?.Value) continue;
            try {
              const parsed = JSON.parse(v.Value) as AdminMedalNotification;
              if (parsed.id && parsed.medalTitle) {
                if (!map.has(parsed.id)) {
                  map.set(parsed.id, parsed);
                } else {
                  const existing = map.get(parsed.id)!;
                  if (parsed.read) existing.read = true;
                }
              }
            } catch {
              // ignore
            }
          }
          // Poda automática em segundo plano (> 90 dias, em lotes de até 10 chaves conforme cota do PlayFab)
          if (expiredKeys.length > 0 && isAdminUnlockedSession()) {
            const batches = splitIntoPlayFabKeyBatches(expiredKeys.slice(0, 30), 10);
            void acquireCanonicalConfigWriteTicket().then(async (canonTk) => {
              if (!canonTk) return;
              for (const batch of batches) {
                await callPlayFabClient(
                  "UpdateSharedGroupData",
                  {
                    SharedGroupId: ADMIN_NOTIFICATIONS_SHARED_GROUP_ID,
                    KeysToRemove: batch,
                  },
                  canonTk,
                );
              }
            });
          }
        }
      }
    } catch (err) {
      console.warn("Falha ao sincronizar notificações de medalhas do PlayFab:", err);
    }
  }

  // 2. Reconciliação robusta com o catálogo de alunos (SEMED_STUDENT_ROSTER_V1):
  // Garante que todas as medalhas Ouro, Platina, Diamante, Herói ou Secretas conquistadas
  // por alunos reais sejam listadas na Caixa de Entrada do ADM, mesmo se o aluno tiver jogado offline
  // ou sem permissão de escrita direta no SharedGroup.
  try {
    const allPlayers = getAllRegisteredPlayers(false);
    const catalogMedals = getAllAvailableMedals(cfg.customMedals);
    const goldPlusCatalog = new Map<string, MedalDefinition>();
    for (const m of catalogMedals) {
      if (
        m.rarity === "ouro" ||
        m.rarity === "platina" ||
        m.rarity === "diamante" ||
        m.rarity === "heroi" ||
        (m.rarity as string) === "secreta" ||
        (m as any).category === "secreta"
      ) {
        goldPlusCatalog.set(m.id, m);
      }
    }

    for (const player of allPlayers) {
      if (
        isSpecialAdminAccount(player) ||
        player.isAdmin ||
        player.nick?.toUpperCase() === "JOSINEY" ||
        player.school?.toUpperCase().includes("ADMINISTRAÇÃO")
      ) {
        continue;
      }
      if (!Array.isArray(player.unlockedMedals)) continue;

      for (const um of player.unlockedMedals) {
        if (!um?.medalId) continue;
        const medalDef = goldPlusCatalog.get(um.medalId);
        if (!medalDef) continue;

        const notifId = `adm_notif_${nickSlug(player.nick || player.id)}_${medalDef.id}`;
        const existing = map.get(notifId);

        if (!existing) {
          map.set(notifId, {
            id: notifId,
            studentId: player.id,
            studentNick: player.nick,
            studentFullName: player.full_name || player.nick,
            studentSchool: player.school,
            medalId: medalDef.id,
            medalTitle: medalDef.title,
            medalRarity: medalDef.rarity,
            medalIcon: medalDef.iconName,
            unlockedAt: um.unlockedAt || new Date().toISOString(),
            read: false,
          });
        }
      }
    }
  } catch (rosterErr) {
    console.warn("Falha ao reconciliar medalhas de alunos para a caixa do ADM:", rosterErr);
  }

  // 3. Filtra rigorosamente contas de ADM para manter apenas alunos reais
  const filtered = Array.from(map.values()).filter((n) => {
    const nickUpper = (n.studentNick || "").toUpperCase();
    const schoolUpper = (n.studentSchool || "").toUpperCase();
    const fullUpper = (n.studentFullName || "").toUpperCase();
    return (
      nickUpper !== "JOSINEY" &&
      nickUpper !== "QUEMUEL" &&
      nickUpper !== "ADMIN" &&
      !schoolUpper.includes("ADMINISTRAÇÃO") &&
      !fullUpper.includes("ADMINISTRAÇÃO")
    );
  });

  const merged = filtered.sort(
    (a, b) => Date.parse(b.unlockedAt) - Date.parse(a.unlockedAt)
  ).slice(0, 200);

  cfg.adminMedalNotifications = merged;
  saveAdminConfig(cfg);
  return merged;
}

// Funções de cota e particionamento importadas e re-exportadas de ./playfab/quotas.ts

export interface InboxReadReceipt {
  messageId: string;
  studentId: string;
  studentNick?: string;
  studentSchool?: string;
  readAt: string;
}

/**
 * Publica um recibo de leitura de mensagem na nuvem PlayFab (SharedGroup público)
 * para que o painel administrativo saiba em tempo real quem já abriu cada comunicado.
 */
async function upsertNotificationSharedGroupKey(
  key: string,
  valueStr: string,
  adminTicket: string,
): Promise<void> {
  const payload = {
    SharedGroupId: ADMIN_NOTIFICATIONS_SHARED_GROUP_ID,
    Data: { [key]: valueStr },
    Permission: "Public",
  };
  const firstAttempt = await callPlayFabClient("UpdateSharedGroupData", payload, adminTicket);
  if (!firstAttempt.error) return;

  const errText = `${firstAttempt.errorCode ?? ""} ${firstAttempt.error ?? ""}`.toLowerCase();
  if (
    errText.includes("sharedgroupnotfound") ||
    errText.includes("sharedgroup") ||
    errText.includes("1175")
  ) {
    try {
      await callPlayFabClient(
        "CreateSharedGroup",
        { SharedGroupId: ADMIN_NOTIFICATIONS_SHARED_GROUP_ID },
        adminTicket,
      );
      await callPlayFabClient("UpdateSharedGroupData", payload, adminTicket);
    } catch {
      /* ignore group create retry error */
    }
  }
}

export async function pushInboxReadToPlayFab(
  messageId: string,
  player: { id: string; nick?: string; nickNormalized?: string; school?: string },
  sessionTicket?: string
): Promise<void> {
  if (!isPlayFabConfigured() || !messageId || !player) return;
  try {
    const adminTicket = (await getAdminPlayFabTicket()) ?? sessionTicket ?? loadStoredSession()?.sessionTicket;
    if (!adminTicket) return;

    const receipt: InboxReadReceipt = {
      messageId,
      studentId: player.id,
      studentNick: player.nick,
      studentSchool: player.school,
      readAt: new Date().toISOString(),
    };

    const cleanNick = (player.nick || player.id).toLowerCase().replace(/[^a-z0-9_]/g, "_");
    const cleanMsg = messageId.replace(/[^a-z0-9_]/gi, "_");
    const key = `inbox_read_${cleanNick}_${cleanMsg}`.substring(0, 100);

    try {
      await upsertNotificationSharedGroupKey(key, JSON.stringify(receipt), adminTicket);
    } catch (updateErr) {
      console.warn("Aviso ao salvar leitura no SharedGroup:", updateErr);
    }

    // Também espelha nos dados pessoais do aluno caso tenha sessão ativa
    const studentTicket = sessionTicket ?? loadStoredSession()?.sessionTicket;
    if (studentTicket && !studentTicket.startsWith("admin-")) {
      void callPlayFabClient(
        "UpdateUserData",
        {
          Data: {
            [`read_${cleanMsg}`]: receipt.readAt,
          },
          Permission: "Public",
        },
        studentTicket
      );
    }
  } catch (err) {
    console.warn("Falha ao registrar leitura no PlayFab:", err);
  }
}

export interface InboxClaimReceipt {
  messageId: string;
  studentId: string;
  studentNick?: string;
  studentSchool?: string;
  claimedAt: string;
}

/**
 * Publica um recibo de resgate de recompensa/presente na nuvem PlayFab (SharedGroup público)
 * para travar imediatamente resgates duplicados entre múltiplos dispositivos.
 */
export async function pushInboxClaimToPlayFab(
  messageId: string,
  player: { id: string; nick?: string; nickNormalized?: string; school?: string },
  sessionTicket?: string
): Promise<void> {
  if (!isPlayFabConfigured() || !messageId || !player) return;
  try {
    const adminTicket = (await getAdminPlayFabTicket()) ?? sessionTicket ?? loadStoredSession()?.sessionTicket;
    if (!adminTicket) return;

    const receipt: InboxClaimReceipt = {
      messageId,
      studentId: player.id,
      studentNick: player.nick,
      studentSchool: player.school,
      claimedAt: new Date().toISOString(),
    };

    const cleanNick = (player.nick || player.id).toLowerCase().replace(/[^a-z0-9_]/g, "_");
    const cleanMsg = messageId.replace(/[^a-z0-9_]/gi, "_");
    const key = `inbox_claim_${cleanNick}_${cleanMsg}`.substring(0, 100);

    try {
      await upsertNotificationSharedGroupKey(key, JSON.stringify(receipt), adminTicket);
    } catch (updateErr) {
      console.warn("Aviso ao salvar resgate no SharedGroup:", updateErr);
    }

    const studentTicket = sessionTicket ?? loadStoredSession()?.sessionTicket;
    if (studentTicket && !studentTicket.startsWith("admin-")) {
      void callPlayFabClient(
        "UpdateUserData",
        {
          Data: {
            [`claim_${cleanMsg}`]: receipt.claimedAt,
          },
          Permission: "Public",
        },
        studentTicket
      );
    }
  } catch (err) {
    console.warn("Falha ao registrar resgate no PlayFab:", err);
  }
}

export function hasValidCloudSessionTicket(nowMs = getAuthoritativeNow().getTime()): boolean {
  if (!isPlayFabConfigured()) return true;
  const sess = loadStoredSession();
  const ticket = sess?.sessionTicket;
  if (!ticket) return false;
  if (ticket.startsWith("admin-")) {
    return isAdminUnlockedSession();
  }
  if (
    typeof sess.ticketIssuedAt === "number" &&
    Number.isFinite(sess.ticketIssuedAt) &&
    nowMs - sess.ticketIssuedAt >= CLOUD_SESSION_TTL_MS
  ) {
    clearExpiredStoredSessionTicket(ticket);
    return false;
  }
  return true;
}

/**
 * Salva o perfil do aluno no registro local e sincroniza imediatamente com a nuvem PlayFab.
 */
export async function savePlayerProfile(
  profile: PlayerProfile,
  options?: { requireServerSync?: boolean },
): Promise<PlayerProfile> {
  const reg = loadRegistry();
  const slug = nickSlug(profile.nickNormalized || profile.nick || profile.id);
  const pId = profile.id;
  const acc =
    reg[slug] ||
    (pId ? reg[pId] : undefined) ||
    Object.values(reg).find((a) => a.profile.id === pId || a.profile.nickNormalized === slug);

  if (acc) {
    const nextAcc: StoredAccount = {
      ...acc,
      profile: { ...acc.profile, ...profile },
      updatedAt: new Date().toISOString(),
    };
    const session = loadStoredSession();
    const hasValidTicket = hasValidCloudSessionTicket();
    if (isPlayFabConfigured() && !hasValidTicket) {
      if (options?.requireServerSync) {
        throw new Error("Sua sessão expirou. Faça login novamente para resgatar esta recompensa com segurança.");
      }
      return acc.profile;
    }
    const isAdminSessionActive = isSpecialAdminAccount(nextAcc.profile) && isAdminUnlockedSession();
    if (options?.requireServerSync && isPlayFabConfigured()) {
      if (!session?.sessionTicket || (session.sessionTicket.startsWith("admin-") && !isAdminSessionActive)) {
        throw new Error("Sua sessão expirou. Faça login novamente para resgatar esta recompensa com segurança.");
      }
      await pushProfileToPlayFab(nextAcc, session.sessionTicket, { requireUserDataSync: true });
    }
    const freshReg = loadRegistry();
    freshReg[slug] = nextAcc;
    if (pId && pId !== slug && freshReg[pId]) {
      delete freshReg[pId];
    }
    saveRegistry(freshReg);
    invalidatePioneersCache();
    syncLocalBrowserFromAccount(nextAcc);
    if (!options?.requireServerSync && session?.sessionTicket && isPlayFabConfigured()) {
      await pushProfileToPlayFab(nextAcc, session.sessionTicket);
    }
    return nextAcc.profile;
  }
  return profile;
}

/**
 * Consulta a nuvem PlayFab para sincronizar todos os recibos de abertura e resgates de comunicados
 * feitos pelos alunos, integrando-os ao cache local de leituras e resgates.
 */
export async function syncInboxReadsFromPlayFab(
  sessionTicket?: string
): Promise<InboxReadReceipt[]> {
  if (!isPlayFabConfigured()) return [];
  try {
    const ticket = (await getAdminPlayFabTicket()) ?? sessionTicket ?? loadStoredSession()?.sessionTicket;
    if (!ticket) return [];

    const res = await callPlayFabClient<{ Data?: Record<string, { Value: string }> }>(
      "GetSharedGroupData",
      { SharedGroupId: ADMIN_NOTIFICATIONS_SHARED_GROUP_ID },
      ticket
    );

    if (res.data?.Data) {
      const receipts: InboxReadReceipt[] = [];
      const remoteReadsToMerge: Array<{ studentKey: string; messageId: string; readAt?: string }> = [];
      const remoteClaimsToMerge: Array<{ studentKey: string; messageId: string; claimedAt?: string }> = [];

      for (const [k, v] of Object.entries(res.data.Data)) {
        if (!v?.Value) continue;
        if (k.startsWith("inbox_read_")) {
          try {
            const parsed = JSON.parse(v.Value) as InboxReadReceipt;
            if (parsed && parsed.messageId && (parsed.studentId || parsed.studentNick)) {
              receipts.push(parsed);
              if (parsed.studentId) {
                remoteReadsToMerge.push({
                  studentKey: parsed.studentId,
                  messageId: parsed.messageId,
                  readAt: parsed.readAt,
                });
              }
              if (parsed.studentNick) {
                remoteReadsToMerge.push({
                  studentKey: parsed.studentNick,
                  messageId: parsed.messageId,
                  readAt: parsed.readAt,
                });
              }
            }
          } catch {
            /* ignore */
          }
        } else if (k.startsWith("inbox_claim_")) {
          try {
            const parsed = JSON.parse(v.Value) as InboxClaimReceipt;
            if (parsed && parsed.messageId && (parsed.studentId || parsed.studentNick)) {
              if (parsed.studentId) {
                remoteClaimsToMerge.push({
                  studentKey: parsed.studentId,
                  messageId: parsed.messageId,
                  claimedAt: parsed.claimedAt,
                });
              }
              if (parsed.studentNick) {
                remoteClaimsToMerge.push({
                  studentKey: parsed.studentNick,
                  messageId: parsed.messageId,
                  claimedAt: parsed.claimedAt,
                });
              }
            }
          } catch {
            /* ignore */
          }
        }
      }

      if (remoteReadsToMerge.length > 0) {
        mergeStudentReads(remoteReadsToMerge);
      }
      if (remoteClaimsToMerge.length > 0) {
        mergeStudentClaims(remoteClaimsToMerge);
      }

      return receipts;
    }
  } catch (err) {
    console.warn("Falha ao sincronizar leituras/resgates do PlayFab:", err);
  }
  return [];
}

/**
 * Allows the Administrator to update student profile data (Birthdate, School, Turma, Full Name)
 * directly from the Admin Panel or Inspect Modal, immediately syncing to local storage and PlayFab cloud.
 */
export async function updateStudentProfileByAdmin(args: {
  playerId: string;
  birthdate?: string;
  school?: string;
  turma?: string | null;
  grade?: string | null;
  fullName?: string;
  ageStage?: AgeStageId;
}): Promise<PlayerProfile | null> {
  const reg = loadRegistry();
  const slug = nickSlug(args.playerId);
  const accEntry = Object.entries(reg).find(
    ([k, acc]) =>
      k === slug ||
      acc.profile.id === args.playerId ||
      acc.profile.nickNormalized === slug ||
      acc.profile.nick.toLowerCase() === args.playerId.toLowerCase(),
  );

  let acc = accEntry ? accEntry[1] : null;

  if (!acc) {
    const all = getAllRegisteredPlayers();
    const found = all.find(
      (p) =>
        p.id === args.playerId ||
        p.nickNormalized === slug ||
        p.nick.toLowerCase() === args.playerId.toLowerCase(),
    );
    if (!found) return null;
    acc = {
      profile: { ...found },
      passwordHash: "",
      unlocked: [],
      stats: [],
      updatedAt: new Date().toISOString(),
    };
  }

  if (args.ageStage) {
    acc.profile.ageStage = args.ageStage;
    acc.profile.birthdate = "";
  } else if (args.birthdate) {
    acc.profile.ageStage = stageForProfile({
      school: args.school ?? acc.profile.school,
      birthdate: args.birthdate,
      grade: acc.profile.grade,
    }).id;
    acc.profile.birthdate = "";
  }
  if (args.school !== undefined) {
    acc.profile.school = args.school;
  }

  // Validate stage restrictions
  const resolvedStageId = stageForProfile(acc.profile).id;
  if (resolvedStageId === "etapa_3") {
    if (isOfficialSemedSchool(acc.profile.school)) {
      acc.profile.school = "Nenhuma";
    }
    acc.profile.turma = null;
    acc.profile.grade = null;
  } else if (resolvedStageId === "etapa_2") {
    if (is5thGradeSchool(acc.profile.school)) {
      acc.profile.school = "Nenhuma";
      acc.profile.turma = null;
      acc.profile.grade = null;
    }
  }

  if (args.turma !== undefined) {
    acc.profile.turma = acc.profile.school === "Nenhuma" || acc.profile.school === "Outro" ? null : args.turma;
  }
  if (acc.profile.school === "Nenhuma" || acc.profile.school === "Outro") {
    acc.profile.grade = null;
  } else if (is5thGradeSchool(acc.profile.school)) {
    acc.profile.grade = "5º ano";
  } else if (args.grade !== undefined) {
    acc.profile.grade = args.grade;
  }
  if (args.fullName) {
    acc.profile.full_name = abbreviateStudentName(args.fullName);
  }

  acc.updatedAt = new Date().toISOString();
  reg[acc.profile.nickNormalized] = acc;
  saveRegistry(reg);
  invalidatePioneersCache();

  // Sync to PlayFab SharedGroupData
  try {
    const ticket = await getAdminPlayFabTicket();
    if (ticket && isPlayFabConfigured()) {
      await callPlayFabClient(
        "UpdateSharedGroupData",
        {
          SharedGroupId: ROSTER_SHARED_GROUP_ID,
          Data: {
            [getStudentRosterCloudKey(acc.profile)]: JSON.stringify({
              ...acc.profile,
              stats: acc.stats ?? acc.profile.stats ?? [],
              updatedAt: acc.updatedAt,
            }),
          },
          Permission: "Public",
        },
        ticket,
      );
    }
  } catch (err) {
    console.warn("Failed to sync updated student to PlayFab:", err);
  }

  return acc.profile;
}

export async function playfabUnlockGames(games: GameId[]): Promise<GameId[]> {
  const session = loadStoredSession();
  if (!session) return [];
  if (isPlayFabConfigured() && !hasValidCloudSessionTicket()) return [];
  const reg = loadRegistry();
  const acc = reg[session.playerId];
  if (!acc) return [];

  acc.unlocked = [...new Set([...acc.unlocked, ...games])];
  acc.updatedAt = new Date().toISOString();
  reg[session.playerId] = acc;
  saveRegistry(reg);
  invalidatePioneersCache();
  saveUnlocked(acc.unlocked);

  await pushProfileToPlayFab(acc, session.sessionTicket);
  return acc.unlocked;
}

export async function playfabRecordMatch(args: {
  gameId: GameId;
  mode?: string;
  won?: boolean;
  isTeam?: boolean;
  score: number;
  level: number;
  correct: number;
  wrong?: number;
  tournamentPoints?: number;
  tournamentRankId?: string;
  isDraw?: boolean;
  opponentSchool?: string;
  brokeStageRecord?: boolean;
}): Promise<StoredAccount | null> {
  const cfg = checkAndApplyScheduledReset();
  const session = loadStoredSession();
  if (!session) return null;
  if (isPlayFabConfigured() && !hasValidCloudSessionTicket()) return null;
  const reg = loadRegistry();
  const acc = reg[session.playerId];
  if (!acc) return null;

  ensurePlayerSeasonAligned(acc, cfg);

  const safeScore = Math.max(0, args.score);
  const safeLevel = Math.max(1, args.level);
  const mode = args.mode ?? "padrao";
  const wrong = args.wrong ?? 0;
  const won = typeof args.won === "boolean" ? args.won : isMatchVictory(safeScore, args.correct, wrong);
  const flawless = isFlawlessMatch({
    score: safeScore,
    correct: args.correct,
    wrong,
    mode,
  });
  const rawEarnedXp = xpFromMatch(safeScore, args.correct, wrong, safeLevel);
  const authoritativeNow = getAuthoritativeNow();
  const todayKey = getAuthoritativeDateKey(authoritativeNow);
  const currentWeekKey = getCurrentWeekKey(authoritativeNow);

  const prevTournamentPoints = acc.profile.tournamentPoints ?? 0;
  const prevTournamentRankId = acc.profile.tournamentRankId;

  // Persiste pontos e patente do torneio semanal ranqueado no perfil do PlayFab
  if (typeof args.tournamentPoints === "number") {
    acc.profile.tournamentPoints = Math.max(0, Math.floor(args.tournamentPoints));
    acc.profile.bestTournamentPoints = Math.max(
      acc.profile.bestTournamentPoints ?? 0,
      acc.profile.tournamentPoints,
    );
  }
  if (args.tournamentRankId) {
    acc.profile.tournamentRankId = args.tournamentRankId;
  }
  if (mode === "torneio_semanal" || typeof args.tournamentPoints === "number") {
    acc.profile.tournamentWeekKey = currentWeekKey;
  }

  // Update consecutive daily activity streak and activeDates
  const activeDatesSet = new Set<string>(
    Array.isArray(acc.profile.activeDates) ? acc.profile.activeDates : [],
  );
  if (acc.profile.lastActiveDate) {
    activeDatesSet.add(acc.profile.lastActiveDate);
  }
  activeDatesSet.add(todayKey);
  acc.profile.activeDates = Array.from(activeDatesSet).sort();
  acc.profile.lastActiveDate = todayKey;

  // Ofensiva ativa real (regride corretamente quando houve dias sem acesso)
  acc.profile.streakDays = Math.max(1, getCurrentActiveStreakDays(acc.profile, todayKey));

  const eventBonuses = getActiveEventBonuses(
    args.gameId,
    cfg.dailyXpCap,
    20,
    undefined,
    authoritativeNow,
    undefined,
    mode === "torneio_semanal",
    mode === "x1_online",
  );
  const pointsMultiplier = eventBonuses.pointsMultiplier ?? 1;
  const hasRealParticipation = args.correct + wrong >= 1 || safeScore > 0;

  let earnedXp = 0;
  if (mode === "x1_online") {
    // Dedicated +100 XP/day extra cap for Arena X1 (unlimited matches per day)
    acc.profile.x1Matches = (acc.profile.x1Matches ?? 0) + 1;
    if (won) {
      acc.profile.x1Wins = (acc.profile.x1Wins ?? 0) + 1;
      const nextStreak = (acc.profile.x1WinStreak ?? 0) + 1;
      acc.profile.x1WinStreak = nextStreak;
      acc.profile.x1BestWinStreak = Math.max(acc.profile.x1BestWinStreak ?? 0, nextStreak);

      // Verifica medalhas secretas de virada após 3 ou 5 derrotas seguidas no X1
      const prevLosses = acc.profile.x1LossStreak ?? 0;
      if (prevLosses >= 3) acc.profile.x1Comeback3Unlocked = true;
      if (prevLosses >= 5) acc.profile.x1Comeback5Unlocked = true;
      acc.profile.x1LossStreak = 0;

      // Vitórias contra mesma escola vs outra escola
      const mySchool = (acc.profile.school ?? "").trim().toLowerCase();
      const oppSchool = (args.opponentSchool ?? "").trim().toLowerCase();
      if (mySchool && oppSchool) {
        if (mySchool === oppSchool) {
          acc.profile.x1SameSchoolWins = (acc.profile.x1SameSchoolWins ?? 0) + 1;
        } else {
          acc.profile.x1OtherSchoolWins = (acc.profile.x1OtherSchoolWins ?? 0) + 1;
        }
      }

      if (acc.profile.weeklyX1WeekKey !== currentWeekKey) {
        acc.profile.weeklyX1Wins = 1;
        acc.profile.weeklyX1WeekKey = currentWeekKey;
      } else {
        acc.profile.weeklyX1Wins = (acc.profile.weeklyX1Wins ?? 0) + 1;
      }
    } else if (args.isDraw) {
      acc.profile.x1Draws = (acc.profile.x1Draws ?? 0) + 1;
      acc.profile.x1WinStreak = 0;
      acc.profile.x1LossStreak = 0;
    } else {
      acc.profile.x1Losses = (acc.profile.x1Losses ?? 0) + 1;
      acc.profile.x1WinStreak = 0;
      acc.profile.x1LossStreak = (acc.profile.x1LossStreak ?? 0) + 1;
    }
    const x1CapRes = applyDailyXpCap({
      rawEarnedXp: won ? 25 : 10,
      currentDailyXp: acc.profile.dailyX1Xp ?? 0,
      lastDateKey: acc.profile.dailyXpDate,
      todayKey,
      dailyCap: X1_DAILY_EXTRA_XP_CAP,
    });
    earnedXp = x1CapRes.grantedXp;
    acc.profile.dailyX1Xp = x1CapRes.newDailyXp;
    acc.profile.dailyXpDate = todayKey;
  } else if (mode === "torneio_semanal") {
    // Dedicated +100 XP/day extra cap for Weekly Ranked Tournament (resets properly on day change; blocks AFK 0-effort)
    const usedEntries =
      acc.profile.dailyXpDate === todayKey ? Math.max(0, acc.profile.dailyTournamentEntries ?? 0) : 0;
    if (hasRealParticipation && usedEntries < TOURNAMENT_DAILY_ENTRIES_LIMIT) {
      acc.profile.dailyTournamentEntries = usedEntries + 1;
      const tourCapRes = applyDailyXpCap({
        rawEarnedXp: TOURNAMENT_XP_PER_ENTRY,
        currentDailyXp: acc.profile.dailyTournamentXp ?? 0,
        lastDateKey: acc.profile.dailyXpDate,
        todayKey,
        dailyCap: TOURNAMENT_DAILY_EXTRA_XP_CAP,
      });
      earnedXp = tourCapRes.grantedXp;
      acc.profile.dailyTournamentXp = tourCapRes.newDailyXp;
      acc.profile.dailyXpDate = todayKey;
    } else {
      earnedXp = 0;
    }
  } else {
    // Normal match XP: default capped at 20 XP per match (can be raised by special event matchXpCap)
    const bonuses = getActiveEventBonuses(args.gameId, cfg.dailyXpCap, 20, undefined, authoritativeNow);
    const effectiveMatchCap = bonuses.matchXpCap > 20
      ? bonuses.matchXpCap
      : Math.round(20 * bonuses.multiplier);
    const multipliedRawXp = Math.round(rawEarnedXp * bonuses.multiplier);
    let cappedMatchXp = Math.min(multipliedRawXp, effectiveMatchCap);

    // Quando em equipes (disputas em grupo), o XP ganho é reduzido em 4X (ex: 20 XP vira 5 XP)
    const isTeamMode = Boolean(args.isTeam || mode === "equipes");
    if (isTeamMode) {
      cappedMatchXp = adjustXpForGameMode(cappedMatchXp, true);
    }

    const effectiveDailyCap = bonuses.dailyXpCap;
    const wasAlreadyAtDailyCap =
      acc.profile.dailyXpDate === todayKey && (acc.profile.dailyXp ?? 0) >= effectiveDailyCap;

    const dailyCapResult = applyDailyXpCap({
      rawEarnedXp: cappedMatchXp,
      currentDailyXp: acc.profile.dailyXp ?? 0,
      lastDateKey: acc.profile.dailyXpDate,
      todayKey,
      dailyCap: effectiveDailyCap,
    });
    earnedXp = dailyCapResult.grantedXp;
    acc.profile.dailyXp = dailyCapResult.newDailyXp;
    acc.profile.dailyXpDate = dailyCapResult.dateKey;

    // Reseta partidas pós-cap se mudou o dia
    if (acc.profile.dailyPostCapDate !== todayKey) {
      acc.profile.dailyPostCapMatches = 0;
      acc.profile.dailyPostCapDate = todayKey;
    }

    // Se a partida foi jogada após o limite de XP diário já ter sido alcançado, incrementa o contador diário
    if (wasAlreadyAtDailyCap) {
      acc.profile.dailyPostCapMatches = (acc.profile.dailyPostCapMatches ?? 0) + 1;
    }
  }

  const existingIdx = acc.stats.findIndex(
    (s) => s.game_id === args.gameId && s.mode === mode,
  );

  const nowIso = new Date().toISOString();
  if (existingIdx >= 0) {
    const cur = acc.stats[existingIdx];
    const prevFlawless =
      cur.plays === 1 && (cur.last_wrong ?? 0) > 0 ? 0 : (cur.flawless_wins ?? 0);

    // Concede pontos por bater o próprio recorde pessoal em qualquer jogo
    if (safeScore > (cur.best_score ?? 0) && (cur.best_score ?? 0) > 0) {
      awardCareerPoints(acc.profile, RECORD_PERSONAL_POINTS, "Novo Recorde Pessoal", pointsMultiplier);
    }

    acc.stats[existingIdx] = {
      ...cur,
      plays: cur.plays + 1,
      wins: (cur.wins ?? 0) + (won ? 1 : 0),
      flawless_wins: prevFlawless + (flawless ? 1 : 0),
      last_wrong: wrong,
      best_score: Math.max(cur.best_score, safeScore),
      best_level: Math.max(cur.best_level, safeLevel),
      last_played_at: nowIso,
    };
  } else {
    acc.stats.push({
      game_id: args.gameId,
      mode,
      plays: 1,
      wins: won ? 1 : 0,
      flawless_wins: flawless ? 1 : 0,
      last_wrong: wrong,
      best_score: safeScore,
      best_level: safeLevel,
      last_played_at: nowIso,
    });
  }

  // Pontuação de Carreira: inicialização, primeiro jogo do dia, precisão e vitórias
  ensurePlayerCareerPointsInitialized(acc.profile);
  if (hasRealParticipation) {
    checkAndApplyFirstGameOfDayPoints(acc.profile, authoritativeNow, pointsMultiplier);
  }

  // Atualiza progresso real das Missões Diárias e Semanais (travando nível inicial e jogo pessoal no ciclo)
  const existingTodayDm =
    acc.profile.dailyMissionProgress?.dateKey === todayKey
      ? acc.profile.dailyMissionProgress
      : null;
  const preMatchTodayPlays: Record<string, number> = {
    ...(existingTodayDm?.playsByGame ?? {}),
    ...(hasRealParticipation
      ? { [args.gameId]: (existingTodayDm?.playsByGame?.[args.gameId] ?? 0) + 1 }
      : {}),
  };
  const resolvedPersonalGameId =
    existingTodayDm?.personalizedGameId ??
    pickLeastPlayedGameForPlayer({
      playerId: acc.profile.id || acc.profile.nick || "guest",
      level: existingTodayDm?.lockedLevel ?? acc.profile.level ?? 1,
      isAdmin: Boolean(acc.profile.isAdmin),
      stats: acc.stats,
      adminConfig: cfg,
      dateKey: todayKey,
      todayPlaysByGame: preMatchTodayPlays,
    }).gameId;

  acc.profile.dailyMissionProgress = recordMatchIntoDailyMissions(
    acc.profile.dailyMissionProgress,
    {
      gameId: args.gameId,
      won,
      flawless,
      mode,
      dateKey: todayKey,
      playerLevel: acc.profile.level,
      personalizedGameId: resolvedPersonalGameId,
      hasRealParticipation,
    },
  );
  acc.profile.weeklyMissionProgress = recordMatchIntoWeeklyMissions(
    acc.profile.weeklyMissionProgress,
    {
      gameId: args.gameId,
      earnedXp,
      mode,
      playerLevel: acc.profile.level,
      tournamentPointsBefore: prevTournamentPoints,
      tournamentRankIdBefore: prevTournamentRankId,
      tournamentPointsAfter: acc.profile.tournamentPoints ?? prevTournamentPoints,
      tournamentRankIdAfter: acc.profile.tournamentRankId ?? prevTournamentRankId,
      now: authoritativeNow,
      weekKey: currentWeekKey,
      hasRealParticipation,
    },
  );

  if (flawless) {
    awardCareerPoints(acc.profile, FLAWLESS_MATCH_POINTS, "Partida Perfeita", pointsMultiplier);
  }
  if (mode === "x1_online" && won) {
    awardCareerPoints(acc.profile, X1_WIN_POINTS, "Vitória no Desafio X1", pointsMultiplier);
  }
  if (mode === "torneio_semanal" && won) {
    awardCareerPoints(acc.profile, RANKED_WIN_POINTS, "Vitória na Ranqueada", pointsMultiplier);
  }
  if (args.tournamentRankId) {
    checkTournamentTierPromotion(args.tournamentRankId, acc.profile, pointsMultiplier);
  }
  if (args.brokeStageRecord) {
    awardCareerPoints(
      acc.profile,
      RECORD_STAGE_MAX_POINTS,
      "Novo Recorde da Escola/Etapa",
      pointsMultiplier,
      { source: "recorde" },
    );
  }

  const nextXp = acc.profile.xp + earnedXp;
  const nextSeasonXp = (acc.profile.seasonXp ?? 0) + earnedXp;
  const isX1Match = mode === "x1_online";
  const nextWins = isX1Match ? (acc.profile.wins ?? 0) : (acc.profile.wins ?? 0) + (won ? 1 : 0);
  const nextMatches = isX1Match ? (acc.profile.matchesPlayed ?? 0) : (acc.profile.matchesPlayed ?? 0) + 1;
  const distinctGames = getDistinctGamesPlayed(
    acc.profile,
    acc.stats,
    {
      gameId: args.gameId,
      score: safeScore,
      level: safeLevel,
      correct: args.correct,
      wrong,
      mode,
    },
    cfg.enabledGames,
  );

  acc.profile.xp = nextXp;
  acc.profile.seasonXp = nextSeasonXp;
  acc.profile.wins = nextWins;
  acc.profile.matchesPlayed = nextMatches;
  acc.profile.totalMatches = nextMatches;
  acc.profile.distinctGamesPlayed = distinctGames;

  const maxAvailableGames = Math.max(1, getEnabledGameIdsSet(cfg.enabledGames).size);
  const stageRes = advanceLevelStageOnMatch({
    currentLevel: acc.profile.level,
    stageProgress: acc.profile.levelStageProgress,
    newXp: nextXp,
    lifetimeMatches: nextMatches,
    lifetimeWins: nextWins,
    gameId: args.gameId,
    won,
    isGameEnabled: cfg.enabledGames[args.gameId] !== false,
    maxAvailableGames,
  });
  acc.profile.level = stageRes.level;
  acc.profile.levelStageProgress = stageRes.stageProgress;
  checkLevelPromotionPoints(
    acc.profile.level,
    acc.profile,
    pointsMultiplier,
    cfg.coinRewardsConfig?.levelCoinStep ?? 10,
  );

  // Recarrega estamina da Masmorra com base nas partidas concluídas nos jogos da plataforma
  if (
    acc.profile.dungeonState &&
    acc.profile.dungeonState.stamina.current < acc.profile.dungeonState.stamina.max
  ) {
    acc.profile.dungeonState = recordExternalMatchForDungeonStamina(
      acc.profile.dungeonState,
      args.gameId,
      todayKey,
    ).state;
  }

  if (earnedXp > 0) {
    try {
      const gName = GAME_NAMES[args.gameId] || args.gameId;
      const src = mode === "torneio_semanal" ? "torneio_semanal" : mode === "x1_online" ? "arena_x1" : "partida";
      recordScoreLedgerEntry({
        playerId: acc.profile.id || acc.profile.nick,
        playerNick: acc.profile.nick,
        type: "xp",
        source: src,
        amount: earnedXp,
        balanceAfter: nextXp,
        reason: `Partida ${won ? "Vencida" : "Concluída"} (${gName})`,
        metadata: { gameId: args.gameId, mode, score: safeScore, level: safeLevel },
      });
    } catch {
      /* ignore */
    }
  }

  acc.profile.badges = computeBadges({
    existing: acc.profile.badges,
    xp: nextXp,
    wins: nextWins,
    matchesPlayed: nextMatches,
    distinctGamesPlayed: distinctGames,
    lastMatchScore: safeScore,
  });

  const allMedals = getAllAvailableMedals(cfg.customMedals);

  // Atualiza progresso dos eventos ativos para obtenção de medalhas especiais de evento (usando horário autoritativo)
  const nowObj = authoritativeNow;
  const allActiveEvents = [
    ...getActiveSpecialEvents(cfg.specialEvents ?? loadSpecialEvents(), nowObj),
    ...getActiveRecurringEvents(cfg.recurringEvents ?? loadRecurringEvents(), nowObj),
  ];

  // Identifica eventos explicitamente voltados ao Modo X1 (escopo "modo_x1" ou medalha com requisito "event_x1_wins")
  const x1EventIds = new Set<string>();
  for (const ev of allActiveEvents) {
    if (ev.scope === "modo_x1") {
      x1EventIds.add(ev.id);
    }
  }
  for (const m of allMedals) {
    if (m.eventId && m.eventRequirement?.type === "event_x1_wins") {
      x1EventIds.add(m.eventId);
    }
  }

  if (allActiveEvents.length > 0) {
    if (!acc.profile.eventProgress) {
      acc.profile.eventProgress = {};
    }
    for (const ev of allActiveEvents) {
      // No Modo X1, apenas eventos explicitamente voltados ao X1 podem receber progresso
      if (mode === "x1_online" && !x1EventIds.has(ev.id)) {
        continue;
      }

      const cycleKey = getEventCycleKey(ev, nowObj);
      let evProg = acc.profile.eventProgress[ev.id];
      if (!evProg || evProg.cycleKey !== cycleKey) {
        evProg = {
          cycleKey,
          matchesCount: 0,
          matchesByGame: {},
          xpEarned: 0,
          xpByGame: {},
          bestScoreByGame: {},
          bestLevelByGame: {},
          flawlessCount: 0,
          x1Wins: 0,
          maxCombo: 0,
          dailyCapDaysCount: 0,
          teamMatchesCount: 0,
          distinctGamesPlayed: [],
        };
        acc.profile.eventProgress[ev.id] = evProg;
      }

      const inScope =
        mode === "x1_online"
          ? x1EventIds.has(ev.id)
          : ev.scope === "todos" ||
            (ev.scope === "modo_ranqueado" && mode === "torneio_semanal") ||
            (ev.scope !== "modo_ranqueado" && ev.scope !== "modo_x1" && ev.scope === args.gameId);
      if (inScope && hasRealParticipation) {
        evProg.matchesCount = (evProg.matchesCount ?? 0) + 1;
        if (won) {
          evProg.winsCount = (evProg.winsCount ?? 0) + 1;
        }
        if (mode === "torneio_semanal") {
          evProg.rankedMatchesCount = (evProg.rankedMatchesCount ?? 0) + 1;
        }
        evProg.matchesByGame = evProg.matchesByGame ?? {};
        evProg.matchesByGame[args.gameId] = (evProg.matchesByGame[args.gameId] ?? 0) + 1;
        evProg.xpEarned = (evProg.xpEarned ?? 0) + earnedXp;
        evProg.xpByGame = evProg.xpByGame ?? {};
        evProg.xpByGame[args.gameId] = (evProg.xpByGame[args.gameId] ?? 0) + earnedXp;

        evProg.bestScoreByGame = evProg.bestScoreByGame ?? {};
        evProg.bestScoreByGame[args.gameId] = Math.max(evProg.bestScoreByGame[args.gameId] ?? 0, safeScore);

        evProg.bestLevelByGame = evProg.bestLevelByGame ?? {};
        evProg.bestLevelByGame[args.gameId] = Math.max(evProg.bestLevelByGame[args.gameId] ?? 1, safeLevel);

        if (flawless && mode !== "x1_online") {
          evProg.flawlessCount = (evProg.flawlessCount ?? 0) + 1;
          evProg.flawlessByGame = evProg.flawlessByGame ?? {};
          evProg.flawlessByGame[args.gameId] = (evProg.flawlessByGame[args.gameId] ?? 0) + 1;
        }
        if (mode === "x1_online" && won) {
          evProg.x1Wins = (evProg.x1Wins ?? 0) + 1;
        }
        if (args.correct > 0) {
          evProg.maxCombo = Math.max(evProg.maxCombo ?? 0, args.correct);
        }
        if (args.isTeam || mode === "equipes") {
          evProg.teamMatchesCount = (evProg.teamMatchesCount ?? 0) + 1;
        }
        if (!evProg.distinctGamesPlayed) {
          evProg.distinctGamesPlayed = [];
        }
        if (mode !== "x1_online" && !evProg.distinctGamesPlayed.includes(args.gameId)) {
          evProg.distinctGamesPlayed.push(args.gameId);
        }

        // Entrega automática de recompensas de evento ao Correio (idempotente para todos os alunos)
        const evWithRewards = ev as typeof ev & {
          rewardObjective?: import("./custom-events.ts").EventObjectiveConfig;
          rewards?: import("./custom-events.ts").EventRewardConfig[];
          isRecurring?: boolean;
        };
        if (
          evWithRewards.rewardObjective &&
          Array.isArray(evWithRewards.rewards) &&
          evWithRewards.rewards.length > 0
        ) {
          const isRec = Boolean(evWithRewards.isRecurring || !("startsAt" in evWithRewards));
          const actKey = getEventActivationKey(evWithRewards, isRec, nowObj);
          const alreadyClaimed = acc.profile.claimedEventRewardKeys?.includes(actKey);
          if (
            !alreadyClaimed &&
            checkEventObjectiveMet(evWithRewards.rewardObjective, {
              matches: evProg.matchesCount,
              rankedMatches: evProg.rankedMatchesCount ?? 0,
              wins: evProg.winsCount ?? 0,
              flawlessMatches: evProg.flawlessCount,
              xp: evProg.xpEarned,
              distinctGames: evProg.distinctGamesPlayed,
              matchesByGame: evProg.matchesByGame,
            })
          ) {
            acc.profile.claimedEventRewardKeys = [
              ...(acc.profile.claimedEventRewardKeys ?? []),
              actKey,
            ];
            try {
              const mailRewards = evWithRewards.rewards.map((r) => {
                if (r.type === "coins") {
                  return {
                    type: "coins" as const,
                    pointsAmount: Math.max(1, Math.floor(r.amount || 10)),
                    isSecret: false,
                  };
                }
                if (r.type === "xp") {
                  return {
                    type: "xp" as const,
                    pointsAmount: Math.max(1, Math.floor(r.amount || 20)),
                    isSecret: false,
                  };
                }
                return {
                  type: "future_item" as const,
                  itemData: {
                    itemCategory: r.itemCategory ?? "chest",
                    itemId: r.itemId ?? "",
                    itemName: r.itemName ?? "Item do Evento",
                    quantity: r.quantity ?? 1,
                    cosmeticKind: r.cosmeticKind,
                  },
                  isSecret: false,
                };
              });
              const deterministicEventMsgId = `ev_rew_${actKey}_${nickSlug(acc.profile.nick || acc.profile.id)}`;
              sendAdminBroadcastMessage({
                id: deterministicEventMsgId,
                mode: "students",
                targetStudentIds: [acc.profile.id],
                title: `🎁 Recompensa do Evento: ${ev.title}`,
                body: `Parabéns! Você cumpriu o objetivo do evento "${ev.title}" e recebeu sua recompensa especial no Correio.`,
                rewards: mailRewards,
              });
            } catch {
              /* ignore event mail error */
            }
          }
        }
      }

      // Verifica meta de bater o limite diário de XP (apenas fora do Modo X1)
      if (mode !== "x1_online") {
        const currentDailyXp = acc.profile.dailyXp ?? 0;
        const effectiveCap = cfg.dailyXpCap ?? 1000;
        if (currentDailyXp >= effectiveCap && evProg.lastDailyCapDate !== todayKey) {
          evProg.lastDailyCapDate = todayKey;
          evProg.dailyCapDaysCount = (evProg.dailyCapDaysCount ?? 0) + 1;
        }
      }
    }
  }

  // Atualiza o progresso da temporada atual dentro de `seasonMedalBaseline` (quando o aluno já passou por um reset anual)
  if (acc.profile.seasonMedalBaseline && mode !== "x1_online") {
    const bl = acc.profile.seasonMedalBaseline;
    const gId = args.gameId;
    if (!bl.seasonPlayedGames.includes(gId)) {
      bl.seasonPlayedGames = [...bl.seasonPlayedGames, gId];
    }
    const prevBestLvl = bl.seasonBestLevelByGame?.[gId] ?? 0;
    const matchLevel = args.level ?? 1;
    if (matchLevel > prevBestLvl) {
      bl.seasonBestLevelByGame = { ...(bl.seasonBestLevelByGame ?? {}), [gId]: matchLevel };
    }
    const prevBestScore = bl.seasonBestScoreByGame?.[gId] ?? 0;
    const matchScore = args.score ?? 0;
    if (matchScore > prevBestScore) {
      bl.seasonBestScoreByGame = { ...(bl.seasonBestScoreByGame ?? {}), [gId]: matchScore };
    }
    if (
      (args.wrong ?? 0) === 0 &&
      isFlawlessMatch(
        {
          score: matchScore,
          correct: args.correct ?? 0,
          wrong: args.wrong ?? 0,
          mode,
        },
        1,
      ) &&
      !bl.seasonFlawlessGames.includes(gId)
    ) {
      bl.seasonFlawlessGames = [...bl.seasonFlawlessGames, gId];
    }
  }

  // Evaluate new medals at the end of the match using the exact final wrong/correct/score counts
  // No Modo X1, avalia exclusivamente medalhas voltadas ao X1 (nativas do X1 ou eventos X1)
  const medalsForMode =
    mode === "x1_online"
      ? allMedals.filter((m) => isX1ExclusiveMedal(m, x1EventIds))
      : allMedals;
  const newlyAwarded = evaluatePlayerMedals(
    {
      profile: acc.profile,
      stats: acc.stats,
      lastMatch: {
        gameId: args.gameId,
        score: safeScore,
        level: safeLevel,
        correct: args.correct,
        wrong,
        mode,
      },
      todayXpEarned: acc.profile.dailyXp,
      streakDays: acc.profile.streakDays,
      weeklyX1Wins: acc.profile.weeklyX1Wins,
      enabledGames: cfg.enabledGames,
      adminOnlyGames: cfg.adminOnlyGames,
      x1EventIds,
    },
    medalsForMode,
  );

  if (newlyAwarded.length > 0) {
    const currentUnlocked = acc.profile.unlockedMedals ?? [];
    let medalsBonusXp = 0;
    for (const m of newlyAwarded) {
      currentUnlocked.push({ medalId: m.id, unlockedAt: nowIso });
      medalsBonusXp += MEDAL_XP_REWARDS[m.rarity] ?? 10;
      const ptsReward = MEDAL_POINTS_REWARDS[m.rarity] ?? 20;
      awardCareerPoints(acc.profile, ptsReward, m.title, pointsMultiplier);
      const coinsReward =
        cfg.coinRewardsConfig?.medalCoinsByRarity?.[m.rarity] ??
        MEDAL_COINS_REWARDS[m.rarity] ??
        5;
      awardCoins(acc.profile, coinsReward, `Medalha: ${m.title}`, "medalha");
      acc.profile.coinRewardedMedalIds = {
        ...(acc.profile.coinRewardedMedalIds ?? {}),
        [m.id]: Math.max(1, (acc.profile.coinRewardedMedalIds?.[m.id] ?? 0) + 1),
      };
      try {
        recordScoreLedgerEntry({
          playerId: acc.profile.id,
          playerNick: acc.profile.nick,
          type: "medal",
          source: "medalha",
          amount: 1,
          reason: `Medalha Conquistada: ${m.title}`,
          metadata: { medalId: m.id, medalTitle: m.title },
        });
      } catch {
        /* ignore */
      }
    }
    acc.profile.unlockedMedals = currentUnlocked;

    // Grant instant bonus XP for unlocked medals (Bronze: 10, Prata: 20, Ouro: 30, etc.)
    if (medalsBonusXp > 0) {
      acc.profile.xp += medalsBonusXp;
      acc.profile.seasonXp = (acc.profile.seasonXp ?? 0) + medalsBonusXp;
      try {
        recordScoreLedgerEntry({
          playerId: acc.profile.id,
          playerNick: acc.profile.nick,
          type: "xp",
          source: "medalha",
          amount: medalsBonusXp,
          balanceAfter: acc.profile.xp,
          reason: "Bônus de XP por Medalhas Conquistadas",
        });
      } catch {
        /* ignore */
      }
      const syncedAfterBonus = syncLevelStageProgress({
        xp: acc.profile.xp,
        lifetimeMatches: acc.profile.matchesPlayed,
        lifetimeWins: acc.profile.wins,
        lifetimeDistinctGames: acc.profile.distinctGamesPlayed ?? 1,
        currentLevel: acc.profile.level,
        existingStage: acc.profile.levelStageProgress,
        maxAvailableGames,
      });
      acc.profile.level = syncedAfterBonus.level;
      acc.profile.levelStageProgress = syncedAfterBonus.stageProgress;
      checkLevelPromotionPoints(
    acc.profile.level,
    acc.profile,
    pointsMultiplier,
    cfg.coinRewardsConfig?.levelCoinStep ?? 10,
  );

      // Re-evaluate in case the bonus XP or newly added medals unlocked a level/meta medal
      const secondaryAwarded = evaluatePlayerMedals(
        {
          profile: acc.profile,
          stats: acc.stats,
          todayXpEarned: acc.profile.dailyXp,
          streakDays: acc.profile.streakDays,
          weeklyX1Wins: acc.profile.weeklyX1Wins,
          enabledGames: cfg.enabledGames,
          adminOnlyGames: cfg.adminOnlyGames,
          x1EventIds,
        },
        medalsForMode,
      );
      for (const sm of secondaryAwarded) {
        if (!currentUnlocked.some((u) => u.medalId === sm.id)) {
          currentUnlocked.push({ medalId: sm.id, unlockedAt: nowIso });
          newlyAwarded.push(sm);
          const extraXp = MEDAL_XP_REWARDS[sm.rarity] ?? 10;
          medalsBonusXp += extraXp;
          acc.profile.xp += extraXp;
          acc.profile.seasonXp = (acc.profile.seasonXp ?? 0) + extraXp;
          const ptsReward = MEDAL_POINTS_REWARDS[sm.rarity] ?? 20;
          awardCareerPoints(acc.profile, ptsReward, sm.title, pointsMultiplier);
          const coinsReward =
            cfg.coinRewardsConfig?.medalCoinsByRarity?.[sm.rarity] ??
            MEDAL_COINS_REWARDS[sm.rarity] ??
            5;
          awardCoins(acc.profile, coinsReward, `Medalha: ${sm.title}`, "medalha");
          acc.profile.coinRewardedMedalIds = {
            ...(acc.profile.coinRewardedMedalIds ?? {}),
            [sm.id]: Math.max(1, (acc.profile.coinRewardedMedalIds?.[sm.id] ?? 0) + 1),
          };
        }
      }
      acc.profile.unlockedMedals = currentUnlocked;
    }

    // Invalida cache de pioneiros para novo cálculo determinístico
    invalidatePioneersCache();

    // Send notifications to Admin Mailbox (apenas a partir do nível Ouro: ouro, platina, diamante, herói, secreta)
    // Destinado estritamente a alunos reais - nunca registrar partidas de ADM
    const isProfileAdmin =
      Boolean(acc.profile.isAdmin) ||
      isSpecialAdminAccount(acc.profile) ||
      acc.profile.nick?.toUpperCase() === "JOSINEY" ||
      acc.profile.school?.toUpperCase().includes("ADMINISTRAÇÃO");

    if (!isProfileAdmin) {
      const adminNotifs = cfg.adminMedalNotifications ?? [];
      const goldPlusMedals = newlyAwarded.filter(
        (m) =>
          m.rarity === "ouro" ||
          m.rarity === "platina" ||
          m.rarity === "diamante" ||
          m.rarity === "heroi" ||
          (m.rarity as string) === "secreta" ||
          (m as any).category === "secreta"
      );

      for (const m of goldPlusMedals) {
        const notifItem: AdminMedalNotification = {
          id: `adm_notif_${nickSlug(acc.profile.nick || acc.profile.id)}_${m.id}`,
          studentId: acc.profile.id,
          studentNick: acc.profile.nick,
          studentFullName: acc.profile.full_name || acc.profile.nick,
          studentSchool: acc.profile.school,
          medalId: m.id,
          medalTitle: m.title,
          medalRarity: m.rarity,
          medalIcon: m.iconName,
          unlockedAt: nowIso,
          read: false,
        };

        const existingIdx = adminNotifs.findIndex((x) => x.id === notifItem.id);
        if (existingIdx >= 0) {
          adminNotifs.splice(existingIdx, 1);
        }
        adminNotifs.unshift(notifItem);

        createInboxMessage({
          recipientId: "admin",
          sender: "sistema",
          category: "medalha_ouro",
          title: `Nova Medalha ${m.rarity.toUpperCase()}: ${m.title}`,
          body: `O aluno ${acc.profile.full_name} (${acc.profile.nick}) da ${acc.profile.school} conquistou a medalha ${m.title}!`,
          metadata: {
            studentId: acc.profile.id,
            studentNick: acc.profile.nick,
            studentFullName: acc.profile.full_name,
            studentSchool: acc.profile.school,
            medalId: m.id,
            medalTitle: m.title,
            medalRarity: m.rarity,
          },
        });

        void pushAdminMedalNotificationToPlayFab(notifItem);
      }
      cfg.adminMedalNotifications = adminNotifs.slice(0, 200); // retain last 200 mailbox entries
      saveAdminConfig(cfg);
    }

    // Dispatch custom browser event for celebration popup
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("desafios:medal-unlocked", {
          detail: {
            medals: newlyAwarded,
            studentNick: acc.profile.nick,
            bonusXp: medalsBonusXp,
          },
        }),
      );
    }
  }

  acc.updatedAt = nowIso;

  reg[session.playerId] = acc;
  saveRegistry(reg);
  invalidatePioneersCache();

  // Sync with Azure PlayFab Statistics & UserData
  if (session.sessionTicket && isPlayFabConfigured()) {
    if (!session.sessionTicket.startsWith("admin-")) {
      const sSlug = schoolSlug(acc.profile.school);
      const sId = cfg.seasonId;
      const playerStage = stageForProfile(acc.profile);
      const bestGameScore = Math.max(
        safeScore,
        ...acc.stats.filter((s) => s.game_id === args.gameId).map((s) => s.best_score),
      );
      const medalsTotal = (acc.profile.unlockedMedals ?? []).reduce(
        (sum, m) => sum + (m.count ?? 1),
        0,
      );
      const statistics = [
        { StatisticName: "XP_Total", Value: acc.profile.xp },
        { StatisticName: "Medals_Total", Value: medalsTotal },
        { StatisticName: getSeasonXpStatName(cfg), Value: acc.profile.seasonXp },
        { StatisticName: getSeasonXpStatName(cfg, playerStage.id), Value: acc.profile.seasonXp },
        { StatisticName: `Best_${args.gameId}`, Value: bestGameScore },
        { StatisticName: getGameBestStatName(args.gameId, cfg), Value: bestGameScore },
        { StatisticName: getGameBestStatName(args.gameId, cfg, playerStage.id), Value: bestGameScore },
        { StatisticName: `School_${sSlug}_XP`, Value: acc.profile.seasonXp },
      ];

      // Try CloudScript first; fall back to direct UpdatePlayerStatistics
      const csRes = await callPlayFabClient(
        "ExecuteCloudScript",
        {
          FunctionName: "RecordMatchResult",
          FunctionParameter: {
            gameId: args.gameId,
            mode,
            score: safeScore,
            level: safeLevel,
            correct: args.correct,
            wrong,
            earnedXp,
            statistics,
          },
        },
        session.sessionTicket,
      );

      if (csRes.error) {
        await callPlayFabClient(
          "UpdatePlayerStatistics",
          { Statistics: statistics },
          session.sessionTicket,
        );
      }
    }

    await pushProfileToPlayFab(acc, session.sessionTicket);
  }

  return acc;
}

/* --------------------- Leaderboards (Rankings) Query --------------------- */

const RANK_HISTORY_STORAGE_KEY = "desafios-leaderboard-rank-history-v2";
let lastRosterLeaderboardSyncAt = 0;

function loadLeaderboardRankHistory(): Record<string, Record<string, RankHistoryState>> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(RANK_HISTORY_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function saveLeaderboardRankHistory(history: Record<string, Record<string, RankHistoryState>>) {
  if (typeof window === "undefined") return;
  safeLocalStorageSet(RANK_HISTORY_STORAGE_KEY, JSON.stringify(history));
}

export type LeaderboardFilter =
  | { kind: "points"; stage?: RankingFilterCategory }
  | { kind: "medals"; stage?: RankingFilterCategory }
  | { kind: "xp_season"; stage?: RankingFilterCategory }
  | { kind: "xp_total"; stage?: RankingFilterCategory }
  | { kind: "game"; gameId: GameId; stage?: RankingFilterCategory }
  | { kind: "school"; school: string; stage?: RankingFilterCategory };

const LEADERBOARD_SYNC_TTL_MS = 60_000;

function syncLoggedInLocalStatsToRegistry(
  cfg: PlatformAdminConfig,
  currentId: string | undefined,
): void {
  if (!currentId) return;
  const regBefore = loadRegistry();
  const activeAcc = regBefore[currentId];
  if (!activeAcc) return;
  const browserStats = loadStats();
  let changedLocalStats = false;
  for (const gId of ALL_GAME_IDS) {
    if (cfg.enabledGames[gId] === false) continue;
    const localBest = sanitizeGameBestScore(gId, browserStats[gId]?.bestScore);
    const localLevel = browserStats[gId]?.bestLevel ?? 1;
    if (localBest > 0) {
      const existingIdx = activeAcc.stats.findIndex((s) => s.game_id === gId);
      if (
        existingIdx >= 0 &&
        localBest > sanitizeGameBestScore(gId, activeAcc.stats[existingIdx].best_score)
      ) {
        activeAcc.stats[existingIdx].best_score = localBest;
        activeAcc.stats[existingIdx].best_level = Math.max(
          activeAcc.stats[existingIdx].best_level,
          localLevel,
        );
        changedLocalStats = true;
      }
    }
  }
  if (changedLocalStats) {
    regBefore[currentId] = activeAcc;
    saveRegistry(regBefore);
  }
}

function buildLeaderboardFromLocal(
  filter: LeaderboardFilter,
  maxResults: number,
  cfg: PlatformAdminConfig,
  currentId: string | undefined,
  playfabStatByPlayer: Map<string, number>,
  persistHistory: boolean,
): LeaderboardEntry[] {
  const reg = loadRegistryReadOnly();
  const seenPlayers = new Set<string>();
  const localAccounts: StoredAccount[] = [];
  for (const rawAcc of Object.values(reg)) {
    const aligned = ensurePlayerSeasonAlignedReadOnly(rawAcc, cfg);
    const dedupKey = (aligned.profile.nickNormalized || aligned.profile.id || "").toLowerCase();
    if (!dedupKey || seenPlayers.has(dedupKey)) continue;
    seenPlayers.add(dedupKey);
    localAccounts.push(aligned);
  }

  const rows: Omit<LeaderboardEntry, "rank">[] = [];

  for (const acc of localAccounts) {
    const p = acc.profile;
    // Admins and profiles in trash are excluded from competitive student leaderboards
    if (isSpecialAdminAccount(p) || p.deletedAt) continue;

    if (!matchesRankingCategory(p, filter.stage)) continue;
    if (filter.kind === "school" && p.school !== filter.school) continue;

    const stInfo = stageForProfile(p);
    const pAge = p.birthdate ? ageFrom(p.birthdate) : stInfo.minAge;
    const pfStatVal =
      (p.playfabId ? playfabStatByPlayer.get(p.playfabId) : undefined) ??
      playfabStatByPlayer.get(p.nick.toLowerCase()) ??
      0;

    const medalsCount = (p.unlockedMedals ?? []).reduce(
      (sum, m) => sum + (m.count ?? 1),
      0,
    );
    const xpValue = p.seasonXp ?? p.xp;

    let value = 0;
    if (filter.kind === "points") {
      value = p.careerPoints ?? 0;
    } else if (filter.kind === "medals") {
      value = medalsCount;
    } else if (filter.kind === "xp_total") {
      value = Math.max(p.xp, pfStatVal);
    } else if (filter.kind === "xp_season" || filter.kind === "school") {
      value = Math.max(xpValue, pfStatVal);
    } else if (filter.kind === "game") {
      // Exclui registros de x1_online para que o bônus fixo (+40) do X1 não contamine o ranking "Por Jogo"
      const gameRows = acc.stats.filter((s) => s.game_id === filter.gameId && s.mode !== "x1_online");
      const localBest =
        gameRows.length > 0
          ? Math.max(...gameRows.map((g) => sanitizeGameBestScore(filter.gameId, g.best_score)))
          : 0;
      value = Math.max(localBest, sanitizeGameBestScore(filter.gameId, pfStatVal));
    }

    if (value <= 0 && filter.kind === "game") continue;

    const titleInfo = levelTitle(p.level);
    const lastKnownActivityAt = computeAccountLastKnownActivityIso(p, acc.stats);
    rows.push({
      playerId: p.id,
      playfabId: p.playfabId,
      nick: p.nick,
      nickNormalized: p.nickNormalized,
      fullName: p.full_name || p.nick,
      school: p.school,
      grade: p.grade ?? (is5thGradeSchool(p.school) ? "5º ano" : null),
      turma: p.turma ?? null,
      age: pAge,
      stage: stInfo.id,
      stageLabel: stInfo.shortLabel,
      level: p.level,
      rankTitle: titleInfo.title,
      rankEmoji: titleInfo.emoji,
      value,
      careerPoints: p.careerPoints ?? 0,
      pointsBalance: p.pointsBalance ?? 0,
      medalsCount,
      xpValue,
      wins: p.wins ?? 0,
      equippedAvatar: p.equippedAvatar,
      equippedAuraId: p.equippedAuraId,
      unlockedAvatars: p.unlockedAvatars,
      unlockedAuras: p.unlockedAuras,
      isCurrentPlayer: p.nickNormalized === currentId,
      activeSessionUpdatedAt: p.activeSessionUpdatedAt,
      lastKnownActivityAt,
    });
  }

  // Sort according to the selected leaderboard tab
  rows.sort((a, b) => {
    if (b.value !== a.value) return b.value - a.value;
    if ((b.xpValue ?? 0) !== (a.xpValue ?? 0)) return (b.xpValue ?? 0) - (a.xpValue ?? 0);
    if (b.wins !== a.wins) return b.wins - a.wins;
    return (a.fullName || a.nick).localeCompare(b.fullName || b.nick);
  });

  const ranked: LeaderboardEntry[] = rows.slice(0, maxResults).map((r, i) => ({
    ...r,
    rank: i + 1,
  }));

  const normalizedStageKey =
    filter.stage === "etapa_1" || filter.stage === "5º ano"
      ? "etapa_1"
      : filter.stage === "etapa_2" ||
          filter.stage === "6º ano" ||
          filter.stage === "7º ano" ||
          filter.stage === "8º ano" ||
          filter.stage === "9º ano"
        ? "etapa_2"
        : filter.stage === "etapa_3"
          ? "etapa_3"
          : "TODAS";
  const boardKey = `${filter.kind}_${normalizedStageKey}_${
    filter.kind === "game" ? filter.gameId : filter.kind === "school" ? filter.school : "all"
  }`;
  const allHistory = loadLeaderboardRankHistory();
  const prevBoardHistory = allHistory[boardKey] ?? {};
  const { entriesWithTrend, nextHistory } = evaluateLeaderboardRankChanges(ranked, prevBoardHistory);
  if (persistHistory) {
    allHistory[boardKey] = nextHistory;
    saveLeaderboardRankHistory(allHistory);
  }

  return entriesWithTrend;
}

/**
 * Computes leaderboard synchronously from local registry cache in 0ms for instant UI rendering.
 */
export function getLeaderboardSnapshotLocal(
  filter: LeaderboardFilter,
  maxResults = 50,
): LeaderboardEntry[] {
  const cfg = checkAndApplyScheduledReset();
  const session = loadStoredSession();
  const currentId = session?.playerId;
  syncLoggedInLocalStatsToRegistry(cfg, currentId);
  return buildLeaderboardFromLocal(filter, maxResults, cfg, currentId, new Map(), false);
}

export interface LeaderboardCloudMeta {
  statName: string;
  maxResults: number;
  fetchedCount: number;
  isCappedAtLimit: boolean;
  playerServerPosition: number | null;
}

let lastLeaderboardCloudMeta: LeaderboardCloudMeta | null = null;

export function getLastLeaderboardCloudMeta(): LeaderboardCloudMeta | null {
  return lastLeaderboardCloudMeta ? { ...lastLeaderboardCloudMeta } : null;
}

export async function fetchLeaderboard(
  filter: LeaderboardFilter,
  maxResults = 50,
  options?: { forceCloudSync?: boolean; skipCloudSync?: boolean },
): Promise<LeaderboardEntry[]> {
  const cfg = checkAndApplyScheduledReset();
  const session = loadStoredSession();
  const currentId = session?.playerId;

  // 1. Update best_score for already-played enabled games in the logged-in account
  syncLoggedInLocalStatsToRegistry(cfg, currentId);

  // 2. Lightweight sync of shared student roster from PlayFab cloud (throttled to every 60s unless forced)
  if (
    !options?.skipCloudSync &&
    isPlayFabConfigured() &&
    (options?.forceCloudSync || Date.now() - lastRosterLeaderboardSyncAt > LEADERBOARD_SYNC_TTL_MS)
  ) {
    lastRosterLeaderboardSyncAt = Date.now();
    await syncStudentRosterFromPlayFab(session?.sessionTicket, Boolean(options?.forceCloudSync), {
      lightweight: true,
    });
  }

  // Map PlayFab live statistic values only for tabs backed by PlayFab leaderboards
  const playfabStatByPlayer = new Map<string, number>();

  if (
    !options?.skipCloudSync &&
    session?.sessionTicket &&
    isPlayFabConfigured() &&
    filter.kind !== "medals" &&
    filter.kind !== "points"
  ) {
    const stageParam =
      filter.stage === "etapa_1" || filter.stage === "5º ano"
        ? "etapa_1"
        : filter.stage === "etapa_2" ||
            filter.stage === "6º ano" ||
            filter.stage === "7º ano" ||
            filter.stage === "8º ano" ||
            filter.stage === "9º ano"
          ? "etapa_2"
          : filter.stage === "etapa_3"
            ? "etapa_3"
            : null;

    let statName = getSeasonXpStatName(cfg, stageParam);
    let legacyStatName = stageParam
      ? `XP_Season_S${cfg.seasonId}_${stageParam}`
      : `XP_Season_S${cfg.seasonId}`;
    if (filter.kind === "xp_total") {
      statName = "XP_Total";
      legacyStatName = "XP_Total";
    } else if (filter.kind === "game") {
      statName = getGameBestStatName(filter.gameId, cfg, stageParam);
      legacyStatName = stageParam
        ? `Best_${filter.gameId}_S${cfg.seasonId}_${stageParam}`
        : `Best_${filter.gameId}_S${cfg.seasonId}`;
    } else if (filter.kind === "school") {
      statName = `School_${schoolSlug(filter.school)}_XP`;
      legacyStatName = statName;
    }

    const lbTicket =
      session.sessionTicket && !session.sessionTicket.startsWith("admin-")
        ? session.sessionTicket
        : (await getViewerPlayFabTicket()) ?? undefined;

    type LbRow = {
      PlayFabId: string;
      DisplayName?: string;
      StatValue: number;
      Position: number;
    };

    const [lbRes, aroundRes] = await Promise.allSettled([
      callPlayFabClient<{ Leaderboard?: LbRow[] }>(
        "GetLeaderboard",
        {
          StatisticName: statName,
          StartPosition: 0,
          MaxResultsCount: maxResults,
          ProfileConstraints: { ShowDisplayName: true },
        },
        lbTicket,
      ),
      session.sessionTicket && !session.sessionTicket.startsWith("admin-")
        ? callPlayFabClient<{ Leaderboard?: LbRow[] }>(
            "GetLeaderboardAroundPlayer",
            {
              StatisticName: statName,
              MaxResultsCount: 5,
              ProfileConstraints: { ShowDisplayName: true },
            },
            lbTicket,
          )
        : Promise.resolve({ data: null, error: null }),
    ]);

    let lbRows = lbRes.status === "fulfilled" ? (lbRes.value.data?.Leaderboard ?? []) : [];
    const aroundRows = aroundRes.status === "fulfilled" ? (aroundRes.value.data?.Leaderboard ?? []) : [];

    // Fallback automático na transição para estatísticas versionadas caso a estatística fixa ainda esteja vazia
    if (cfg.useVersionedSeasonStats && statName !== legacyStatName && lbRows.length === 0) {
      const legacyRes = await callPlayFabClient<{ Leaderboard?: LbRow[] }>(
        "GetLeaderboard",
        {
          StatisticName: legacyStatName,
          StartPosition: 0,
          MaxResultsCount: maxResults,
          ProfileConstraints: { ShowDisplayName: true },
        },
        lbTicket,
      );
      lbRows = legacyRes.data?.Leaderboard ?? [];
    }

    const currentAcc = currentId ? loadRegistryReadOnly()[currentId] : undefined;
    const myPlayFabId = currentAcc?.profile.playfabId;
    const myNickLower = currentAcc?.profile.nick?.toLowerCase();
    const myAroundRow = aroundRows.find(
      (r) =>
        (myPlayFabId && r.PlayFabId === myPlayFabId) ||
        (myNickLower && r.DisplayName?.toLowerCase() === myNickLower),
    );
    lastLeaderboardCloudMeta = {
      statName,
      maxResults,
      fetchedCount: lbRows.length,
      isCappedAtLimit: lbRows.length >= maxResults,
      playerServerPosition: myAroundRow ? myAroundRow.Position + 1 : null,
    };

    const mergedRows = [...lbRows, ...aroundRows];

    if (mergedRows.length > 0) {
      for (const row of mergedRows) {
        if (row.PlayFabId) {
          playfabStatByPlayer.set(row.PlayFabId, row.StatValue);
        }
        if (row.DisplayName) {
          playfabStatByPlayer.set(row.DisplayName.toLowerCase(), row.StatValue);
        }
      }
    }
  }

  return buildLeaderboardFromLocal(filter, maxResults, cfg, currentId, playfabStatByPlayer, true);
}

/** Returns summary stats per school for the School Ranking tab & Admin overview. */
export function getSchoolStandings(stage?: RankingFilterCategory): {
  school: string;
  studentsCount: number;
  totalXp: number;
  totalWins: number;
  topStudent: string | null;
}[] {
  const cfg = checkAndApplyScheduledReset();
  const reg = loadRegistryReadOnly();
  const seenSchoolPlayers = new Set<string>();
  const accounts: StoredAccount[] = [];
  for (const rawAcc of Object.values(reg)) {
    const aligned = ensurePlayerSeasonAlignedReadOnly(rawAcc, cfg);
    const dedupKey = (aligned.profile.nickNormalized || aligned.profile.id || "").toLowerCase();
    if (!dedupKey || seenSchoolPlayers.has(dedupKey) || aligned.profile.deletedAt) continue;
    if (stage && !matchesRankingCategory(aligned.profile, stage)) continue;
    seenSchoolPlayers.add(dedupKey);
    accounts.push(aligned);
  }

  return SCHOOLS.map((s) => {
    const members = accounts.filter(
      (a) => a.profile.school === s.name && !isSpecialAdminAccount(a.profile),
    );
    members.sort((a, b) => (b.profile.seasonXp ?? b.profile.xp) - (a.profile.seasonXp ?? a.profile.xp));
    const totalXp = members.reduce((sum, a) => sum + (a.profile.seasonXp ?? a.profile.xp), 0);
    const totalWins = members.reduce((sum, a) => sum + (a.profile.wins ?? 0), 0);
    return {
      school: s.name,
      studentsCount: members.length,
      totalXp,
      totalWins,
      topStudent: members[0] ? members[0].profile.nick : null,
    };
  }).sort((a, b) => b.totalXp - a.totalXp || b.totalWins - a.totalWins);
}

/** Returns all registered players for the Admin Panel overview (excludes trash by default). */
export function getAllRegisteredPlayers(includeDeleted = false): PlayerProfile[] {
  const cfg = checkAndApplyScheduledReset();
  const reg = loadRegistryReadOnly();
  const seen = new Set<string>();
  const list: PlayerProfile[] = [];

  for (const rawAcc of Object.values(reg)) {
    const alignedAcc = ensurePlayerSeasonAlignedReadOnly(rawAcc, cfg);
    const lastKnownActivityAt = computeAccountLastKnownActivityIso(alignedAcc.profile, alignedAcc.stats);
    const p = lastKnownActivityAt && lastKnownActivityAt !== alignedAcc.profile.lastKnownActivityAt
      ? { ...alignedAcc.profile, lastKnownActivityAt }
      : alignedAcc.profile;
    if (!includeDeleted && p.deletedAt) continue;
    if (includeDeleted && !p.deletedAt) {
      /* include */
    }
    const ident = (p.nickNormalized || p.nick || p.id).toLowerCase().trim();
    if (seen.has(ident)) continue;
    seen.add(ident);
    list.push(p);
  }

  list.sort((a, b) => b.xp - a.xp);
  return list;
}

/** Returns all student profiles currently in the Admin Recycle Bin (trash). */
export function getTrashPlayers(): PlayerProfile[] {
  const cfg = checkAndApplyScheduledReset();
  const reg = loadRegistryReadOnly();
  const seen = new Set<string>();
  const list: PlayerProfile[] = [];

  for (const rawAcc of Object.values(reg)) {
    if (!rawAcc?.profile?.deletedAt) continue;
    const p = ensurePlayerSeasonAlignedReadOnly(rawAcc, cfg).profile;
    if (!p.deletedAt) continue;
    const ident = (p.nickNormalized || p.nick || p.id).toLowerCase().trim();
    if (seen.has(ident)) continue;
    seen.add(ident);
    list.push(p);
  }

  list.sort((a, b) => {
    const timeA = a.deletedAt ? new Date(a.deletedAt).getTime() : 0;
    const timeB = b.deletedAt ? new Date(b.deletedAt).getTime() : 0;
    return timeB - timeA;
  });
  return list;
}

/**
 * Moves a student profile to the trash for 7 days.
 * The profile immediately disappears from rankings, records, and active student lists.
 */
export async function moveStudentToTrash(
  playerId: string,
): Promise<{ success: boolean; error?: string }> {
  const reg = loadRegistry();
  const targetAcc =
    reg[playerId] ||
    Object.values(reg).find(
      (a) => a.profile.id === playerId || a.profile.nickNormalized === playerId,
    );

  if (!targetAcc) {
    return { success: false, error: "Aluno não encontrado no registro." };
  }

  if (targetAcc.profile.isAdmin || isSpecialAdminAccount(targetAcc.profile)) {
    return {
      success: false,
      error: "Contas de administrador não podem ser movidas para a lixeira.",
    };
  }

  const nowIso = new Date().toISOString();
  const permIso = new Date(Date.now() + STUDENT_TRASH_RETENTION_MS).toISOString();

  targetAcc.profile.deletedAt = nowIso;
  targetAcc.profile.deleteScheduledPermanentAt = permIso;
  targetAcc.updatedAt = nowIso;

  const pNorm = targetAcc.profile.nickNormalized;
  const pId = targetAcc.profile.id;
  const pNick = targetAcc.profile.nick;

  // Save to registry under canonical slug key (clean up legacy duplicate reg[pId] if present)
  reg[pNorm] = targetAcc;
  if (pId && pId !== pNorm && reg[pId]) {
    delete reg[pId];
  }
  saveRegistry(reg);
  invalidatePioneersCache();

  // Remove student from game records
  try {
    removePlayerFromGameRecords(pId, pNick);
  } catch {
    /* ignore */
  }

  // Remove student from presence
  try {
    void removePlayerFromPresence(pId, pNick);
  } catch {
    /* ignore */
  }

  // Remove student from weekly tournament rankings
  try {
    removePlayerFromTournament(pId, pNick);
  } catch {
    /* ignore */
  }

  // If this student is currently logged in on this browser, disconnect them
  const currentSession = loadStoredSession();
  if (
    currentSession?.playerId === pId ||
    currentSession?.playerId === pNorm
  ) {
    playfabSignOut();
  }

  // Sincroniza com PlayFab SharedGroupData informando que o aluno está na lixeira
  if (isPlayFabConfigured()) {
    try {
      const ticket = (await getAdminPlayFabTicket()) ?? currentSession?.sessionTicket;
      if (ticket) {
        await callPlayFabClient(
          "UpdateSharedGroupData",
          {
            SharedGroupId: ROSTER_SHARED_GROUP_ID,
            Data: {
              [getStudentRosterCloudKey(pNorm)]: JSON.stringify({
                ...targetAcc.profile,
                stats: targetAcc.stats ?? [],
                deletedAt: nowIso,
                deleteScheduledPermanentAt: permIso,
                updatedAt: nowIso,
              }),
            },
            Permission: "Public",
          },
          ticket,
        );
      }
    } catch {
      /* ignore cloud failure */
    }
  }

  return { success: true };
}

/**
 * Restores a student profile from the trash, making them active again in rankings and records.
 */
export async function restoreStudentFromTrash(
  playerId: string,
): Promise<{ success: boolean; error?: string }> {
  const reg = loadRegistry();
  const targetAcc =
    reg[playerId] ||
    Object.values(reg).find(
      (a) => a.profile.id === playerId || a.profile.nickNormalized === playerId,
    );

  if (!targetAcc) {
    return { success: false, error: "Aluno não encontrado na lixeira." };
  }

  delete targetAcc.profile.deletedAt;
  delete targetAcc.profile.deleteScheduledPermanentAt;
  const nowIso = new Date().toISOString();
  targetAcc.updatedAt = nowIso;

  const pNorm = targetAcc.profile.nickNormalized;
  const pId = targetAcc.profile.id;

  reg[pNorm] = targetAcc;
  if (pId && pId !== pNorm && reg[pId]) {
    delete reg[pId];
  }
  saveRegistry(reg);
  invalidatePioneersCache();

  // Reseed records with restored student's scores
  try {
    seedRecordsFromRegistry();
  } catch {
    /* ignore */
  }

  if (isPlayFabConfigured()) {
    try {
      const ticket = (await getAdminPlayFabTicket()) ?? loadStoredSession()?.sessionTicket;
      if (ticket) {
        await callPlayFabClient(
          "UpdateSharedGroupData",
          {
            SharedGroupId: ROSTER_SHARED_GROUP_ID,
            Data: {
              [getStudentRosterCloudKey(pNorm)]: JSON.stringify({
                ...targetAcc.profile,
                stats: targetAcc.stats ?? [],
                updatedAt: nowIso,
              }),
            },
            Permission: "Public",
          },
          ticket,
        );
      }
    } catch {
      /* ignore cloud failure */
    }
  }

  return { success: true };
}

/**
 * Permanently deletes a student profile from the registry, records, presence, tournament and cloud immediately.
 */
export async function permanentlyDeleteStudent(
  playerId: string,
): Promise<{ success: boolean; error?: string; cloudError?: string }> {
  const reg = loadRegistry();
  const targetAcc =
    reg[playerId] ||
    Object.values(reg).find(
      (a) => a.profile.id === playerId || a.profile.nickNormalized === playerId,
    );

  if (!targetAcc) {
    return { success: false, error: "Aluno não encontrado." };
  }

  if (targetAcc.profile.isAdmin || isSpecialAdminAccount(targetAcc.profile)) {
    return { success: false, error: "Contas de administrador não podem ser excluídas." };
  }

  const pId = targetAcc.profile.id;
  const pNick = targetAcc.profile.nick;
  const pNorm = targetAcc.profile.nickNormalized;

  // 1. Marca tombstones para NUNCA mais reviver do leaderboard do PlayFab
  addTombstone(pNorm);
  if (pId) addTombstone(pId);
  if (pNick) addTombstone(pNick);

  // 2. Remove de todas as chaves do registro local
  delete reg[pNorm];
  if (pId) delete reg[pId];
  for (const [k, v] of Object.entries(reg)) {
    if (v.profile.id === pId || v.profile.nickNormalized === pNorm) {
      delete reg[k];
    }
  }
  saveRegistry(reg);
  invalidatePioneersCache();

  // 3. Remove dos recordes de jogos
  try {
    removePlayerFromGameRecords(pId, pNick);
  } catch {
    /* ignore */
  }

  // 4. Remove da presença online/offline
  try {
    void removePlayerFromPresence(pId, pNick);
  } catch {
    /* ignore */
  }

  // 5. Remove dos rankings do torneio semanal
  try {
    removePlayerFromTournament(pId, pNick);
  } catch {
    /* ignore */
  }

  // 6. Se a sessão ativa deste navegador pertencer ao aluno deletado, desconecta
  const currentSession = loadStoredSession();
  if (currentSession?.playerId === pId || currentSession?.playerId === pNorm) {
    playfabSignOut();
  }

  // 7. DELETA DEFINITIVAMENTE A CHAVE DO ROSTER NA NUVEM PLAYFAB E DISPARA PURGE LGPD NO SERVIDOR
  let cloudError: string | undefined;
  if (isPlayFabConfigured()) {
    try {
      const adminTicket = await getAdminPlayFabTicket();
      const ticket = adminTicket ?? currentSession?.sessionTicket;
      if (ticket) {
        const keysToRemove = [getStudentRosterCloudKey(pNorm)];
        if (pId && pId !== pNorm) keysToRemove.push(`stu_${pId}`);
        const removeRes = await callPlayFabClient(
          "UpdateSharedGroupData",
          {
            SharedGroupId: ROSTER_SHARED_GROUP_ID,
            KeysToRemove: keysToRemove,
          },
          ticket,
        );
        if (removeRes.error) cloudError = removeRes.error;
      }
      if (adminTicket && !adminTicket.startsWith("admin-")) {
        const purgeRes = await purgeStudentViaCloudScript(
          callPlayFabClient,
          {
            targetPlayFabId: targetAcc.profile.playfabId ?? null,
            studentId: pId,
            nickNormalized: pNorm,
            nick: pNick,
            rankedSeasonId: loadAdminConfig().rankedSeasonId ?? 1,
          },
          adminTicket,
        );
        if (purgeRes && purgeRes.ok === false && purgeRes.error) {
          cloudError = cloudError ?? purgeRes.error;
        }
      }
    } catch (err) {
      cloudError = err instanceof Error ? err.message : "Erro ao remover aluno da nuvem.";
    }
  }

  return { success: true, ...(cloudError ? { cloudError } : {}) };
}

/**
 * Empties all student profiles currently in the recycle bin permanently.
 */
export async function emptyStudentTrash(): Promise<{
  success: boolean;
  count: number;
  cloudError?: string;
}> {
  const reg = loadRegistry();
  let count = 0;
  const keysToRemoveFromCloud: string[] = [];
  const purgedTargets: Array<{
    targetPlayFabId: string | null;
    studentId: string;
    nickNormalized: string;
    nick: string;
  }> = [];

  for (const [k, acc] of Object.entries(reg)) {
    if (acc?.profile?.deletedAt && !acc.profile.isAdmin && !isSpecialAdminAccount(acc.profile)) {
      const pId = acc.profile.id;
      const pNick = acc.profile.nick;
      const pNorm = acc.profile.nickNormalized;

      addTombstone(pNorm);
      if (pId) addTombstone(pId);
      if (pNick) addTombstone(pNick);

      keysToRemoveFromCloud.push(getStudentRosterCloudKey(pNorm));
      if (pId && pId !== pNorm) keysToRemoveFromCloud.push(`stu_${pId}`);
      purgedTargets.push({
        targetPlayFabId: acc.profile.playfabId ?? null,
        studentId: pId,
        nickNormalized: pNorm,
        nick: pNick,
      });

      try {
        removePlayerFromGameRecords(pId, pNick);
      } catch {
        /* ignore */
      }
      try {
        void removePlayerFromPresence(pId, pNick);
      } catch {
        /* ignore */
      }
      try {
        removePlayerFromTournament(pId, pNick);
      } catch {
        /* ignore */
      }

      delete reg[k];
      count++;
    }
  }

  if (count > 0) {
    saveRegistry(reg);
    invalidatePioneersCache();
  }

  let cloudError: string | undefined;
  if (isPlayFabConfigured() && keysToRemoveFromCloud.length > 0) {
    try {
      const adminTicket = await getAdminPlayFabTicket();
      const ticket = adminTicket ?? loadStoredSession()?.sessionTicket;
      if (ticket) {
        const uniqueKeys = Array.from(new Set(keysToRemoveFromCloud));
        for (const batch of splitIntoPlayFabKeyBatches(uniqueKeys, 10)) {
          const removeRes = await callPlayFabClient(
            "UpdateSharedGroupData",
            {
              SharedGroupId: ROSTER_SHARED_GROUP_ID,
              KeysToRemove: batch,
            },
            ticket,
          );
          if (removeRes.error && !cloudError) {
            cloudError = removeRes.error;
          }
        }
      }
      if (adminTicket && !adminTicket.startsWith("admin-")) {
        const rankedSeasonId = loadAdminConfig().rankedSeasonId ?? 1;
        for (const t of purgedTargets) {
          const purgeRes = await purgeStudentViaCloudScript(
            callPlayFabClient,
            {
              targetPlayFabId: t.targetPlayFabId,
              studentId: t.studentId,
              nickNormalized: t.nickNormalized,
              nick: t.nick,
              rankedSeasonId,
            },
            adminTicket,
          );
          if (purgeRes && purgeRes.ok === false && purgeRes.error && !cloudError) {
            cloudError = purgeRes.error;
          }
        }
      }
    } catch (err) {
      cloudError = err instanceof Error ? err.message : "Erro ao esvaziar lixeira na nuvem.";
    }
  }

  return { success: true, count, ...(cloudError ? { cloudError } : {}) };
}

/**
 * Grants a Weekly Ranked Tournament medal (and optional holding bonus XP) to a player profile.
 */
export function accumulateTournamentMedal(
  existing: TournamentMedal[],
  medal: TournamentMedal,
): TournamentMedal[] {
  const copy = [...existing];
  const sameWeekIndex = copy.findIndex(
    (m) =>
      m.id === medal.id ||
      m.weekKey === medal.weekKey ||
      (Array.isArray(m.historyWeeks) && m.historyWeeks.includes(medal.weekKey)),
  );

  if (sameWeekIndex >= 0) {
    const cur = copy[sameWeekIndex];
    const prevWeeks = cur.historyWeeks ?? [cur.weekKey];
    copy[sameWeekIndex] = {
      ...cur,
      rank: Math.min(cur.rank, medal.rank),
      tier: medal.rank < cur.rank ? medal.tier : cur.tier,
      label: medal.rank <= cur.rank ? medal.label : cur.label,
      heldMinutes: Math.max(cur.heldMinutes, medal.heldMinutes),
      count: cur.count ?? 1,
      historyWeeks: Array.from(new Set([...prevWeeks, medal.weekKey])),
    };
    return copy;
  }

  // Acumula número no mesmo selo se o aluno já conquistou medalha dessa mesma colocação Top 5
  const sameRankIndex = copy.findIndex((m) => m.rank === medal.rank);
  if (sameRankIndex >= 0) {
    const cur = copy[sameRankIndex];
    const prevWeeks = cur.historyWeeks ?? [cur.weekKey];
    copy[sameRankIndex] = {
      ...cur,
      count: (cur.count ?? 1) + 1,
      heldMinutes: Math.max(cur.heldMinutes, medal.heldMinutes),
      earnedAt: medal.earnedAt,
      weekKey: medal.weekKey,
      historyWeeks: Array.from(new Set([...prevWeeks, medal.weekKey])),
    };
    return copy;
  }

  return [{ ...medal, count: 1, historyWeeks: [medal.weekKey] }, ...copy];
}

export async function grantPlayerTournamentMedal(
  medal: TournamentMedal,
): Promise<PlayerProfile | null> {
  const session = loadStoredSession();
  if (!session) return null;
  const reg = loadRegistry();
  const acc = reg[session.playerId];
  if (!acc) return null;

  acc.profile.tournamentMedals = accumulateTournamentMedal(
    acc.profile.tournamentMedals ?? [],
    medal,
  );
  if (medal.bonusXpAwarded > 0) {
    acc.profile.xp += medal.bonusXpAwarded;
    acc.profile.seasonXp = (acc.profile.seasonXp ?? 0) + medal.bonusXpAwarded;
    acc.profile.level = calculatePlayerLevel({
      xp: acc.profile.xp,
      matchesPlayed: acc.profile.matchesPlayed,
      wins: acc.profile.wins,
      distinctGames: acc.profile.distinctGamesPlayed ?? 0,
    });
  }
  acc.updatedAt = new Date().toISOString();
  reg[session.playerId] = acc;
  saveRegistry(reg);
  invalidatePioneersCache();
  await pushProfileToPlayFab(acc, session.sessionTicket);
  return acc.profile;
}

/**
 * Mescla listas de troféus/medalhas de pódio de forma idempotente (sem duplicar ciclos já registrados em historyWeeks).
 */
export function mergeTournamentMedalsList(
  baseList?: TournamentMedal[] | null,
  incomingList?: TournamentMedal[] | null,
): TournamentMedal[] {
  let acc = Array.isArray(baseList) ? baseList.map((m) => ({ ...m })) : [];
  if (!Array.isArray(incomingList) || incomingList.length === 0) return acc;
  for (const inc of incomingList) {
    if (!inc || typeof inc !== "object" || !inc.weekKey) continue;
    const weeks =
      Array.isArray(inc.historyWeeks) && inc.historyWeeks.length > 0
        ? inc.historyWeeks
        : [inc.weekKey];
    for (const wk of weeks) {
      acc = accumulateTournamentMedal(acc, { ...inc, weekKey: wk, historyWeeks: [wk] });
    }
    const idx = acc.findIndex((m) => m.rank === inc.rank);
    if (idx >= 0) {
      acc[idx] = {
        ...acc[idx],
        count: Math.max(
          acc[idx].count ?? 1,
          inc.count ?? 1,
          Array.isArray(acc[idx].historyWeeks) ? acc[idx].historyWeeks.length : 1,
        ),
      };
    }
  }
  return acc;
}

/**
 * Aplica troféus/registros de pódio automaticamente aos perfis dos vencedores (online e offline),
 * persistindo no registro local e publicando no Roster da nuvem PlayFab para que alunos offline
 * recebam o troféu automaticamente ao logar.
 */
export async function grantTournamentMedalsBatchToPlayers(
  grants: Array<{ playerId: string; nick?: string; medal: TournamentMedal }>,
): Promise<{ updatedCount: number; cloudPushedCount: number }> {
  if (!Array.isArray(grants) || grants.length === 0) {
    return { updatedCount: 0, cloudPushedCount: 0 };
  }
  const reg = loadRegistry();
  const cfg = loadAdminConfig();
  const activeSession = loadStoredSession();
  const nowIso = new Date().toISOString();
  const rosterUpdates: Record<string, string> = {};
  let updatedCount = 0;
  let activeSessionUpdatedAcc: StoredAccount | null = null;

  for (const grant of grants) {
    const pidLower = grant.playerId.toLowerCase().trim();
    const nickLower = (grant.nick || "").toLowerCase().trim();
    const matchEntry = Object.entries(reg).find(([k, acc]) => {
      if (!acc?.profile) return false;
      const p = acc.profile;
      return (
        k.toLowerCase().trim() === pidLower ||
        p.id.toLowerCase().trim() === pidLower ||
        (p.playfabId && p.playfabId.toLowerCase().trim() === pidLower) ||
        (nickLower &&
          (p.nick.toLowerCase().trim() === nickLower ||
            (p.nickNormalized && p.nickNormalized.toLowerCase().trim() === nickLower)))
      );
    });
    if (!matchEntry) continue;
    const [regKey, acc] = matchEntry;
    acc.profile.tournamentMedals = accumulateTournamentMedal(
      acc.profile.tournamentMedals ?? [],
      grant.medal,
    );
    acc.updatedAt = nowIso;
    reg[regKey] = acc;
    updatedCount++;

    if (!isSpecialAdminAccount(acc.profile)) {
      const cloudKey = getStudentRosterCloudKey(acc.profile);
      rosterUpdates[cloudKey] = buildStudentRosterCloudEntry(acc, cfg);
    }
    if (activeSession && activeSession.playerId === regKey) {
      activeSessionUpdatedAcc = acc;
    }
  }

  if (updatedCount > 0) {
    saveRegistry(reg);
    invalidatePioneersCache();
  }

  let cloudPushedCount = 0;
  const rosterKeys = Object.keys(rosterUpdates);
  if (isPlayFabConfigured() && rosterKeys.length > 0) {
    try {
      const adminTicket =
        (isAdminUnlockedSession() ? await getAdminPlayFabTicket() : null) ??
        (activeSession?.sessionTicket && !activeSession.sessionTicket.startsWith("admin-")
          ? activeSession.sessionTicket
          : null);
      if (adminTicket) {
        const CHUNK_SIZE = 10;
        for (let i = 0; i < rosterKeys.length; i += CHUNK_SIZE) {
          const chunkKeys = rosterKeys.slice(i, i + CHUNK_SIZE);
          const chunkData: Record<string, string> = {};
          for (const ck of chunkKeys) chunkData[ck] = rosterUpdates[ck];
          const res = await callPlayFabClient(
            "UpdateSharedGroupData",
            {
              SharedGroupId: ROSTER_SHARED_GROUP_ID,
              Data: chunkData,
              Permission: "Public",
            },
            adminTicket,
          );
          if (!res.error) {
            cloudPushedCount += chunkKeys.length;
          }
        }
      }
    } catch {
      /* ignore network error; local registry remains updated */
    }
  }

  if (activeSessionUpdatedAcc && activeSession?.sessionTicket && isPlayFabConfigured()) {
    try {
      await pushProfileToPlayFab(activeSessionUpdatedAcc, activeSession.sessionTicket);
    } catch {
      /* ignore */
    }
  }

  return { updatedCount, cloudPushedCount };
}

/**
 * Grants a custom or base medal directly to a specific player (used by ADM for manual event awards).
 */
export async function grantPlayerMedalManually(
  targetPlayerId: string,
  medal: MedalDefinition,
): Promise<{ success: boolean; error?: string }> {
  const reg = loadRegistry();
  const acc = reg[targetPlayerId] || Object.values(reg).find((a) => a.profile.id === targetPlayerId);
  if (!acc) {
    return { success: false, error: "Aluno não encontrado no registro." };
  }

  const unlocked = [...(acc.profile.unlockedMedals ?? [])];
  const existingIdx = unlocked.findIndex((m) => m.medalId === medal.id);
  const nowIso = new Date().toISOString();

  if (existingIdx >= 0) {
    if (!medal.isStackable) {
      return { success: true }; // already unlocked and not stackable
    }
    const currentCount = unlocked[existingIdx].count ?? 1;
    unlocked[existingIdx] = {
      ...unlocked[existingIdx],
      count: currentCount + 1,
      lastUnlockedAt: nowIso,
    };
  } else {
    unlocked.push({
      medalId: medal.id,
      unlockedAt: nowIso,
      count: 1,
      lastUnlockedAt: nowIso,
    });
  }

  acc.profile.unlockedMedals = unlocked;
  acc.updatedAt = nowIso;

  const cfg = loadAdminConfig();
  // Concede também as moedas correspondentes à raridade da medalha especial/manual
  const manualMedalCoins = Math.max(
    0,
    Math.floor(
      Number(
        cfg.coinRewardsConfig?.medalCoinsByRarity?.[medal.rarity] ??
          MEDAL_COINS_REWARDS[medal.rarity] ??
          5,
      ),
    ),
  );
  if (manualMedalCoins > 0) {
    awardCoins(acc.profile, manualMedalCoins, `Medalha: ${medal.title}`, "medalha");
  }
  acc.profile.coinRewardedMedalIds = {
    ...(acc.profile.coinRewardedMedalIds ?? {}),
    [medal.id]: Math.max(1, (acc.profile.coinRewardedMedalIds?.[medal.id] ?? 0) + 1),
  };

  invalidatePioneersCache();

  const isProfileAdmin =
    Boolean(acc.profile.isAdmin) ||
    isSpecialAdminAccount(acc.profile) ||
    acc.profile.nick?.toUpperCase() === "JOSINEY" ||
    acc.profile.school?.toUpperCase().includes("ADMINISTRAÇÃO");

  const rarityStr = String(medal.rarity);
  if (
    !isProfileAdmin &&
    (rarityStr === "ouro" ||
      rarityStr === "platina" ||
      rarityStr === "diamante" ||
      rarityStr === "heroi" ||
      rarityStr === "secreta")
  ) {
    const notifs = cfg.adminMedalNotifications ?? [];
    const notifItem: AdminMedalNotification = {
      id: `adm_notif_${nickSlug(acc.profile.nick || acc.profile.id)}_${medal.id}`,
      studentId: acc.profile.id,
      studentNick: acc.profile.nick,
      studentFullName: acc.profile.full_name || acc.profile.nick,
      studentSchool: acc.profile.school,
      medalId: medal.id,
      medalTitle: medal.title,
      medalRarity: medal.rarity,
      medalIcon: medal.iconName,
      unlockedAt: nowIso,
      read: true,
    };
    const existingNotifIdx = notifs.findIndex((x) => x.id === notifItem.id);
    if (existingNotifIdx >= 0) {
      notifs.splice(existingNotifIdx, 1);
    }
    notifs.unshift(notifItem);
    cfg.adminMedalNotifications = notifs.slice(0, 200);
    saveAdminConfig(cfg);
    void pushAdminMedalNotificationToPlayFab(notifItem);
  }

  const canonicalSlug = acc.profile.nickNormalized || nickSlug(acc.profile.nick || acc.profile.id);
  reg[canonicalSlug] = acc;
  if (acc.profile.id && acc.profile.id !== canonicalSlug && reg[acc.profile.id]) {
    delete reg[acc.profile.id];
  }
  saveRegistry(reg);
  invalidatePioneersCache();

  const session = loadStoredSession();
  if (isPlayFabConfigured()) {
    const isSelf = Boolean(
      session?.sessionTicket &&
        (acc.profile.id === session.playerId ||
          acc.profile.nickNormalized === session.playerId ||
          (session.playfabId && acc.profile.playfabId === session.playfabId)),
    );
    if (isSelf && session?.sessionTicket) {
      await pushProfileToPlayFab(acc, session.sessionTicket);
    } else if (!isSpecialAdminAccount(acc.profile)) {
      const cloudKey = getStudentRosterCloudKey(acc.profile);
      await pushRosterUpdatesInBatches({
        [cloudKey]: buildStudentRosterCloudEntry(acc, cfg),
      });
    }
  }

  return { success: true };
}

/**
 * Concede medalha de robô especial (Ametista ou Carmesim) ao jogador ativo da sessão.
 */
export async function grantSpecialRobotMedal(
  medalId: "m_rpg_ametista" | "m_rpg_carmesim",
): Promise<{ success: boolean; medal?: MedalDefinition; profile?: PlayerProfile }> {
  const session = loadStoredSession();
  if (!session) return { success: false };
  if (isPlayFabConfigured() && !hasValidCloudSessionTicket()) return { success: false };
  const cfg = loadAdminConfig();
  const allMedals = getAllAvailableMedals(cfg.customMedals);
  const def = allMedals.find((m) => m.id === medalId);
  if (!def) return { success: false };
  const res = await grantPlayerMedalManually(session.playerId, def);
  const active = getActiveAccount();
  return { success: res.success, medal: def, profile: active?.profile };
}

export type SpaceQuestMedalId =
  | "sq_safira"
  | "sq_ametista"
  | "sq_rubi"
  | "sq_ambar"
  | "sq_hourglass_3x"
  | "sq_shield_2x"
  | "sq_divine_luck"
  | "sq_purist_pilot";

/**
 * Concede medalha especial de conquista ou aura no Space Quest.
 */
export async function grantSpaceQuestAuraMedal(
  medalId: SpaceQuestMedalId,
): Promise<{ success: boolean; medal?: MedalDefinition; profile?: PlayerProfile }> {
  const session = loadStoredSession();
  if (!session) return { success: false };
  if (isPlayFabConfigured() && !hasValidCloudSessionTicket()) return { success: false };
  const cfg = loadAdminConfig();
  const allMedals = getAllAvailableMedals(cfg.customMedals);
  const def = allMedals.find((m) => m.id === medalId);
  if (!def) return { success: false };
  const res = await grantPlayerMedalManually(session.playerId, def);
  const active = getActiveAccount();
  return { success: res.success, medal: def, profile: active?.profile };
}

/**
 * Deduz a taxa fixa de 5 pontos ranqueados para compra de entrada extra (após esgotar as 10 grátis).
 */
export async function deductPaidTournamentPoints(
  playerId: string,
  points = 5,
): Promise<{ ok: boolean; success: boolean; newPoints: number; error?: string }> {
  const reg = loadRegistry();
  const key =
    (reg[playerId] ? playerId : null) ??
    Object.keys(reg).find(
      (k) => reg[k]?.profile?.id === playerId || reg[k]?.profile?.nickNormalized === playerId,
    );
  const acc = key ? reg[key] : undefined;
  if (!key || !acc) {
    return { ok: false, success: false, newPoints: 0, error: "Jogador não encontrado." };
  }

  const todayKey = getAuthoritativeDateKey();
  const usedToday =
    acc.profile.dailyXpDate === todayKey ? Math.max(0, acc.profile.dailyTournamentEntries ?? 0) : 0;
  if (usedToday >= TOURNAMENT_DAILY_ENTRIES_LIMIT) {
    return {
      ok: false,
      success: false,
      newPoints: acc.profile.tournamentPoints ?? 0,
      error: `Limite diário de ${TOURNAMENT_DAILY_ENTRIES_LIMIT} partidas ranqueadas atingido hoje.`,
    };
  }

  const safeCost = Math.max(1, Math.floor(Number(points) || 5));
  const currentPoints = Math.max(0, Math.floor(acc.profile.tournamentPoints ?? 0));
  if (currentPoints < safeCost) {
    return {
      ok: false,
      success: false,
      newPoints: currentPoints,
      error: `Pontos insuficientes (possui ${currentPoints}, necessários ${safeCost}).`,
    };
  }

  const newPoints = currentPoints - safeCost;
  const paidLedgerDraft: ScoreLedgerEntry = {
    id: `led_rnk_paid_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    playerId: acc.profile.id || acc.profile.nickNormalized || acc.profile.nick,
    playerNick: acc.profile.nick,
    type: "tournament_pts",
    source: "torneio_semanal",
    amount: -safeCost,
    balanceAfter: newPoints,
    reason: `Entrada Extra Paga na Ranqueada (-${safeCost} pts)`,
    timestamp: new Date().toISOString(),
    metadata: { mode: "torneio_semanal" },
  };
  const nextAcc: StoredAccount = {
    ...acc,
    profile: {
      ...acc.profile,
      tournamentPoints: newPoints,
      tournamentPointsSpentSeason:
        Math.max(0, Math.floor(acc.profile.tournamentPointsSpentSeason ?? 0)) + safeCost,
      tournamentRankId: getTournamentRank(newPoints).currentRank.id,
      dailyXpDate: todayKey,
      dailyTournamentEntries: usedToday,
      scoreLedger: mergePlayerScoreLedgerEntries(
        [acc.profile.scoreLedger, [paidLedgerDraft]],
        80,
      ),
    },
    updatedAt: new Date().toISOString(),
  };

  const session = loadStoredSession();
  const isAdminSessionActive = isSpecialAdminAccount(nextAcc.profile) && isAdminUnlockedSession();
  const isCurrentSession = Boolean(
    session &&
      (nextAcc.profile.nickNormalized === session.playerId ||
        nextAcc.profile.id === session.playerId ||
        (session.playfabId && nextAcc.profile.playfabId === session.playfabId)),
  );
  if (isPlayFabConfigured() && isCurrentSession) {
    if (!session?.sessionTicket || (session.sessionTicket.startsWith("admin-") && !isAdminSessionActive)) {
      return {
        ok: false,
        success: false,
        newPoints: currentPoints,
        error: "Sua sessão expirou (24h). Faça login novamente para entrar na partida paga.",
      };
    }
    try {
      await pushProfileToPlayFab(nextAcc, session.sessionTicket, { requireUserDataSync: true });
    } catch (err) {
      return {
        ok: false,
        success: false,
        newPoints: currentPoints,
        error:
          err instanceof Error && err.message
            ? err.message
            : "Sem conexão com o servidor. Tente novamente.",
      };
    }
  }

  try {
    recordScoreLedgerEntry({
      playerId: paidLedgerDraft.playerId,
      playerNick: paidLedgerDraft.playerNick,
      type: paidLedgerDraft.type,
      source: paidLedgerDraft.source,
      amount: paidLedgerDraft.amount,
      balanceAfter: paidLedgerDraft.balanceAfter,
      reason: paidLedgerDraft.reason,
      metadata: paidLedgerDraft.metadata,
    });
  } catch {
    /* ignore */
  }

  const freshReg = loadRegistry();
  freshReg[key] = nextAcc;
  saveRegistry(freshReg);
  invalidatePioneersCache();
  deductTournamentRecordPoints(nextAcc.profile.nickNormalized || nextAcc.profile.id, newPoints, nextAcc.profile.nick);

  // Opcional: notifica CloudScript autoritativo `SpendRankedPaidEntry` se publicado no PlayFab
  if (isPlayFabConfigured() && session?.sessionTicket && !session.sessionTicket.startsWith("admin-")) {
    void callPlayFabClient(
      "ExecuteCloudScript",
      {
        FunctionName: "SpendRankedPaidEntry",
        FunctionParameter: {
          seasonId: loadAdminConfig().rankedSeasonId ?? 1,
          cost: safeCost,
          newPoints,
        },
        GeneratePlayStreamEvent: false,
      },
      session.sessionTicket,
    ).catch(() => {});
  }

  return { ok: true, success: true, newPoints };
}

/**
 * Sets player's class letter (Turma A-F) initially if not chosen during sign up.
 */
export async function playfabSetInitialTurma(turma: TurmaCode): Promise<PlayerProfile | null> {
  const session = loadStoredSession();
  if (!session) return null;
  const reg = loadRegistry();
  const acc = reg[session.playerId];
  if (!acc) return null;

  // Regular players can only set their turma if it wasn't already set
  if (acc.profile.turma && !acc.profile.isAdmin) {
    return acc.profile;
  }

  acc.profile.turma = turma;
  acc.updatedAt = new Date().toISOString();
  reg[session.playerId] = acc;
  saveRegistry(reg);
  invalidatePioneersCache();
  syncLocalBrowserFromAccount(acc);
  await pushProfileToPlayFab(acc, session.sessionTicket);
  return acc.profile;
}

/**
 * Allows a regular player to set their School, Grade (Série) and Turma ONE TIME if they left them
 * unset ("Nenhuma" or null) when creating their profile. Once selected, these fields become fixed
 * and can only be modified by the Administrator (ADM).
 */
export async function playfabCompleteInitialSchoolSetup(args: {
  school?: string;
  grade?: string | null;
  turma?: TurmaCode | null;
}): Promise<{ profile: PlayerProfile | null; error: string | null }> {
  const session = loadStoredSession();
  if (!session) {
    return { profile: null, error: "Você precisa estar logado para atualizar seu perfil." };
  }
  const reg = loadRegistry();
  const acc = reg[session.playerId];
  if (!acc) {
    return { profile: null, error: "Perfil não encontrado." };
  }

  const p = acc.profile;
  const resolvedStage = stageForProfile(p).id;
  const isOver15 = resolvedStage === "etapa_3";
  const isOlderEtapa1 = resolvedStage === "etapa_2";

  if (isOver15) {
    return {
      profile: p,
      error: "Para participantes da 3ª Etapa (Comunidade), não há vínculo com escolas ou séries do ensino fundamental.",
    };
  }

  const schoolAlreadyLocked = Boolean(p.school && p.school !== "Nenhuma");
  const gradeAlreadyLocked = Boolean(p.grade);
  const turmaAlreadyLocked = Boolean(p.turma);

  // 1. School (only if not yet selected)
  if (!schoolAlreadyLocked && args.school && args.school !== "Nenhuma") {
    if (isOlderEtapa1 && is5thGradeSchool(args.school)) {
      return {
        profile: p,
        error: "Alunos da 2ª Etapa (6º ao 9º ano) não podem selecionar escolas de 5º ano.",
      };
    }
    p.school = args.school;
  }

  // 2. Grade / Série (only if not yet selected)
  if (!gradeAlreadyLocked) {
    if (is5thGradeSchool(p.school)) {
      p.grade = "5º ano";
    } else if (schoolNeedsGrade(p.school)) {
      if (args.grade) {
        p.grade = args.grade;
      }
    }
  }

  // 3. Turma (only if not yet selected and school is an official SEMED school)
  if (!turmaAlreadyLocked && args.turma && isOfficialSemedSchool(p.school)) {
    p.turma = args.turma;
  }

  acc.updatedAt = new Date().toISOString();
  reg[session.playerId] = acc;
  saveRegistry(reg);
  invalidatePioneersCache();
  syncLocalBrowserFromAccount(acc);
  await pushProfileToPlayFab(acc, session.sessionTicket);

  return { profile: acc.profile, error: null };
}

/**
 * Submits a request to the ADM to change the student's class (Turma A-F).
 */
export async function playfabRequestTurmaChange(
  requestedTurma: TurmaCode,
): Promise<PlayerProfile | null> {
  const session = loadStoredSession();
  if (!session) return null;
  const reg = loadRegistry();
  const acc = reg[session.playerId];
  if (!acc) return null;

  acc.profile.pendingTurmaRequest = requestedTurma;
  acc.updatedAt = new Date().toISOString();
  reg[session.playerId] = acc;
  saveRegistry(reg);
  invalidatePioneersCache();
  syncLocalBrowserFromAccount(acc);
  await pushProfileToPlayFab(acc, session.sessionTicket);

  createTurmaChangeRequest({
    playerId: acc.profile.id,
    playerNick: acc.profile.nick,
    playerFullName: acc.profile.full_name,
    school: acc.profile.school,
    grade: acc.profile.grade,
    currentTurma: acc.profile.turma ?? null,
    requestedTurma,
  });

  return acc.profile;
}

/**
 * Approves a student's class change request in the ADM panel.
 */
export async function playfabApproveTurmaRequest(requestId: string): Promise<boolean> {
  const resolved = resolveTurmaChangeRequest(requestId, "aprovada");
  if (!resolved) return false;

  const reg = loadRegistry();
  for (const key of Object.keys(reg)) {
    const acc = reg[key];
    if (acc.profile.id === resolved.playerId || acc.profile.nick === resolved.playerNick) {
      acc.profile.turma = resolved.requestedTurma;
      acc.profile.pendingTurmaRequest = null;
      acc.updatedAt = new Date().toISOString();
      reg[key] = acc;
      saveRegistry(reg);
  invalidatePioneersCache();
      break;
    }
  }
  return true;
}

/**
 * Rejects a student's class change request in the ADM panel.
 */
export async function playfabRejectTurmaRequest(requestId: string): Promise<boolean> {
  const resolved = resolveTurmaChangeRequest(requestId, "recusada");
  if (!resolved) return false;

  const reg = loadRegistry();
  for (const key of Object.keys(reg)) {
    const acc = reg[key];
    if (acc.profile.id === resolved.playerId || acc.profile.nick === resolved.playerNick) {
      acc.profile.pendingTurmaRequest = null;
      acc.updatedAt = new Date().toISOString();
      reg[key] = acc;
      saveRegistry(reg);
  invalidatePioneersCache();
      break;
    }
  }
  return true;
}

/**
 * Finds a player's public profile by ID or Nick for inspect modal
 */
export function getPlayerPublicProfile(identifier: string): PlayerProfile | null {
  const cfg = checkAndApplyScheduledReset();
  const reg = loadRegistryReadOnly();
  const clean = identifier.trim().toLowerCase();
  const cleanStripped = clean.replace(/^stu_/, "");
  for (const acc of Object.values(reg)) {
    const p = acc.profile;
    const pId = p.id.toLowerCase();
    const pPfId = (p.playfabId || "").toLowerCase();
    const pNorm = (p.nickNormalized || "").toLowerCase();
    const pNick = p.nick.toLowerCase();
    if (
      pId === clean ||
      pId === cleanStripped ||
      (pPfId && (pPfId === clean || pPfId === cleanStripped)) ||
      pNorm === clean ||
      pNorm === cleanStripped ||
      pNick === clean ||
      pNick === cleanStripped ||
      pNick.replace(/[^a-z0-9_]/g, "") === cleanStripped
    ) {
      const aligned = ensurePlayerSeasonAlignedReadOnly(acc, cfg);
      const lastKnownActivityAt = computeAccountLastKnownActivityIso(aligned.profile, aligned.stats);
      return lastKnownActivityAt && lastKnownActivityAt !== aligned.profile.lastKnownActivityAt
        ? { ...aligned.profile, lastKnownActivityAt }
        : aligned.profile;
    }
  }
  return null;
}

/**
 * Fetches and merges only a single student's cloud profile & stats (O(1) calls),
 * avoiding full-roster GetSharedGroupData + N+1 GetUserData bursts when opening a profile.
 */
export async function syncSinglePlayerFromPlayFab(identifier: string): Promise<PlayerProfile | null> {
  const localProfile = getPlayerPublicProfile(identifier);
  const rawStoredTicket = loadStoredSession()?.sessionTicket;
  const ticket =
    (await getAdminPlayFabTicket()) ??
    (rawStoredTicket && !rawStoredTicket.startsWith("admin-") ? rawStoredTicket : undefined) ??
    (await getViewerPlayFabTicket());
  if (!ticket || !isPlayFabConfigured()) {
    return localProfile;
  }

  const slug = localProfile
    ? localProfile.nickNormalized || nickSlug(localProfile.nick)
    : nickSlug(identifier.trim().replace(/^stu_/, ""));

  if (!slug) return localProfile;

  try {
    const cloudKey = getStudentRosterCloudKey(slug);
    const knownPfId = localProfile?.playfabId;

    const [rosterRes, userDataRes] = await Promise.allSettled([
      callPlayFabClient<{ Data?: Record<string, { Value: string; LastUpdated?: string }> }>(
        "GetSharedGroupData",
        { SharedGroupId: ROSTER_SHARED_GROUP_ID, Keys: [cloudKey] },
        ticket,
      ),
      knownPfId
        ? callPlayFabClient<{ Data?: Record<string, { Value: string; LastUpdated?: string }> }>(
            "GetUserData",
            { PlayFabId: knownPfId, Keys: ["PlayerProfile", "GameStats", "PresenceHeartbeat"] },
            ticket,
          )
        : Promise.resolve(null),
    ]);

    let cloudProfile: Partial<PlayerProfile> | undefined;
    let cloudStats: GameStatRow[] | undefined;
    let udProfileLastUpdated: string | undefined;

    if (rosterRes.status === "fulfilled") {
      const rawVal = rosterRes.value.data?.Data?.[cloudKey]?.Value;
      if (rawVal) {
        try {
          const parsed = JSON.parse(rawVal) as Partial<PlayerProfile> & { stats?: GameStatRow[] };
          cloudProfile = parsed;
          if (Array.isArray(parsed.stats)) cloudStats = parsed.stats;
        } catch {
          /* ignore malformed roster JSON */
        }
      }
    }

    if (userDataRes.status === "fulfilled" && userDataRes.value?.data?.Data) {
      const ud = userDataRes.value.data.Data;
      if (ud.PresenceHeartbeat?.Value) {
        applyRemotePresenceHeartbeat(ud.PresenceHeartbeat.Value, ud.PresenceHeartbeat.LastUpdated);
      }
      if (ud.PlayerProfile?.Value) {
        udProfileLastUpdated = ud.PlayerProfile.LastUpdated;
        try {
          const udProf = JSON.parse(ud.PlayerProfile.Value) as Partial<PlayerProfile> & { updatedAt?: string };
          const rosterUpdatedAt = (cloudProfile as { updatedAt?: string } | undefined)?.updatedAt;
          const rosterTs = rosterUpdatedAt ? Date.parse(rosterUpdatedAt) : 0;
          const udTs = udProf.updatedAt
            ? Date.parse(udProf.updatedAt)
            : udProfileLastUpdated
              ? Date.parse(udProfileLastUpdated)
              : 0;
          const mergedActiveSess = pickLatestIsoTimestamp(
            cloudProfile?.activeSessionUpdatedAt,
            udProf.activeSessionUpdatedAt,
          );
          const mergedLastKnown = pickLatestIsoTimestamp(
            cloudProfile?.lastKnownActivityAt,
            udProf.lastKnownActivityAt,
            mergedActiveSess,
            udProfileLastUpdated,
          );
          const mergedCloudCards: Record<string, number> = {};
          for (const src of [cloudProfile?.cards, udProf.cards]) {
            if (!src || typeof src !== "object") continue;
            for (const [ck, cv] of Object.entries(src)) {
              const qty = Math.max(0, Math.floor(Number(cv) || 0));
              if (qty > 0) mergedCloudCards[ck] = Math.max(mergedCloudCards[ck] ?? 0, qty);
            }
          }
          cloudProfile = cloudProfile
            ? {
                ...(rosterTs > udTs ? { ...udProf, ...cloudProfile } : { ...cloudProfile, ...udProf }),
                xp: Math.max(cloudProfile.xp ?? 0, udProf.xp ?? 0),
                seasonXp: Math.max(cloudProfile.seasonXp ?? 0, udProf.seasonXp ?? 0),
                level: Math.max(cloudProfile.level ?? 1, udProf.level ?? 1),
                matchesPlayed: Math.max(cloudProfile.matchesPlayed ?? 0, udProf.matchesPlayed ?? 0),
                wins: Math.max(cloudProfile.wins ?? 0, udProf.wins ?? 0),
                careerPoints: Math.max(cloudProfile.careerPoints ?? 0, udProf.careerPoints ?? 0),
                pointsSpentTotal: Math.max(cloudProfile.pointsSpentTotal ?? 0, udProf.pointsSpentTotal ?? 0),
                pointsBalance: (() => {
                  const mCareer = Math.max(cloudProfile.careerPoints ?? 0, udProf.careerPoints ?? 0);
                  const mPtsSpent = Math.max(cloudProfile.pointsSpentTotal ?? 0, udProf.pointsSpentTotal ?? 0);
                  if (mPtsSpent > 0) return Math.max(0, mCareer - mPtsSpent);
                  return Math.max(cloudProfile.pointsBalance ?? 0, udProf.pointsBalance ?? 0);
                })(),
                lifetimeCoins: Math.max(
                  cloudProfile.lifetimeCoins ?? 0,
                  udProf.lifetimeCoins ?? 0,
                  (cloudProfile.coins ?? 0) + (cloudProfile.coinsSpentTotal ?? 0),
                  (udProf.coins ?? 0) + (udProf.coinsSpentTotal ?? 0),
                ),
                coinsSpentTotal: Math.max(
                  cloudProfile.coinsSpentTotal ?? 0,
                  udProf.coinsSpentTotal ?? 0,
                ),
                coins: (() => {
                  const ml = Math.max(
                    cloudProfile.lifetimeCoins ?? 0,
                    udProf.lifetimeCoins ?? 0,
                    (cloudProfile.coins ?? 0) + (cloudProfile.coinsSpentTotal ?? 0),
                    (udProf.coins ?? 0) + (udProf.coinsSpentTotal ?? 0),
                  );
                  const ms = Math.max(
                    cloudProfile.coinsSpentTotal ?? 0,
                    udProf.coinsSpentTotal ?? 0,
                  );
                  return Math.max(0, ml - ms);
                })(),
                dailyCheckInCount: Math.max(
                  cloudProfile.dailyCheckInCount ?? 0,
                  udProf.dailyCheckInCount ?? 0,
                ),
                dailyMissionsCompleted: Math.max(
                  cloudProfile.dailyMissionsCompleted ?? 0,
                  udProf.dailyMissionsCompleted ?? 0,
                ),
                weeklyMissionsCompleted: Math.max(
                  cloudProfile.weeklyMissionsCompleted ?? 0,
                  udProf.weeklyMissionsCompleted ?? 0,
                ),
                lastDailyRewardClaimDate:
                  [cloudProfile.lastDailyRewardClaimDate, udProf.lastDailyRewardClaimDate]
                    .filter((d): d is string => Boolean(d))
                    .sort()
                    .pop(),
                retroactiveMedalCoinsGrantedAt:
                  cloudProfile.retroactiveMedalCoinsGrantedAt ?? udProf.retroactiveMedalCoinsGrantedAt,
                retroactiveDay1GrantedAt:
                  cloudProfile.retroactiveDay1GrantedAt ?? udProf.retroactiveDay1GrantedAt,
                tournamentMedals: mergeTournamentMedalsList(
                  cloudProfile.tournamentMedals,
                  udProf.tournamentMedals,
                ),
                coinRewardedMedalIds: (() => {
                  const out: Record<string, number> = {};
                  for (const src of [cloudProfile.coinRewardedMedalIds, udProf.coinRewardedMedalIds]) {
                    if (!src || typeof src !== "object") continue;
                    for (const [mId, cnt] of Object.entries(src)) {
                      out[mId] = Math.max(out[mId] ?? 0, Number(cnt) || 0);
                    }
                  }
                  return Object.keys(out).length > 0 ? out : undefined;
                })(),
                dailyMissionProgress: mergeDailyMissionProgress(
                  cloudProfile.dailyMissionProgress,
                  udProf.dailyMissionProgress,
                ),
                weeklyMissionProgress: mergeWeeklyMissionProgress(
                  cloudProfile.weeklyMissionProgress,
                  udProf.weeklyMissionProgress,
                ),
                packsOpenedTotal: Math.max(cloudProfile.packsOpenedTotal ?? 0, udProf.packsOpenedTotal ?? 0),
                chestsOpenedTotal: Math.max(cloudProfile.chestsOpenedTotal ?? 0, udProf.chestsOpenedTotal ?? 0),
                unopenedPacks:
                  (udProf.packsOpenedTotal ?? 0) > (cloudProfile.packsOpenedTotal ?? 0)
                    ? (udProf.unopenedPacks ?? cloudProfile.unopenedPacks ?? {})
                    : (cloudProfile.packsOpenedTotal ?? 0) > (udProf.packsOpenedTotal ?? 0)
                      ? (cloudProfile.unopenedPacks ?? udProf.unopenedPacks ?? {})
                      : rosterTs > udTs
                        ? (cloudProfile.unopenedPacks ?? udProf.unopenedPacks ?? {})
                        : (udProf.unopenedPacks ?? cloudProfile.unopenedPacks ?? {}),
                unopenedChests:
                  (udProf.chestsOpenedTotal ?? 0) > (cloudProfile.chestsOpenedTotal ?? 0)
                    ? (udProf.unopenedChests ?? cloudProfile.unopenedChests ?? {})
                    : (cloudProfile.chestsOpenedTotal ?? 0) > (udProf.chestsOpenedTotal ?? 0)
                      ? (cloudProfile.unopenedChests ?? udProf.unopenedChests ?? {})
                      : rosterTs > udTs
                        ? (cloudProfile.unopenedChests ?? udProf.unopenedChests ?? {})
                        : (udProf.unopenedChests ?? cloudProfile.unopenedChests ?? {}),
                unlockedAvatars: Array.from(
                  new Set([
                    ...(cloudProfile.unlockedAvatars ?? []),
                    ...(udProf.unlockedAvatars ?? []),
                  ]),
                ),
                unlockedAuras: Array.from(
                  new Set([
                    ...(cloudProfile.unlockedAuras ?? []),
                    ...(udProf.unlockedAuras ?? []),
                  ]),
                ),
                purchasedCosmeticIds: Array.from(
                  new Set([
                    ...(cloudProfile.purchasedCosmeticIds ?? []),
                    ...(udProf.purchasedCosmeticIds ?? []),
                  ]),
                ),
                purchasedPackCounts: mergeMonotonicCountRecords(
                  cloudProfile.purchasedPackCounts,
                  udProf.purchasedPackCounts,
                ),
                storeCoinsSpentByItem: mergeMonotonicCountRecords(
                  cloudProfile.storeCoinsSpentByItem,
                  udProf.storeCoinsSpentByItem,
                ),
                storePurchaseHistory: mergeStorePurchaseHistory(
                  cloudProfile.storePurchaseHistory,
                  udProf.storePurchaseHistory,
                ),
                claimedInboxRewardIds: Array.from(
                  new Set([
                    ...(cloudProfile.claimedInboxRewardIds ?? []),
                    ...(udProf.claimedInboxRewardIds ?? []),
                  ]),
                ),
                claimedInboxRewardTimestamps: mergeInboxRewardTimestamps(
                  cloudProfile.claimedInboxRewardTimestamps,
                  udProf.claimedInboxRewardTimestamps,
                ),
                claimedRankedMilestones: Array.from(
                  new Set([
                    ...(cloudProfile.claimedRankedMilestones ?? []),
                    ...(udProf.claimedRankedMilestones ?? []),
                  ]),
                ),
                claimedPromoCodeIds: Array.from(
                  new Set([
                    ...(cloudProfile.claimedPromoCodeIds ?? []),
                    ...(udProf.claimedPromoCodeIds ?? []),
                  ]),
                ),
                claimedPromoBatchIds: Array.from(
                  new Set([
                    ...(cloudProfile.claimedPromoBatchIds ?? []),
                    ...(udProf.claimedPromoBatchIds ?? []),
                  ]),
                ),
                claimedEventRewardKeys: Array.from(
                  new Set([
                    ...(cloudProfile.claimedEventRewardKeys ?? []),
                    ...(udProf.claimedEventRewardKeys ?? []),
                  ]),
                ),
                achievedLevelsPoints: Array.from(
                  new Set([
                    ...(cloudProfile.achievedLevelsPoints ?? []),
                    ...(udProf.achievedLevelsPoints ?? []),
                  ]),
                ),
                achievedTournamentTiers: Array.from(
                  new Set([
                    ...(cloudProfile.achievedTournamentTiers ?? []),
                    ...(udProf.achievedTournamentTiers ?? []),
                  ]),
                ),
                activeDates: Array.from(
                  new Set([
                    ...(cloudProfile.activeDates ?? []),
                    ...(udProf.activeDates ?? []),
                  ]),
                ).sort(),
                cards: mergedCloudCards,
                dungeonState:
                  cloudProfile.dungeonState || udProf.dungeonState
                    ? mergeDungeonStates(
                        cloudProfile.dungeonState,
                        udProf.dungeonState,
                        rosterTs > udTs,
                        getAuthoritativeNow().getTime(),
                      )
                    : undefined,
                activeSessionUpdatedAt: mergedActiveSess,
                lastKnownActivityAt: mergedLastKnown,
              }
            : {
                ...udProf,
                activeSessionUpdatedAt: mergedActiveSess,
                lastKnownActivityAt: mergedLastKnown,
              };
        } catch {
          /* ignore */
        }
      }
      if (ud.GameStats?.Value) {
        try {
          const udStats = JSON.parse(ud.GameStats.Value) as GameStatRow[];
          if (Array.isArray(udStats)) {
            cloudStats = [...(cloudStats ?? []), ...udStats];
          }
        } catch {
          /* ignore */
        }
      }
    }

    // If neither local nor cloud entry was found by key, fall back to a single lightweight roster sync
    if (!cloudProfile && !localProfile) {
      await syncStudentRosterFromPlayFab(ticket, false, { lightweight: true });
      return getPlayerPublicProfile(identifier);
    }

    if (cloudProfile) {
      const cfg = checkAndApplyScheduledReset();
      const reg = loadRegistry();
      const targetKey =
        Object.keys(reg).find((k) => {
          const p = reg[k]?.profile;
          return p && (p.nickNormalized === slug || p.id === localProfile?.id);
        }) ?? slug;
      const existing = reg[targetKey];

      if (existing) {
        const mergedMedals = new Map<string, PlayerUnlockedMedal>();
        for (const m of [...(existing.profile.unlockedMedals ?? []), ...(cloudProfile.unlockedMedals ?? [])]) {
          if (!m?.medalId) continue;
          const prev = mergedMedals.get(m.medalId);
          if (!prev) mergedMedals.set(m.medalId, { ...m });
          else mergedMedals.set(m.medalId, { ...prev, count: Math.max(prev.count ?? 1, m.count ?? 1) });
        }

        const statMap = new Map<string, GameStatRow>();
        for (const s of [...(existing.stats ?? []), ...(cloudStats ?? [])]) {
          if (!s?.game_id) continue;
          const sBest = sanitizeGameBestScore(s.game_id, s.best_score);
          const sKey = `${s.game_id}__${s.mode || "padrao"}`;
          const cur = statMap.get(sKey);
          if (!cur) statMap.set(sKey, { ...s, best_score: sBest });
          else {
            statMap.set(sKey, {
              ...cur,
              plays: Math.max(cur.plays ?? 0, s.plays ?? 0),
              wins: Math.max(cur.wins ?? 0, s.wins ?? 0),
              flawless_wins: Math.max(cur.flawless_wins ?? 0, s.flawless_wins ?? 0),
              best_score: Math.max(sanitizeGameBestScore(s.game_id, cur.best_score), sBest),
              best_level: Math.max(cur.best_level ?? 1, s.best_level ?? 1),
              last_played_at:
                (s.last_played_at || "") > (cur.last_played_at || "")
                  ? s.last_played_at
                  : cur.last_played_at,
            });
          }
        }

        const mergedStats = Array.from(statMap.values());
        const existingTs = existing.updatedAt ? Date.parse(existing.updatedAt) : 0;
        const cloudUpdatedRaw = (cloudProfile as { updatedAt?: string }).updatedAt;
        const cloudTs = cloudUpdatedRaw
          ? Date.parse(cloudUpdatedRaw)
          : udProfileLastUpdated
            ? Date.parse(udProfileLastUpdated)
            : 0;
        const localIsNewer = existingTs > cloudTs;
        const localPacksOpened = existing.profile.packsOpenedTotal ?? 0;
        const cloudPacksOpened = cloudProfile.packsOpenedTotal ?? 0;
        const localPacksNewer =
          localPacksOpened > cloudPacksOpened ||
          (localPacksOpened === cloudPacksOpened && localIsNewer);
        const localChestsOpened = existing.profile.chestsOpenedTotal ?? 0;
        const cloudChestsOpened = cloudProfile.chestsOpenedTotal ?? 0;
        const localChestsNewer =
          localChestsOpened > cloudChestsOpened ||
          (localChestsOpened === cloudChestsOpened && localIsNewer);
        const mergedCards: Record<string, number> = {};
        for (const src of [existing.profile.cards, cloudProfile.cards]) {
          if (!src || typeof src !== "object") continue;
          for (const [ck, cv] of Object.entries(src)) {
            const qty = Math.max(0, Math.floor(Number(cv) || 0));
            if (qty > 0) mergedCards[ck] = Math.max(mergedCards[ck] ?? 0, qty);
          }
        }
        const mergedActiveSessionUpdatedAt = pickLatestIsoTimestamp(
          existing.profile.activeSessionUpdatedAt,
          cloudProfile.activeSessionUpdatedAt,
        );
        const mergedLastKnownActivityAt = computeAccountLastKnownActivityIso(
          {
            ...existing.profile,
            ...cloudProfile,
            activeSessionUpdatedAt: mergedActiveSessionUpdatedAt,
            lastKnownActivityAt: pickLatestIsoTimestamp(
              existing.profile.lastKnownActivityAt,
              cloudProfile.lastKnownActivityAt,
              mergedActiveSessionUpdatedAt,
            ),
          },
          mergedStats,
          udProfileLastUpdated,
        );

        const mergedBaseProfile: PlayerProfile = localIsNewer
          ? { ...cloudProfile, ...existing.profile }
          : { ...existing.profile, ...cloudProfile };

        reg[targetKey] = ensurePlayerSeasonAligned(
          {
            ...existing,
            updatedAt: localIsNewer ? existing.updatedAt : (cloudUpdatedRaw ?? existing.updatedAt),
            stats: mergedStats,
            profile: {
              ...mergedBaseProfile,
              id: existing.profile.id,
              nick: mergedBaseProfile.nick || existing.profile.nick,
              playfabId: cloudProfile.playfabId || existing.profile.playfabId,
              xp: Math.max(existing.profile.xp ?? 0, cloudProfile.xp ?? 0),
              seasonXp: Math.max(existing.profile.seasonXp ?? 0, cloudProfile.seasonXp ?? 0),
              level: Math.max(existing.profile.level ?? 1, cloudProfile.level ?? 1),
              matchesPlayed: Math.max(existing.profile.matchesPlayed ?? 0, cloudProfile.matchesPlayed ?? 0),
              wins: Math.max(existing.profile.wins ?? 0, cloudProfile.wins ?? 0),
              careerPoints: Math.max(existing.profile.careerPoints ?? 0, cloudProfile.careerPoints ?? 0),
              pointsSpentTotal: Math.max(
                existing.profile.pointsSpentTotal ?? 0,
                cloudProfile.pointsSpentTotal ?? 0,
              ),
              pointsBalance: (() => {
                const mCareer = Math.max(
                  existing.profile.careerPoints ?? 0,
                  cloudProfile.careerPoints ?? 0,
                );
                const mPtsSpent = Math.max(
                  existing.profile.pointsSpentTotal ?? 0,
                  cloudProfile.pointsSpentTotal ?? 0,
                );
                if (mPtsSpent > 0) return Math.max(0, mCareer - mPtsSpent);
                return Math.max(existing.profile.pointsBalance ?? 0, cloudProfile.pointsBalance ?? 0);
              })(),
              coins: (() => {
                const mLifetime = Math.max(
                  existing.profile.lifetimeCoins ?? 0,
                  cloudProfile.lifetimeCoins ?? 0,
                  (existing.profile.coins ?? 0) + (existing.profile.coinsSpentTotal ?? 0),
                  (cloudProfile.coins ?? 0) + (cloudProfile.coinsSpentTotal ?? 0),
                );
                const mSpent = Math.max(
                  existing.profile.coinsSpentTotal ?? 0,
                  cloudProfile.coinsSpentTotal ?? 0,
                );
                return Math.max(0, mLifetime - mSpent);
              })(),
              lifetimeCoins: Math.max(
                existing.profile.lifetimeCoins ?? 0,
                cloudProfile.lifetimeCoins ?? 0,
                (existing.profile.coins ?? 0) + (existing.profile.coinsSpentTotal ?? 0),
                (cloudProfile.coins ?? 0) + (cloudProfile.coinsSpentTotal ?? 0),
              ),
              coinsSpentTotal: Math.max(
                existing.profile.coinsSpentTotal ?? 0,
                cloudProfile.coinsSpentTotal ?? 0,
              ),
              dailyCheckInCount: Math.max(
                existing.profile.dailyCheckInCount ?? 0,
                cloudProfile.dailyCheckInCount ?? 0,
              ),
              dailyMissionsCompleted: Math.max(
                existing.profile.dailyMissionsCompleted ?? 0,
                cloudProfile.dailyMissionsCompleted ?? 0,
              ),
              weeklyMissionsCompleted: Math.max(
                existing.profile.weeklyMissionsCompleted ?? 0,
                cloudProfile.weeklyMissionsCompleted ?? 0,
              ),
              dailyXpDate: [existing.profile.dailyXpDate, cloudProfile.dailyXpDate]
                .filter((d): d is string => Boolean(d))
                .sort()
                .pop(),
              dailyXp: (() => {
                const latestDate = [existing.profile.dailyXpDate, cloudProfile.dailyXpDate]
                  .filter((d): d is string => Boolean(d))
                  .sort()
                  .pop();
                if (!latestDate) {
                  return Math.max(existing.profile.dailyXp ?? 0, cloudProfile.dailyXp ?? 0);
                }
                return Math.max(
                  existing.profile.dailyXpDate === latestDate ? (existing.profile.dailyXp ?? 0) : 0,
                  cloudProfile.dailyXpDate === latestDate ? (cloudProfile.dailyXp ?? 0) : 0,
                );
              })(),
              x1Matches: Math.max(existing.profile.x1Matches ?? 0, cloudProfile.x1Matches ?? 0),
              x1Wins: Math.max(existing.profile.x1Wins ?? 0, cloudProfile.x1Wins ?? 0),
              x1Losses: Math.max(existing.profile.x1Losses ?? 0, cloudProfile.x1Losses ?? 0),
              x1Draws: Math.max(existing.profile.x1Draws ?? 0, cloudProfile.x1Draws ?? 0),
              x1BestWinStreak: Math.max(
                existing.profile.x1BestWinStreak ?? 0,
                cloudProfile.x1BestWinStreak ?? 0,
              ),
              lastDailyLoginPointsDate: [
                existing.profile.lastDailyLoginPointsDate,
                cloudProfile.lastDailyLoginPointsDate,
              ]
                .filter((d): d is string => Boolean(d))
                .sort()
                .pop(),
              lastDailyFirstGamePointsDate: [
                existing.profile.lastDailyFirstGamePointsDate,
                cloudProfile.lastDailyFirstGamePointsDate,
              ]
                .filter((d): d is string => Boolean(d))
                .sort()
                .pop(),
              activeDates: Array.from(
                new Set([
                  ...(existing.profile.activeDates ?? []),
                  ...(cloudProfile.activeDates ?? []),
                ]),
              ).sort(),
              achievedLevelsPoints: Array.from(
                new Set([
                  ...(existing.profile.achievedLevelsPoints ?? []),
                  ...(cloudProfile.achievedLevelsPoints ?? []),
                ]),
              ),
              achievedTournamentTiers: Array.from(
                new Set([
                  ...(existing.profile.achievedTournamentTiers ?? []),
                  ...(cloudProfile.achievedTournamentTiers ?? []),
                ]),
              ),
              claimedPromoCodeIds: Array.from(
                new Set([
                  ...(existing.profile.claimedPromoCodeIds ?? []),
                  ...(cloudProfile.claimedPromoCodeIds ?? []),
                ]),
              ),
              claimedPromoBatchIds: Array.from(
                new Set([
                  ...(existing.profile.claimedPromoBatchIds ?? []),
                  ...(cloudProfile.claimedPromoBatchIds ?? []),
                ]),
              ),
              claimedEventRewardKeys: Array.from(
                new Set([
                  ...(existing.profile.claimedEventRewardKeys ?? []),
                  ...(cloudProfile.claimedEventRewardKeys ?? []),
                ]),
              ),
              lastDailyRewardClaimDate:
                [existing.profile.lastDailyRewardClaimDate, cloudProfile.lastDailyRewardClaimDate]
                  .filter((d): d is string => Boolean(d))
                  .sort()
                  .pop(),
              dailyMissionProgress: mergeDailyMissionProgress(
                existing.profile.dailyMissionProgress,
                cloudProfile.dailyMissionProgress,
              ),
              weeklyMissionProgress: mergeWeeklyMissionProgress(
                existing.profile.weeklyMissionProgress,
                cloudProfile.weeklyMissionProgress,
              ),
              retroactiveMedalCoinsGrantedAt:
                existing.profile.retroactiveMedalCoinsGrantedAt ??
                cloudProfile.retroactiveMedalCoinsGrantedAt,
              retroactiveDay1GrantedAt:
                existing.profile.retroactiveDay1GrantedAt ??
                cloudProfile.retroactiveDay1GrantedAt,
              tournamentMedals: mergeTournamentMedalsList(
                existing.profile.tournamentMedals,
                cloudProfile.tournamentMedals,
              ),
              coinRewardedMedalIds: (() => {
                const out: Record<string, number> = {};
                for (const src of [
                  existing.profile.coinRewardedMedalIds,
                  cloudProfile.coinRewardedMedalIds,
                ]) {
                  if (!src || typeof src !== "object") continue;
                  for (const [mId, cnt] of Object.entries(src)) {
                    out[mId] = Math.max(out[mId] ?? 0, Number(cnt) || 0);
                  }
                }
                return Object.keys(out).length > 0 ? out : undefined;
              })(),
              seasonMedalBaseline:
                existing.profile.seasonMedalBaseline ?? cloudProfile.seasonMedalBaseline,
              packsOpenedTotal: Math.max(
                existing.profile.packsOpenedTotal ?? 0,
                cloudProfile.packsOpenedTotal ?? 0,
              ),
              chestsOpenedTotal: Math.max(
                existing.profile.chestsOpenedTotal ?? 0,
                cloudProfile.chestsOpenedTotal ?? 0,
              ),
              cards: mergedCards,
              unopenedPacks: localPacksNewer
                ? (existing.profile.unopenedPacks ?? cloudProfile.unopenedPacks ?? {})
                : (cloudProfile.unopenedPacks ?? existing.profile.unopenedPacks ?? {}),
              unopenedChests: localChestsNewer
                ? (existing.profile.unopenedChests ?? cloudProfile.unopenedChests ?? {})
                : (cloudProfile.unopenedChests ?? existing.profile.unopenedChests ?? {}),
              dungeonState:
                existing.profile.dungeonState || cloudProfile.dungeonState
                  ? mergeDungeonStates(
                      existing.profile.dungeonState,
                      cloudProfile.dungeonState,
                      localIsNewer,
                      getAuthoritativeNow().getTime(),
                    )
                  : undefined,
              claimedInboxRewardIds: Array.from(
                new Set([
                  ...(existing.profile.claimedInboxRewardIds ?? []),
                  ...(cloudProfile.claimedInboxRewardIds ?? []),
                ]),
              ),
              claimedInboxRewardTimestamps: mergeInboxRewardTimestamps(
                existing.profile.claimedInboxRewardTimestamps,
                cloudProfile.claimedInboxRewardTimestamps,
              ),
              claimedRankedMilestones: Array.from(
                new Set([
                  ...(existing.profile.claimedRankedMilestones ?? []),
                  ...(cloudProfile.claimedRankedMilestones ?? []),
                ]),
              ),
              purchasedCosmeticIds: Array.from(
                new Set([
                  ...(existing.profile.purchasedCosmeticIds ?? []),
                  ...(cloudProfile.purchasedCosmeticIds ?? []),
                ]),
              ),
              purchasedPackCounts: mergeMonotonicCountRecords(
                existing.profile.purchasedPackCounts,
                cloudProfile.purchasedPackCounts,
              ),
              storeCoinsSpentByItem: mergeMonotonicCountRecords(
                existing.profile.storeCoinsSpentByItem,
                cloudProfile.storeCoinsSpentByItem,
              ),
              storePurchaseHistory: mergeStorePurchaseHistory(
                existing.profile.storePurchaseHistory,
                cloudProfile.storePurchaseHistory,
              ),
              unlockedAvatars: Array.from(
                new Set([
                  ...(existing.profile.unlockedAvatars ?? []),
                  ...(cloudProfile.unlockedAvatars ?? []),
                ]),
              ),
              equippedAvatar: localIsNewer
                ? (existing.profile.equippedAvatar ?? cloudProfile.equippedAvatar)
                : (cloudProfile.equippedAvatar ?? existing.profile.equippedAvatar),
              level5InitialAvatarGrantedId:
                existing.profile.level5InitialAvatarGrantedId ??
                cloudProfile.level5InitialAvatarGrantedId,
              unlockedAuras: Array.from(
                new Set([
                  ...(existing.profile.unlockedAuras ?? []),
                  ...(cloudProfile.unlockedAuras ?? []),
                ]),
              ),
              equippedAuraId: localIsNewer
                ? typeof existing.profile.equippedAuraId === "string"
                  ? existing.profile.equippedAuraId
                  : cloudProfile.equippedAuraId
                : typeof cloudProfile.equippedAuraId === "string"
                  ? cloudProfile.equippedAuraId
                  : existing.profile.equippedAuraId,
              unlockedMedals: Array.from(mergedMedals.values()),
              activeSessionId: (() => {
                if (!existing.profile.activeSessionId) return cloudProfile.activeSessionId;
                if (!cloudProfile.activeSessionId) return existing.profile.activeSessionId;
                const localActTs = existing.profile.activeSessionUpdatedAt
                  ? Date.parse(existing.profile.activeSessionUpdatedAt)
                  : 0;
                const cloudActTs = cloudProfile.activeSessionUpdatedAt
                  ? Date.parse(cloudProfile.activeSessionUpdatedAt)
                  : 0;
                if (
                  Number.isFinite(cloudActTs) &&
                  cloudActTs > (Number.isFinite(localActTs) ? localActTs : 0)
                ) {
                  return cloudProfile.activeSessionId;
                }
                return existing.profile.activeSessionId;
              })(),
              activeSessionUpdatedAt: mergedActiveSessionUpdatedAt,
              lastKnownActivityAt: mergedLastKnownActivityAt,
              stats: mergedStats,
            },
          },
          cfg,
        );
        saveRegistry(reg);
        if (loadStoredSession()?.playerId === targetKey) {
          syncLocalBrowserFromAccount(reg[targetKey]);
        }
        invalidatePioneersCache();
        return reg[targetKey].profile;
      }
    }

    return getPlayerPublicProfile(identifier) ?? localProfile;
  } catch {
    return localProfile;
  }
}

export interface MedalsAuditResult {
  auditedStudentsCount: number;
  updatedStudentsCount: number;
  medalsAwardedCount: number;
  medalsRevokedCount: number;
  pointsDeductedTotal: number;
  details: Array<{
    studentId: string;
    nick: string;
    fullName: string;
    school: string;
    medalsAwarded: Array<{ id: string; title: string; rarity: string }>;
    medalsRevoked?: Array<{ id: string; title: string; rarity: string; reason?: string }>;
  }>;
}

/**
 * Realiza uma varredura completa no banco de dados local e na nuvem PlayFab,
 * reavaliando todos os critérios de medalhas (partidas concluídas por jogo, modo ranqueado,
 * exploração, níveis e eventos) e retroatribuindo com integridade quaisquer medalhas pendentes
 * acompanhadas de seus respectivos Pontos de Carreira e XP.
 */
export async function runRetroactiveMedalsAudit(
  optionsOrProgress?:
    | ((info: { current: number; total: number; message: string }) => void)
    | {
        skipCloudSync?: boolean;
        onProgress?: (info: { current: number; total: number; message: string }) => void;
      },
): Promise<MedalsAuditResult> {
  const onProgress =
    typeof optionsOrProgress === "function"
      ? optionsOrProgress
      : optionsOrProgress?.onProgress;
  const skipCloudSync =
    typeof optionsOrProgress === "object" ? Boolean(optionsOrProgress?.skipCloudSync) : false;

  // 0. Captura o estado inicial de medalhas de cada aluno antes de qualquer alinhamento ou sincronização
  const initialUnlockedByPlayer = new Map<string, Set<string>>();
  for (const [k, acc] of Object.entries(loadRegistry())) {
    if (acc?.profile) {
      const pKey = (acc.profile.nickNormalized || acc.profile.id || k).toLowerCase().trim();
      initialUnlockedByPlayer.set(
        pKey,
        new Set(
          (acc.profile.unlockedMedals ?? [])
            .map((m: any) => (typeof m === "string" ? m : (m?.medalId ?? m?.id ?? "")))
            .filter(Boolean),
        ),
      );
    }
  }

  // 1. Sincroniza o elenco escolar com o PlayFab para obter o banco de dados mais atualizado
  if (!skipCloudSync && isPlayFabConfigured()) {
    try {
      onProgress?.({ current: 0, total: 1, message: "Sincronizando elenco escolar com a nuvem PlayFab..." });
      await syncStudentRosterFromPlayFab();
    } catch (err) {
      console.warn("[MedalsAudit] Falha na pré-sincronização do roster:", err);
    }
  }

  const cfg = checkAndApplyScheduledReset();
  const allMedals = getAllAvailableMedals(cfg.customMedals);
  const reg = loadRegistry();
  const keys = Object.keys(reg);
  const total = keys.length;

  let updatedStudentsCount = 0;
  let medalsAwardedCount = 0;
  let medalsRevokedCount = 0;
  let pointsDeductedTotal = 0;
  const details: MedalsAuditResult["details"] = [];
  const cloudRosterUpdates: Record<string, string> = {};

  const currentWeekKey = getCurrentWeekKey();
  const currentSeasonId = cfg.rankedSeasonId ?? 1;
  const currentSeasonKey = `Season_${currentSeasonId}`;

  for (let i = 0; i < total; i++) {
    const key = keys[i];
    const acc = reg[key];
    if (!acc || !acc.profile) continue;

    onProgress?.({
      current: i + 1,
      total,
      message: `Auditando ${acc.profile.nick || acc.profile.full_name} (${i + 1}/${total})...`,
    });

    const pKey = (acc.profile.nickNormalized || acc.profile.id || key).toLowerCase().trim();
    const initialUnlockedSet =
      initialUnlockedByPlayer.get(pKey) ??
      new Set(
        (acc.profile.unlockedMedals ?? [])
          .map((m: any) => (typeof m === "string" ? m : (m?.medalId ?? m?.id ?? "")))
          .filter(Boolean),
      );

    const aligned = ensurePlayerSeasonAligned(acc, cfg, {
      skipPodiumCleanse: true,
      skipMedalPrune: true,
    });
    const isAdminAcc = aligned.profile.isAdmin || isSpecialAdminAccount(aligned.profile);
    if (isAdminAcc) {
      reg[key] = aligned;
      continue;
    }

    const revokedForStudent: Array<{ id: string; title: string; rarity: string; reason?: string }> = [];
    let studentRevokedPoints = 0;
    let studentRevokedXp = 0;

    // 1. Limpeza de tournamentMedals prematuras do torneio aberto
    if (Array.isArray(aligned.profile.tournamentMedals)) {
      aligned.profile.tournamentMedals = aligned.profile.tournamentMedals
        .filter((m): m is any => Boolean(m && typeof m === "object"))
        .map((m) => {
          if (Array.isArray(m.historyWeeks)) {
            const beforeCount = m.historyWeeks.length;
            m.historyWeeks = m.historyWeeks.filter(
              (w: string) => w !== currentWeekKey && w !== currentSeasonKey && w !== "2026-W46",
            );
            const diff = beforeCount - m.historyWeeks.length;
            if (diff > 0) {
              m.count = Math.max(0, (m.count ?? beforeCount) - diff);
            }
          }
          return m;
        })
        .filter(
          (m) => {
            if (!m) return false;
            const isOngoing =
              m.weekKey === currentWeekKey ||
              m.weekKey === "2026-W46" ||
              m.weekKey === currentSeasonKey ||
              String(m.id || "").startsWith("projected_") ||
              (typeof m.label === "string" && m.label.includes("RoboGrid"));
            if (isOngoing) return false;
            if (Array.isArray(m.historyWeeks) && m.historyWeeks.length === 0) return false;
            return (m.count ?? 1) > 0;
          },
        );
    }

    // 2. Torneios passados legítimos (excluindo semana e temporada ativas em aberto)
    const legitimatePastTournaments = Array.isArray(aligned.profile.tournamentMedals)
      ? aligned.profile.tournamentMedals.filter(
          (tm) => {
            if (!tm || !tm.weekKey) return false;
            if (tm.weekKey === currentSeasonKey || tm.weekKey === currentWeekKey || tm.weekKey === "2026-W46") return false;
            if (String(tm.id || "").startsWith("projected_")) return false;
            if (typeof tm.label === "string" && tm.label.includes("RoboGrid")) return false;
            return true;
          },
        )
      : [];

    // 3. Verificação e revogação de medalhas indevidas em unlockedMedals
    const existingUnlocked = Array.isArray(aligned.profile.unlockedMedals)
      ? [...aligned.profile.unlockedMedals]
      : [];

    const keptUnlocked: typeof existingUnlocked = [];

    for (const m of existingUnlocked) {
      if (!m) continue;
      const mId = typeof m === "string" ? m : (m?.medalId ?? (m as any)?.id ?? "");
      if (!mId) continue;

      let isIndevida = false;
      let reason = "";

      if (mId === "tournament_top_1_gold") {
        const hasGold = legitimatePastTournaments.some((tm) => tm.rank === 1);
        if (!hasGold) {
          isIndevida = true;
          reason = "Pódio do Torneio Semanal atribuído antes do encerramento (Ouro)";
        }
      } else if (mId === "tournament_top_2_silver") {
        const hasSilver = legitimatePastTournaments.some((tm) => tm.rank === 2);
        if (!hasSilver) {
          isIndevida = true;
          reason = "Pódio do Torneio Semanal atribuído antes do encerramento (Prata)";
        }
      } else if (mId === "tournament_top_3_bronze") {
        const hasBronze = legitimatePastTournaments.some((tm) => tm.rank === 3);
        if (!hasBronze) {
          isIndevida = true;
          reason = "Pódio do Torneio Semanal atribuído antes do encerramento (Bronze)";
        }
      } else if (mId.startsWith("secret_top5_weeks_")) {
        const requiredWeeks = mId === "secret_top5_weeks_4" ? 4 : 2;
        const totalWeeks = getTop5TotalWeeks({
          ...aligned.profile,
          tournamentMedals: legitimatePastTournaments,
        } as any);
        if (totalWeeks < requiredWeeks) {
          isIndevida = true;
          reason = `Segredo de Top 5 Semanal indevido (${totalWeeks}/${requiredWeeks} semanas concluídas)`;
        }
      } else if (mId.startsWith("secret_top1_consecutive_")) {
        const requiredWeeks = mId === "secret_top1_consecutive_3" ? 3 : 2;
        const count = getTop1ConsecutiveWeeks({
          ...aligned.profile,
          tournamentMedals: legitimatePastTournaments,
        } as any);
        if (count < requiredWeeks) {
          isIndevida = true;
          reason = `Segredo de Top 1 Semanal consecutivo indevido (${count}/${requiredWeeks} semanas)`;
        }
      } else if (mId.startsWith("tour_rank_")) {
        const def = allMedals.find((d) => d.id === mId);
        if (def && def.condition.type === "tournament_rank_mastery") {
          const req = def.condition.threshold ?? 61;
          const actualPts = Math.max(
            aligned.profile.tournamentPoints ?? 0,
            aligned.profile.bestTournamentPoints ?? 0,
          );
          if (actualPts < req) {
            isIndevida = true;
            reason = `Maestria de Torneio indevida (${actualPts}/${req} pts)`;
          }
        }
      }

      if (isIndevida) {
        const def = allMedals.find((d) => d.id === mId);
        const rarity = def?.rarity ?? "bronze";
        const pts = MEDAL_POINTS_REWARDS[rarity] ?? 20;
        const xp = MEDAL_XP_REWARDS[rarity] ?? 10;

        studentRevokedPoints += pts;
        studentRevokedXp += xp;

        revokeCareerPoints(aligned.profile, pts, `Estorno por Varredura: ${def?.title ?? mId}`);
        aligned.profile.xp = Math.max(0, (aligned.profile.xp ?? 0) - xp);
        aligned.profile.seasonXp = Math.max(0, (aligned.profile.seasonXp ?? 0) - xp);

        revokedForStudent.push({
          id: mId,
          title: def?.title ?? mId,
          rarity,
          reason,
        });
      } else {
        keptUnlocked.push(m);
      }
    }

    aligned.profile.unlockedMedals = keptUnlocked;

    if (studentRevokedXp > 0) {
      const syncedAfterRevoke = syncLevelStageProgress({
        xp: aligned.profile.xp,
        lifetimeMatches: aligned.profile.matchesPlayed,
        lifetimeWins: aligned.profile.wins,
        lifetimeDistinctGames: aligned.profile.distinctGamesPlayed ?? 1,
        currentLevel: aligned.profile.level,
        existingStage: aligned.profile.levelStageProgress,
        maxAvailableGames: ALL_GAME_IDS.length,
      });
      aligned.profile.level = syncedAfterRevoke.level;
      aligned.profile.levelStageProgress = syncedAfterRevoke.stageProgress;
    }

    const earned = evaluatePlayerMedals(
      {
        profile: aligned.profile,
        stats: aligned.stats,
        todayXpEarned: aligned.profile.dailyXp,
        streakDays: aligned.profile.streakDays,
        weeklyX1Wins: aligned.profile.weeklyX1Wins,
        enabledGames: cfg.enabledGames,
      },
      allMedals,
    );

    const unlocked = aligned.profile.unlockedMedals ?? [];
    const missingMedals = earned.filter((m) => !unlocked.some((u) => u.medalId === m.id));

    if (missingMedals.length > 0) {
      const nowIso = new Date().toISOString();
      let bonusXp = 0;
      for (const m of missingMedals) {
        unlocked.push({ medalId: m.id, unlockedAt: nowIso });
        const extraXp = MEDAL_XP_REWARDS[m.rarity] ?? 10;
        bonusXp += extraXp;
        const ptsReward = MEDAL_POINTS_REWARDS[m.rarity] ?? 20;
        awardCareerPoints(aligned.profile, ptsReward, `Medalha Retroativa: ${m.title}`);
        const coinsReward =
          cfg.coinRewardsConfig?.medalCoinsByRarity?.[m.rarity] ??
          MEDAL_COINS_REWARDS[m.rarity] ??
          5;
        awardCoins(aligned.profile, coinsReward, `Medalha Retroativa: ${m.title}`, "retroatribuicao");
        aligned.profile.coinRewardedMedalIds = {
          ...(aligned.profile.coinRewardedMedalIds ?? {}),
          [m.id]: Math.max(1, (aligned.profile.coinRewardedMedalIds?.[m.id] ?? 0) + 1),
        };
      }

      aligned.profile.unlockedMedals = unlocked;
      if (bonusXp > 0) {
        aligned.profile.xp += bonusXp;
        aligned.profile.seasonXp = (aligned.profile.seasonXp ?? 0) + bonusXp;
      }
    }

    // Identifica todas as medalhas que foram concedidas retroativamente nesta execução
    const currentUnlocked = aligned.profile.unlockedMedals ?? [];
    const freshlyGrantedMedals = currentUnlocked.filter((m: any) => {
      const mId = typeof m === "string" ? m : (m?.medalId ?? m?.id ?? "");
      return Boolean(mId && !initialUnlockedSet.has(mId));
    });

    const awardedForStudent: Array<{ id: string; title: string; rarity: string }> = [];
    for (const m of freshlyGrantedMedals) {
      const mId = typeof m === "string" ? m : (m?.medalId ?? (m as any)?.id ?? "");
      const def = allMedals.find((d) => d.id === mId);
      awardedForStudent.push({
        id: mId,
        title: def?.title ?? mId,
        rarity: def?.rarity ?? "bronze",
      });
    }

    if (freshlyGrantedMedals.length > 0 || studentRevokedXp > 0) {
      const syncedProg = syncLevelStageProgress({
        xp: aligned.profile.xp,
        lifetimeMatches: aligned.profile.matchesPlayed,
        lifetimeWins: aligned.profile.wins,
        lifetimeDistinctGames: aligned.profile.distinctGamesPlayed ?? 1,
        currentLevel: aligned.profile.level,
        existingStage: aligned.profile.levelStageProgress,
        maxAvailableGames: ALL_GAME_IDS.length,
      });
      aligned.profile.level = syncedProg.level;
      aligned.profile.levelStageProgress = syncedProg.stageProgress;
    }

    const hasChanges = freshlyGrantedMedals.length > 0 || revokedForStudent.length > 0;
    if (hasChanges) {
      const nowIso = new Date().toISOString();
      aligned.updatedAt = nowIso;
      reg[key] = aligned;
      updatedStudentsCount++;
      medalsAwardedCount += freshlyGrantedMedals.length;
      medalsRevokedCount += revokedForStudent.length;
      pointsDeductedTotal += studentRevokedPoints;

      details.push({
        studentId: aligned.profile.id,
        nick: aligned.profile.nick,
        fullName: aligned.profile.full_name || aligned.profile.nick,
        school: aligned.profile.school,
        medalsAwarded: awardedForStudent,
        medalsRevoked: revokedForStudent,
      });

      cloudRosterUpdates[getStudentRosterCloudKey(aligned.profile)] = JSON.stringify({
        ...aligned.profile,
        stats: aligned.stats ?? [],
        updatedAt: nowIso,
      });
      // NUNCA chamar pushProfileToPlayFab(aligned) aqui: o sessionTicket ativo pertence ao ADM logado,
      // o que sobrescreveria o próprio UserData do administrador com os dados dos alunos auditados.
    } else {
      reg[key] = aligned;
    }
  }

  saveRegistry(reg);
  invalidatePioneersCache();

  // Envia as atualizações em massa para a nuvem PlayFab se houver alterações
  if (!skipCloudSync && isPlayFabConfigured() && Object.keys(cloudRosterUpdates).length > 0) {
    try {
      const ticket = (await getAdminPlayFabTicket()) ?? loadStoredSession()?.sessionTicket;
      if (ticket) {
        const entries = Object.entries(cloudRosterUpdates);
        for (let i = 0; i < entries.length; i += 10) {
          const chunk = Object.fromEntries(entries.slice(i, i + 10));
          await callPlayFabClient(
            "UpdateSharedGroupData",
            {
              SharedGroupId: ROSTER_SHARED_GROUP_ID,
              Data: chunk,
              Permission: "Public",
            },
            ticket,
          );
        }
      }
    } catch (err) {
      console.warn("[MedalsAudit] Falha ao enviar atualizações em lote para o SharedGroup:", err);
    }
  }

  return {
    auditedStudentsCount: total,
    updatedStudentsCount,
    medalsAwardedCount,
    medalsRevokedCount,
    pointsDeductedTotal,
    details,
  };
}

export interface StudentsIntegrityAuditResult {
  auditedStudentsCount: number;
  updatedStudentsCount: number;
  matchesCorrectedCount: number;
  winsCorrectedCount: number;
  tournamentResetCount: number;
  medalsRevokedCount: number;
  details: Array<{
    id: string;
    nick: string;
    fullName: string;
    school: string;
    corrections: string[];
  }>;
}

/**
 * Executa uma auditoria preventiva e corretiva profunda em 100% dos alunos cadastrados.
 * - Adota a tabela de jogos (`stats`) como única fonte da verdade para partidas e vitórias.
 * - Elimina contadores fantasmas e recalcula os requisitos de nível em `syncLevelStageProgress`.
 * - Reseta pontos e ranking do Torneio Semanal para alunos com Nível < 3 ou 0 partidas ranqueadas.
 * - Revoga medalhas de torneio indevidas ou com ciclo não finalizado.
 * - Sincroniza em lote com o PlayFab SharedGroup (`ROSTER_SHARED_GROUP_ID`).
 */
export async function runGlobalStudentsIntegrityAudit(
  options?: { skipCloudSync?: boolean },
): Promise<StudentsIntegrityAuditResult> {
  const skipCloudSync = options?.skipCloudSync ?? false;
  const cfg = loadAdminConfig();
  const enabledSet = getEnabledGameIdsSet(cfg.enabledGames);
  const maxAvailableGames = Math.max(1, enabledSet.size);
  const reg = loadRegistry();
  const keys = Object.keys(reg);
  const total = keys.length;
  let updatedStudentsCount = 0;
  let matchesCorrectedCount = 0;
  let winsCorrectedCount = 0;
  let tournamentResetCount = 0;
  let medalsRevokedCount = 0;
  const details: StudentsIntegrityAuditResult["details"] = [];
  const cloudRosterUpdates: Record<string, string> = {};
  const resetTournamentSlugs: Array<{ slug: string; id: string; nick: string }> = [];
  const nowIso = new Date().toISOString();

  for (const key of keys) {
    const acc = reg[key];
    if (!acc || !acc.profile || acc.profile.isAdmin || isSpecialAdminAccount(acc.profile)) {
      continue;
    }

    const p = { ...acc.profile };
    const effectiveStats: GameStatRow[] =
      Array.isArray(acc.stats) && acc.stats.length > 0
        ? [...acc.stats]
        : Array.isArray(p.stats)
          ? [...p.stats]
          : [];

    // Fonte da verdade idêntica a getEffectivePlayerProgression (exclui x1_online e jogos desabilitados)
    const statsMap = aggregateStatsByGame(effectiveStats, cfg.enabledGames);
    const aggregatedRows = Array.from(statsMap.values()).filter((s) => (s.plays ?? 0) > 0);
    const realPlaysSum = aggregatedRows.reduce((sum, s) => sum + Math.max(0, s.plays ?? 0), 0);
    const realWinsSum = aggregatedRows.reduce((sum, s) => sum + Math.max(0, s.wins ?? 0), 0);
    const distinctGamesCount = aggregatedRows.length;
    const x1PlaysSum = effectiveStats
      .filter((s) => s?.mode === "x1_online")
      .reduce((sum, s) => sum + Math.max(0, s?.plays ?? 0), 0);

    const studentCorrections: string[] = [];

    // 1. Alinhamento de partidas e vitórias com base no histórico real comprovado (sem x1_online)
    if (aggregatedRows.length > 0) {
      if ((p.matchesPlayed ?? 0) !== realPlaysSum) {
        studentCorrections.push(`Partidas corrigidas: ${p.matchesPlayed ?? 0} -> ${realPlaysSum}`);
        p.matchesPlayed = realPlaysSum;
        p.totalMatches = realPlaysSum;
        matchesCorrectedCount++;
      }
      if ((p.wins ?? 0) !== realWinsSum) {
        studentCorrections.push(`Vitórias corrigidas: ${p.wins ?? 0} -> ${realWinsSum}`);
        p.wins = realWinsSum;
        winsCorrectedCount++;
      }
      if ((p.distinctGamesPlayed ?? 0) !== distinctGamesCount) {
        p.distinctGamesPlayed = distinctGamesCount;
      }
    }
    if (x1PlaysSum > (p.x1Matches ?? 0)) {
      studentCorrections.push(`Duelos X1 restaurados: ${p.x1Matches ?? 0} -> ${x1PlaysSum}`);
      p.x1Matches = x1PlaysSum;
    }

    // 2. Trava de Torneio Ranqueado EXCLUSIVAMENTE para Alunos abaixo do Nível 3
    // IMPORTANTE: Nunca zerar pontos de alunos Nível 3+ apenas por ausência de `mode === "torneio_semanal"` em `stats`,
    // pois partidas antigas ou sincronizações parciais de stats não devem destruir a pontuação ranqueada legítima.
    const isLevelEligibleForTournament = (p.level ?? 1) >= 3;

    if (!isLevelEligibleForTournament) {
      if (
        (p.tournamentPoints ?? 0) > 0 ||
        (p.bestTournamentPoints ?? 0) > 0 ||
        (p.tournamentRankId && p.tournamentRankId !== "bronze_1")
      ) {
        const prevTourPts = Math.max(0, Math.floor(p.tournamentPoints ?? 0));
        p.tournamentPoints = 0;
        p.bestTournamentPoints = 0;
        p.tournamentRankId = "bronze_1";
        resetTournamentSlugs.push({
          slug: p.nickNormalized || nickSlug(p.nick),
          id: p.id,
          nick: p.nick,
        });
        studentCorrections.push(
          `Pontuação e ranking do Torneio Semanal resetados (${prevTourPts} -> 0 pts / Bronze I) por Nível < 3`,
        );
        if (prevTourPts > 0) {
          try {
            recordScoreLedgerEntry({
              playerId: p.id || p.nickNormalized || p.nick,
              playerNick: p.nick,
              type: "tournament_pts",
              source: "sanitizacao",
              amount: -prevTourPts,
              balanceAfter: 0,
              reason: `Sanitização de Integridade: Nível ${p.level ?? 1} abaixo do mínimo (Nível 3) para a Ranqueada`,
            });
          } catch {
            /* ignore */
          }
        }
        tournamentResetCount++;
      }
    }

    // 3. Revogação de medalhas de torneio indevidas
    if (Array.isArray(p.unlockedMedals)) {
      const beforeMedalLen = p.unlockedMedals.length;
      p.unlockedMedals = p.unlockedMedals.filter((m) => {
        if (!m) return false;
        // Aluno Nível < 3 com medalha de maestria de torneio
        if (
          !isLevelEligibleForTournament &&
          (m.medalId === "tour_master_bronze" ||
            m.medalId === "tour_master_prata" ||
            m.medalId === "tour_master_ouro")
        ) {
          studentCorrections.push(`Medalha de Torneio removida (${m.medalId}): nível incompatível`);
          return false;
        }
        // Revoga medalhas de pódio apenas se não houver medalha de ciclo concluído correspondente
        if (
          m.medalId === "tournament_top_1_gold" ||
          m.medalId === "tournament_top_2_silver" ||
          m.medalId === "tournament_top_3_bronze"
        ) {
          const hasCompletedPodium =
            Array.isArray(p.tournamentMedals) &&
            p.tournamentMedals.some(
              (tm) =>
                Boolean(tm && tm.weekKey) &&
                !String(tm.id || "").startsWith("projected_") &&
                tm.weekKey !== `Season_${cfg.rankedSeasonId ?? 1}`,
            );
          if (!hasCompletedPodium) {
            studentCorrections.push(`Medalha de pódio semanal (${m.medalId}) revogada (sem ciclo concluído)`);
            return false;
          }
        }
        return true;
      });
      if (p.unlockedMedals.length !== beforeMedalLen) {
        medalsRevokedCount += beforeMedalLen - p.unlockedMedals.length;
      }
    }

    // 4. Reavaliação e sincronização do estágio de nível (syncLevelStageProgress)
    const syncedStage = syncLevelStageProgress({
      xp: p.xp ?? 0,
      lifetimeMatches: p.matchesPlayed ?? realPlaysSum,
      lifetimeWins: p.wins ?? realWinsSum,
      lifetimeDistinctGames: p.distinctGamesPlayed ?? distinctGamesCount,
      playedGameIds: aggregatedRows.map((r) => r.game_id),
      currentLevel: p.level,
      existingStage: p.levelStageProgress ?? null,
      maxAvailableGames,
    });

    if (p.level !== syncedStage.level) {
      studentCorrections.push(
        `Nível reavaliado: Nível ${p.level ?? 1} -> Nível ${syncedStage.level}`,
      );
      p.level = syncedStage.level;
    }
    if (JSON.stringify(p.levelStageProgress) !== JSON.stringify(syncedStage.stageProgress)) {
      studentCorrections.push("Requisitos do nível atual recalculados com base nas partidas reais");
      p.levelStageProgress = syncedStage.stageProgress;
    }

    if (studentCorrections.length > 0) {
      updatedStudentsCount++;
      const updatedAcc: StoredAccount = {
        ...acc,
        profile: p,
        stats: effectiveStats,
        updatedAt: nowIso,
      };
      reg[key] = updatedAcc;

      details.push({
        id: p.id,
        nick: p.nick,
        fullName: p.full_name || p.nick,
        school: p.school,
        corrections: studentCorrections,
      });

      cloudRosterUpdates[getStudentRosterCloudKey(p)] = buildStudentRosterCloudEntry(
        updatedAcc,
        cfg,
      );
      // NOTA DE SEGURANÇA: Não chamar `pushProfileToPlayFab(updatedAcc)` no loop global,
      // pois `UpdateUserData` usaria o `sessionTicket` da conta atualmente logada no navegador do ADM
      // (podendo sobrescrever o UserData do próprio ADM/conta de teste com dados de outro aluno).
      // A publicação em lote é enviada diretamente para o SharedGroup `ROSTER_SHARED_GROUP_ID` abaixo.
    }
  }

  if (updatedStudentsCount > 0) {
    saveRegistry(reg);
    invalidatePioneersCache();
  }

  // Envia as atualizações em lote para a nuvem PlayFab se houver alterações
  if (!skipCloudSync && isPlayFabConfigured() && (Object.keys(cloudRosterUpdates).length > 0 || resetTournamentSlugs.length > 0)) {
    try {
      const ticket =
        (await getViewerPlayFabTicket()) ??
        (await getAdminPlayFabTicket()) ??
        loadStoredSession()?.sessionTicket;
      if (ticket) {
        const entries = Object.entries(cloudRosterUpdates);
        for (let i = 0; i < entries.length; i += 10) {
          const chunk = Object.fromEntries(entries.slice(i, i + 10));
          const batchRes = await callPlayFabClient(
            "UpdateSharedGroupData",
            {
              SharedGroupId: ROSTER_SHARED_GROUP_ID,
              Data: chunk,
              Permission: "Public",
            },
            ticket,
          );
          if (batchRes.error) {
            console.warn("[IntegrityAudit] Erro ao publicar lote no Roster:", batchRes.error);
          }
        }

        // Também remove/zera da Ranqueada na nuvem (TOURNAMENT_SEASON_N) qualquer aluno < Nível 3 resetado
        if (resetTournamentSlugs.length > 0) {
          const tourSeasonGroupId = `TOURNAMENT_SEASON_${cfg.rankedSeasonId ?? 1}`;
          const tourRes = await callPlayFabClient<{ Data?: Record<string, { Value: string }> }>(
            "GetSharedGroupData",
            { SharedGroupId: tourSeasonGroupId },
            ticket,
          );
          const groupData = tourRes.data?.Data;
          if (groupData) {
            const keysToRemove: string[] = [];
            const dataUpdates: Record<string, string> = {};
            const targetSlugs = new Set(resetTournamentSlugs.map((x) => x.slug.toLowerCase()));
            const targetIds = new Set(resetTournamentSlugs.map((x) => x.id.toLowerCase()));

            for (const sl of targetSlugs) {
              const rnkKey = `rnk_${sl}`;
              if (groupData[rnkKey]) keysToRemove.push(rnkKey);
            }
            if (groupData.Standings?.Value) {
              try {
                const parsedStandings = JSON.parse(groupData.Standings.Value) as Record<
                  string,
                  { nick?: string; playerId?: string }
                >;
                let standingsChanged = false;
                for (const [sKey, sVal] of Object.entries(parsedStandings)) {
                  const sKeyLow = sKey.toLowerCase();
                  const sNickSlug = sVal?.nick ? nickSlug(sVal.nick) : "";
                  const sPlayerId = sVal?.playerId ? sVal.playerId.toLowerCase() : "";
                  if (
                    targetSlugs.has(sKeyLow) ||
                    targetIds.has(sKeyLow) ||
                    (sNickSlug && targetSlugs.has(sNickSlug)) ||
                    (sPlayerId && (targetIds.has(sPlayerId) || targetSlugs.has(sPlayerId)))
                  ) {
                    delete parsedStandings[sKey];
                    standingsChanged = true;
                  }
                }
                if (standingsChanged) {
                  dataUpdates.Standings = JSON.stringify(parsedStandings);
                }
              } catch {
                /* ignore malformed Standings */
              }
            }
            if (Object.keys(dataUpdates).length > 0) {
              await callPlayFabClient(
                "UpdateSharedGroupData",
                {
                  SharedGroupId: tourSeasonGroupId,
                  Data: dataUpdates,
                },
                ticket,
              );
            }
            if (keysToRemove.length > 0) {
              for (const batch of splitIntoPlayFabKeyBatches(keysToRemove, 10)) {
                await callPlayFabClient(
                  "UpdateSharedGroupData",
                  {
                    SharedGroupId: tourSeasonGroupId,
                    KeysToRemove: batch,
                  },
                  ticket,
                );
              }
            }
          }
        }
      }
    } catch (err) {
      console.warn("[IntegrityAudit] Falha ao enviar atualizações em lote para o SharedGroup:", err);
    }
  }

  return {
    auditedStudentsCount: total,
    updatedStudentsCount,
    matchesCorrectedCount,
    winsCorrectedCount,
    tournamentResetCount,
    medalsRevokedCount,
    details,
  };
}

export interface RankedRecoveryEvaluation {
  eligible: boolean;
  currentPoints: number;
  targetPoints: number;
  delta: number;
  sourceLabel: string;
  isFloorEstimate: boolean;
}

export interface RankedPointsRecoveryResult {
  seasonId: number;
  evaluatedStudentsCount: number;
  recoveredStudentsCount: number;
  totalPointsRestored: number;
  details: Array<{
    id: string;
    nick: string;
    fullName: string;
    school: string;
    previousPoints: number;
    restoredPoints: number;
    restoredRankName: string;
    sourceLabel: string;
    isFloorEstimate: boolean;
  }>;
}

const TIER_MIN_POINTS_FOR_RECOVERY: Record<string, number> = {
  prata: 91,
  ouro: 241,
  platina: 451,
  diamante: 681,
  mestre: 850,
};

/**
 * Avaliador puro (browser-safe) que calcula a maior pontuação ranqueada legítima recuperável
 * para um jogador elegível (Nível 3+ na temporada corrente), cruzando:
 * 1) Snapshot preservado em `TOURNAMENT_SEASON_N` (exata);
 * 2) `UserData` individual no PlayFab (exata);
 * 3) `bestTournamentPoints` no Roster quando `tournamentPoints === 0` sem gasto pago (exata);
 * 4) Provas irreversíveis (marcos `claimedRankedMilestones` da temporada atual, medalhas `tour_master_*` e `achievedTournamentTiers`).
 */
export function computeRecoverableRankedPoints(args: {
  profile: PlayerProfile;
  seasonId: number;
  cloudStandingsPoints?: number | null;
  userDataPoints?: number | null;
  userDataBestPoints?: number | null;
}): RankedRecoveryEvaluation {
  const { profile, seasonId } = args;
  const currentPoints = Math.max(0, Math.floor(profile.tournamentPoints ?? 0));
  const isEligibleLevel = Boolean(profile.isAdmin || (profile.level ?? 1) >= 3);
  const playerSeason = profile.rankedSeasonId ?? seasonId;

  if (!isEligibleLevel || playerSeason !== seasonId) {
    return {
      eligible: false,
      currentPoints,
      targetPoints: currentPoints,
      delta: 0,
      sourceLabel: "",
      isFloorEstimate: false,
    };
  }

  let bestTarget = currentPoints;
  let bestSource = "";
  let isFloorEstimate = false;

  const consider = (pts: number, label: string, floor: boolean) => {
    const clean = Math.max(0, Math.floor(pts));
    if (clean > bestTarget) {
      bestTarget = clean;
      bestSource = label;
      isFloorEstimate = floor;
    }
  };

  // 1. Snapshot preservado em TOURNAMENT_SEASON_N (exata)
  if (typeof args.cloudStandingsPoints === "number" && args.cloudStandingsPoints > 0) {
    consider(args.cloudStandingsPoints, `Snapshot TOURNAMENT_SEASON_${seasonId}`, false);
  }

  // 2. UserData individual no PlayFab (exata)
  if (typeof args.userDataPoints === "number" && args.userDataPoints > 0) {
    consider(args.userDataPoints, "UserData Individual PlayFab", false);
  }
  if (
    currentPoints === 0 &&
    typeof args.userDataBestPoints === "number" &&
    args.userDataBestPoints > 0
  ) {
    consider(args.userDataBestPoints, "Pico UserData Individual PlayFab", false);
  }

  // 3. bestTournamentPoints no Roster quando zerado sem entrada paga
  const paidSpentToday = (profile.dailyTournamentEntries ?? 0) > TOURNAMENT_DAILY_FREE_ENTRIES;
  if (
    currentPoints === 0 &&
    !paidSpentToday &&
    typeof profile.bestTournamentPoints === "number" &&
    profile.bestTournamentPoints > 0
  ) {
    consider(profile.bestTournamentPoints, "Histórico bestTournamentPoints do Roster", false);
  }

  // 4. Provas irreversíveis: marcos resgatados da temporada atual (`S<seasonId>:<rankId>`)
  const milestonePrefix = `S${seasonId}:`;
  if (Array.isArray(profile.claimedRankedMilestones)) {
    for (const key of profile.claimedRankedMilestones) {
      if (typeof key !== "string" || !key.startsWith(milestonePrefix)) continue;
      const rankId = key.slice(milestonePrefix.length);
      const rankDef = TOURNAMENT_RANKS.find((r) => r.id === rankId);
      if (rankDef && rankDef.minPoints > 0) {
        consider(rankDef.minPoints, `Marco Resgatado (${rankDef.name})`, true);
      }
    }
  }

  // 5. Medalhas de maestria `tour_master_*` e `achievedTournamentTiers` (válidos como piso na Temporada #1)
  if (seasonId === 1) {
    if (Array.isArray(profile.unlockedMedals)) {
      const medalFloorById = new Map<string, { title: string; minPoints: number }>();
      for (const info of Object.values(RANKED_MASTERY_MEDAL_BY_RANK)) {
        if (info) medalFloorById.set(info.medalId, { title: info.title, minPoints: info.minPoints });
      }
      for (const m of profile.unlockedMedals) {
        const mId = typeof m === "string" ? m : (m?.medalId ?? (m as any)?.id ?? "");
        const info = mId ? medalFloorById.get(mId) : undefined;
        if (info && info.minPoints > 0) {
          consider(info.minPoints, `Medalha de Maestria (${info.title})`, true);
        }
      }
    }
    if (Array.isArray(profile.achievedTournamentTiers)) {
      for (const tier of profile.achievedTournamentTiers) {
        const floor = TIER_MIN_POINTS_FOR_RECOVERY[String(tier || "").toLowerCase()];
        if (floor && floor > 0) {
          consider(floor, `Liga Alcançada (${String(tier).toUpperCase()})`, true);
        }
      }
    }
  }

  return {
    eligible: true,
    currentPoints,
    targetPoints: bestTarget,
    delta: Math.max(0, bestTarget - currentPoints),
    sourceLabel: bestSource,
    isFloorEstimate,
  };
}

/**
 * Executa a recuperação automática e idempotente de pontos ranqueados perdidos a partir
 * das evidências preservadas no servidor PlayFab (`TOURNAMENT_SEASON_N`, `UserData` individual,
 * `SEMED_STUDENT_ROSTER_V1` e marcos/medalhas comprovados), registrando toda restauração no Extrato.
 */
export async function recoverLostRankedPointsFromCloud(options?: {
  skipCloudSync?: boolean;
}): Promise<RankedPointsRecoveryResult> {
  const skipCloudSync = options?.skipCloudSync ?? false;
  const cfg = loadAdminConfig();
  const seasonId = cfg.rankedSeasonId ?? 1;
  const reg = loadRegistry();
  const keys = Object.keys(reg);

  const cloudStandingsBySlug = new Map<string, number>();
  const userDataBySlug = new Map<string, { tournamentPoints?: number; bestTournamentPoints?: number }>();

  if (!skipCloudSync && isPlayFabConfigured()) {
    const ticket = (await getAdminPlayFabTicket()) ?? (await getViewerPlayFabTicket()) ?? loadStoredSession()?.sessionTicket;
    if (ticket && !ticket.startsWith("admin-")) {
      // 1. Lê TOURNAMENT_SEASON_N (chaves individuais `rnk_*` e legado `Standings`)
      try {
        const tourRes = await callPlayFabClient<{ Data?: Record<string, { Value: string }> }>(
          "GetSharedGroupData",
          { SharedGroupId: `TOURNAMENT_SEASON_${seasonId}` },
          ticket,
        );
        const parsedCloud = parseTournamentSharedGroupRecords(tourRes.data?.Data);
        for (const [canonical, rec] of Object.entries(parsedCloud.records)) {
          const pts = typeof rec.tournamentPoints === "number" ? Math.max(0, rec.tournamentPoints) : 0;
          if (pts > 0) {
            cloudStandingsBySlug.set(canonical, Math.max(cloudStandingsBySlug.get(canonical) ?? 0, pts));
            if (rec.nick) {
              const s = nickSlug(rec.nick);
              cloudStandingsBySlug.set(s, Math.max(cloudStandingsBySlug.get(s) ?? 0, pts));
            }
          }
        }
      } catch {
        /* ignore */
      }

      // 2. Consulta UserData público individual de contas elegíveis (Nível 3+) para recuperar pontos preservados
      const eligibleWithPf = keys
        .map((k) => ({ key: k, acc: reg[k] }))
        .filter(
          ({ acc }) =>
            acc?.profile &&
            !acc.profile.isAdmin &&
            !isSpecialAdminAccount(acc.profile) &&
            (acc.profile.level ?? 1) >= 3 &&
            Boolean(acc.profile.playfabId),
        );

      const BATCH = 6;
      for (let i = 0; i < eligibleWithPf.length; i += BATCH) {
        const chunk = eligibleWithPf.slice(i, i + BATCH);
        const resList = await Promise.allSettled(
          chunk.map(async ({ acc }) => {
            const udRes = await callPlayFabClient<{ Data?: Record<string, { Value?: string }> }>(
              "GetUserData",
              { PlayFabId: acc.profile.playfabId!, Keys: ["PlayerProfile"] },
              ticket,
            );
            const raw = udRes.data?.Data?.PlayerProfile?.Value;
            if (!raw) return null;
            const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
            return {
              slug: acc.profile.nickNormalized || nickSlug(acc.profile.nick),
              tournamentPoints: parsed.tournamentPoints,
              bestTournamentPoints: parsed.bestTournamentPoints,
            };
          }),
        );
        for (const r of resList) {
          if (r.status === "fulfilled" && r.value) {
            userDataBySlug.set(r.value.slug, {
              tournamentPoints: r.value.tournamentPoints,
              bestTournamentPoints: r.value.bestTournamentPoints,
            });
          }
        }
      }
    }
  }

  let evaluatedStudentsCount = 0;
  let recoveredStudentsCount = 0;
  let totalPointsRestored = 0;
  const details: RankedPointsRecoveryResult["details"] = [];
  const cloudRosterUpdates: Record<string, string> = {};
  const recordsToPushToTournament: TournamentPlayerRecord[] = [];
  const nowDate = getAuthoritativeNow();
  const nowIso = nowDate.toISOString();

  for (const key of keys) {
    const acc = reg[key];
    if (!acc || !acc.profile || acc.profile.isAdmin || isSpecialAdminAccount(acc.profile)) {
      continue;
    }
    evaluatedStudentsCount++;

    const p = { ...acc.profile };
    const slug = p.nickNormalized || nickSlug(p.nick || p.id);
    const udInfo = userDataBySlug.get(slug);
    const cloudPts = Math.max(
      cloudStandingsBySlug.get(slug) ?? 0,
      cloudStandingsBySlug.get(nickSlug(p.nick)) ?? 0,
      cloudStandingsBySlug.get((p.id || "").toLowerCase().trim()) ?? 0,
    );

    const evalRes = computeRecoverableRankedPoints({
      profile: p,
      seasonId,
      cloudStandingsPoints: cloudPts > 0 ? cloudPts : null,
      userDataPoints: udInfo?.tournamentPoints ?? null,
      userDataBestPoints: udInfo?.bestTournamentPoints ?? null,
    });

    if (!evalRes.eligible || evalRes.delta <= 0) continue;

    const restoredRank = getTournamentRank(evalRes.targetPoints).currentRank;
    p.tournamentPoints = evalRes.targetPoints;
    p.bestTournamentPoints = Math.max(p.bestTournamentPoints ?? 0, evalRes.targetPoints);
    p.tournamentRankId = restoredRank.id;
    p.rankedSeasonId = seasonId;

    // Registro determinístico e idempotente no Extrato de Auditoria
    let ledgerEntry: ScoreLedgerEntry | null = null;
    try {
      ledgerEntry = recordScoreLedgerEntry({
        id: `rec_rnk_s${seasonId}_${slug}_${evalRes.targetPoints}`,
        playerId: p.id || slug,
        playerNick: p.nick,
        type: "tournament_pts",
        source: "reconciliacao",
        amount: evalRes.delta,
        balanceAfter: evalRes.targetPoints,
        reason: `Recuperação Automática Ranqueada: ${evalRes.sourceLabel} (${evalRes.currentPoints} -> ${evalRes.targetPoints} pts • ${restoredRank.name})`,
        metadata: { mode: "torneio_semanal" },
      });
    } catch {
      /* ignore */
    }
    if (ledgerEntry) {
      p.scoreLedger = mergePlayerScoreLedgerEntries([p.scoreLedger, [ledgerEntry]], 80);
    }

    const updatedAcc: StoredAccount = {
      ...acc,
      profile: p,
      updatedAt: nowIso,
    };
    reg[key] = updatedAcc;

    recoveredStudentsCount++;
    totalPointsRestored += evalRes.delta;
    details.push({
      id: p.id,
      nick: p.nick,
      fullName: p.full_name || p.nick,
      school: p.school,
      previousPoints: evalRes.currentPoints,
      restoredPoints: evalRes.targetPoints,
      restoredRankName: restoredRank.name,
      sourceLabel: evalRes.sourceLabel,
      isFloorEstimate: evalRes.isFloorEstimate,
    });

    cloudRosterUpdates[getStudentRosterCloudKey(p)] = buildStudentRosterCloudEntry(updatedAcc, cfg);

    const pStage = stageForProfile(p, nowDate);
    const existingRec = getTournamentStoreRecord(p.id, p.nick);
    recordsToPushToTournament.push({
      playerId: slug,
      nick: p.nick,
      fullName: "",
      school: p.school,
      stage: pStage.id,
      level: p.level,
      bestScore: Math.max(existingRec?.bestScore ?? 0, evalRes.targetPoints),
      totalEntries: Math.max(existingRec?.totalEntries ?? 0, p.dailyTournamentEntries ?? 1),
      tournamentPoints: evalRes.targetPoints,
      dailyWinsCount: existingRec?.dailyWinsCount ?? 0,
      dailyMatchesCount: existingRec?.dailyMatchesCount ?? 0,
      dailyDateKey: existingRec?.dailyDateKey,
      dailyBonusAwarded: existingRec?.dailyBonusAwarded ?? false,
      highestRankId: restoredRank.id,
      activeTop5Since: existingRec?.activeTop5Since ?? null,
      accumulatedTop5Ms: existingRec?.accumulatedTop5Ms ?? 0,
      updatedAt: nowDate.getTime(),
    });
  }

  if (recoveredStudentsCount > 0) {
    saveRegistry(reg);
    invalidatePioneersCache();

    for (const rec of recordsToPushToTournament) {
      await upsertTournamentRecordForPlayer(rec, { syncCloud: !skipCloudSync, seasonId });
    }

    if (!skipCloudSync && isPlayFabConfigured() && Object.keys(cloudRosterUpdates).length > 0) {
      await pushRosterUpdatesInBatches(cloudRosterUpdates);
    }
  }

  return {
    seasonId,
    evaluatedStudentsCount,
    recoveredStudentsCount,
    totalPointsRestored,
    details,
  };
}

function grantPassiveMedalsForAccount(acc: StoredAccount): void {
  try {
    const lvl5 = ensureLevel5InitialLetterUnlock(acc.profile);
    if (lvl5.profile !== acc.profile) {
      acc.profile = lvl5.profile;
    }
    const cfg = loadAdminConfig();
    const allMedals = getAllAvailableMedals(cfg.customMedals);
    const newlyAwarded = evaluatePlayerMedals(
      {
        profile: acc.profile,
        stats: acc.stats,
        enabledGames: cfg.enabledGames,
      },
      allMedals,
    );
    if (newlyAwarded.length === 0) return;
    const nowIso = new Date().toISOString();
    const currentUnlocked = [...(acc.profile.unlockedMedals ?? [])];
    let bonusXp = 0;
    for (const m of newlyAwarded) {
      currentUnlocked.push({ medalId: m.id, unlockedAt: nowIso });
      bonusXp += MEDAL_XP_REWARDS[m.rarity] ?? 10;
      const ptsReward = MEDAL_POINTS_REWARDS[m.rarity] ?? 20;
      awardCareerPoints(acc.profile, ptsReward, m.title, 1);
      const coinsReward =
        cfg.coinRewardsConfig?.medalCoinsByRarity?.[m.rarity] ??
        MEDAL_COINS_REWARDS[m.rarity] ??
        5;
      awardCoins(acc.profile, coinsReward, `Medalha: ${m.title}`, "medalha");
      acc.profile.coinRewardedMedalIds = {
        ...(acc.profile.coinRewardedMedalIds ?? {}),
        [m.id]: Math.max(1, (acc.profile.coinRewardedMedalIds?.[m.id] ?? 0) + 1),
      };
      try {
        recordScoreLedgerEntry({
          playerId: acc.profile.id,
          playerNick: acc.profile.nick,
          type: "medal",
          source: "medalha",
          amount: 1,
          reason: `Medalha Conquistada: ${m.title}`,
          metadata: { medalId: m.id, medalTitle: m.title },
        });
      } catch {
        /* ignore */
      }
    }
    acc.profile.unlockedMedals = currentUnlocked;
    if (bonusXp > 0) {
      acc.profile.xp = (acc.profile.xp ?? 0) + bonusXp;
      acc.profile.seasonXp = (acc.profile.seasonXp ?? 0) + bonusXp;
      syncLevelAndPromotionAfterRoutineXp(acc.profile, cfg);
      const postLvl5 = ensureLevel5InitialLetterUnlock(acc.profile);
      if (postLvl5.profile !== acc.profile) {
        acc.profile = postLvl5.profile;
      }
    }
  } catch {
    /* ignore */
  }
}

export async function playfabUpdatePlayerCards(args: {
  cards: Record<string, number>;
  unopenedPacks?: Record<string, number>;
  unopenedChests?: Record<string, number>;
  packsOpenedDelta?: number;
  requireServerSync?: boolean;
}): Promise<PlayerProfile | null> {
  const session = loadStoredSession();
  if (!session) return null;
  if (isPlayFabConfigured() && !hasValidCloudSessionTicket()) {
    if (args.requireServerSync) {
      throw new Error("Sessão expirada. Faça login novamente para abrir pacotes.");
    }
    return null;
  }
  const reg = loadRegistry();
  const acc = reg[session.playerId];
  if (!acc) return null;

  const packsDelta = Math.max(0, Math.floor(Number(args.packsOpenedDelta) || 0));
  const nextAcc = {
    ...acc,
    profile: {
      ...acc.profile,
      cards: { ...args.cards },
      ...(args.unopenedPacks ? { unopenedPacks: { ...args.unopenedPacks } } : {}),
      ...(args.unopenedChests ? { unopenedChests: { ...args.unopenedChests } } : {}),
      ...(packsDelta > 0
        ? { packsOpenedTotal: Math.max(0, acc.profile.packsOpenedTotal ?? 0) + packsDelta }
        : {}),
    },
    updatedAt: new Date().toISOString(),
  };
  grantPassiveMedalsForAccount(nextAcc);

  const isAdminSessionActive = isSpecialAdminAccount(nextAcc.profile) && isAdminUnlockedSession();
  if (args.requireServerSync && isPlayFabConfigured()) {
    if (!session.sessionTicket || (session.sessionTicket.startsWith("admin-") && !isAdminSessionActive)) {
      throw new Error("Sessão expirada. Faça login novamente para abrir pacotes.");
    }
    await pushProfileToPlayFab(nextAcc, session.sessionTicket, { requireUserDataSync: true });
    const freshReg = loadRegistry();
    freshReg[session.playerId] = nextAcc;
    saveRegistry(freshReg);
    return nextAcc.profile;
  }

  const freshRegNonStrict = loadRegistry();
  freshRegNonStrict[session.playerId] = nextAcc;
  saveRegistry(freshRegNonStrict);

  if (
    session.sessionTicket &&
    (!session.sessionTicket.startsWith("admin-") || isAdminSessionActive) &&
    isPlayFabConfigured()
  ) {
    try {
      await pushProfileToPlayFab(nextAcc, session.sessionTicket);
    } catch {
      /* ignore network sync error in non-strict mode */
    }
  }
  return nextAcc.profile;
}

export async function syncActiveProfileChangeToPlayFab(
  updatedProfile: PlayerProfile,
  options?: { requireServerSync?: boolean },
): Promise<void> {
  const session = loadStoredSession();
  const reg = loadRegistry();
  const key =
    (session?.playerId && reg[session.playerId] ? session.playerId : null) ??
    Object.keys(reg).find(
      (k) =>
        reg[k]?.profile?.id === updatedProfile.id ||
        reg[k]?.profile?.nickNormalized === updatedProfile.nickNormalized,
    );
  if (!key || !reg[key]) {
    if (options?.requireServerSync) {
      throw new Error("Sessão de jogador não encontrada. Faça login novamente para continuar.");
    }
    return;
  }
  const nextAcc: StoredAccount = {
    ...reg[key],
    profile: { ...updatedProfile },
    updatedAt: new Date().toISOString(),
  };
  grantPassiveMedalsForAccount(nextAcc);

  const isAdminSessionActive = isSpecialAdminAccount(nextAcc.profile) && isAdminUnlockedSession();
  const hasValidTicket = hasValidCloudSessionTicket();
  if (isPlayFabConfigured() && !hasValidTicket) {
    if (options?.requireServerSync) {
      throw new Error("Sessão expirada. Faça login novamente para salvar sua ação com segurança.");
    }
    return;
  }
  if (options?.requireServerSync && isPlayFabConfigured()) {
    if (!session?.sessionTicket || (session.sessionTicket.startsWith("admin-") && !isAdminSessionActive)) {
      throw new Error("Sessão expirada. Faça login novamente para salvar sua ação com segurança.");
    }
    await pushProfileToPlayFab(nextAcc, session.sessionTicket, { requireUserDataSync: true });
    const freshReg = loadRegistry();
    freshReg[key] = nextAcc;
    saveRegistry(freshReg);
    return;
  }

  const freshRegNonStrict = loadRegistry();
  freshRegNonStrict[key] = nextAcc;
  saveRegistry(freshRegNonStrict);
  if (
    session?.sessionTicket &&
    (!session.sessionTicket.startsWith("admin-") || isAdminSessionActive) &&
    isPlayFabConfigured()
  ) {
    try {
      await pushProfileToPlayFab(nextAcc, session.sessionTicket);
    } catch {
      /* ignore network sync error */
    }
  }
}

/**
 * Persiste ajustes administrativos de XP / Pontos de Carreira / Saldo de um aluno específico
 * no registro local e envia imediatamente ao Roster na nuvem PlayFab.
 */
export async function adjustStudentProfileByAdmin(
  targetIdentifier: string,
  updater: (profile: PlayerProfile) => PlayerProfile,
): Promise<{ ok: boolean; profile?: PlayerProfile; error?: string }> {
  const reg = loadRegistry();
  const slugTarget = nickSlug(targetIdentifier);
  const key =
    (reg[slugTarget] ? slugTarget : null) ??
    (reg[targetIdentifier] ? targetIdentifier : null) ??
    Object.keys(reg).find(
      (k) =>
        reg[k]?.profile?.id === targetIdentifier ||
        reg[k]?.profile?.nickNormalized === slugTarget,
    );
  if (!key || !reg[key]) {
    return { ok: false, error: "Aluno não encontrado no registro." };
  }
  const cfg = loadAdminConfig();
  const updatedProfile = updater(structuredClone(reg[key].profile));
  const nextAcc: StoredAccount = {
    ...reg[key],
    profile: updatedProfile,
    updatedAt: new Date().toISOString(),
  };
  const canonicalKey = updatedProfile.nickNormalized || key;
  reg[canonicalKey] = nextAcc;
  if (key !== canonicalKey) delete reg[key];
  saveRegistry(reg);
  invalidatePioneersCache();

  if (isPlayFabConfigured() && !isSpecialAdminAccount(nextAcc.profile)) {
    const cloudKey = getStudentRosterCloudKey(nextAcc.profile);
    const pushRes = await pushRosterUpdatesInBatches({
      [cloudKey]: buildStudentRosterCloudEntry(nextAcc, cfg),
    });
    if (pushRes.failedCount > 0) {
      return {
        ok: false,
        profile: nextAcc.profile,
        error: pushRes.error || "Alteração salva localmente, mas falhou ao sincronizar com o PlayFab.",
      };
    }
  }
  return { ok: true, profile: nextAcc.profile };
}

export async function playfabSaveDungeonProfileUpdate(
  updater: (profile: PlayerProfile) => PlayerProfile,
): Promise<PlayerProfile | null> {
  const session = loadStoredSession();
  if (!session) return null;
  if (isPlayFabConfigured() && !hasValidCloudSessionTicket()) return null;
  const reg = loadRegistry();
  const acc = reg[session.playerId];
  if (!acc) return null;

  const updatedProfile = updater(structuredClone(acc.profile));
  const authNow = getAuthoritativeNow();
  if (updatedProfile.dungeonState && !updatedProfile.dungeonState.updatedAtServerMs) {
    updatedProfile.dungeonState = {
      ...updatedProfile.dungeonState,
      updatedAtServerMs: authNow.getTime(),
    };
  }
  const nextAcc: StoredAccount = {
    ...acc,
    profile: updatedProfile,
    updatedAt: new Date().toISOString(),
  };
  grantPassiveMedalsForAccount(nextAcc);
  reg[session.playerId] = nextAcc;
  saveRegistry(reg);

  const isAdminSessionActive = isSpecialAdminAccount(nextAcc.profile) && isAdminUnlockedSession();
  const xpOrMedalsChanged =
    nextAcc.profile.xp !== acc.profile.xp ||
    nextAcc.profile.seasonXp !== acc.profile.seasonXp ||
    (nextAcc.profile.unlockedMedals?.length ?? 0) !== (acc.profile.unlockedMedals?.length ?? 0);

  if (
    session.sessionTicket &&
    (!session.sessionTicket.startsWith("admin-") || isAdminSessionActive) &&
    isPlayFabConfigured()
  ) {
    try {
      if (xpOrMedalsChanged && !session.sessionTicket.startsWith("admin-")) {
        const cfg = loadAdminConfig();
        const sSlug = schoolSlug(nextAcc.profile.school);
        const sId = cfg.seasonId;
        const playerStage = stageForProfile(nextAcc.profile, authNow);
        const medalsTotal = (nextAcc.profile.unlockedMedals ?? []).reduce(
          (sum, m) => sum + (m.count ?? 1),
          0,
        );
        const dungeonStats = [
          { StatisticName: "XP_Total", Value: nextAcc.profile.xp },
          { StatisticName: "Medals_Total", Value: medalsTotal },
          { StatisticName: getSeasonXpStatName(cfg), Value: nextAcc.profile.seasonXp },
          {
            StatisticName: getSeasonXpStatName(cfg, playerStage.id),
            Value: nextAcc.profile.seasonXp,
          },
          { StatisticName: `School_${sSlug}_XP`, Value: nextAcc.profile.seasonXp },
        ];
        const xpDelta = Math.max(0, nextAcc.profile.xp - acc.profile.xp);
        // Usa CloudScript RecordMatchResult primeiro (compatível com "Allow client to post player statistics" desmarcado)
        const csRes = await callPlayFabClient(
          "ExecuteCloudScript",
          {
            FunctionName: "RecordMatchResult",
            FunctionParameter: {
              gameId: "masmorra",
              mode: "masmorra",
              score: xpDelta,
              level: nextAcc.profile.level ?? 1,
              correct: xpDelta > 0 ? 1 : 0,
              wrong: 0,
              earnedXp: xpDelta,
              statistics: dungeonStats,
            },
          },
          session.sessionTicket,
        );
        if (csRes.error) {
          await callPlayFabClient(
            "UpdatePlayerStatistics",
            { Statistics: dungeonStats },
            session.sessionTicket,
          );
        }
      }
      await pushProfileToPlayFab(nextAcc, session.sessionTicket);
    } catch {
      /* ignore network sync error */
    }
  }
  return nextAcc.profile;
}

function syncLevelAndPromotionAfterRoutineXp(
  profile: PlayerProfile,
  cfg: PlatformAdminConfig,
): void {
  const prevLevel = profile.level ?? 1;
  const synced = syncLevelStageProgress({
    xp: profile.xp ?? 0,
    lifetimeMatches: profile.matchesPlayed ?? 0,
    lifetimeWins: profile.wins ?? 0,
    lifetimeDistinctGames: profile.distinctGamesPlayed ?? 0,
    currentLevel: prevLevel,
    existingStage: profile.levelStageProgress,
    maxAvailableGames: ALL_GAME_IDS.length,
  });
  profile.level = synced.level;
  profile.levelStageProgress = synced.stageProgress;
  if (synced.level > prevLevel) {
    checkLevelPromotionPoints(
      synced.level,
      profile,
      1,
      cfg.coinRewardsConfig?.levelCoinStep ?? 10,
    );
  }
}

function buildStudentRosterCloudEntry(
  acc: StoredAccount,
  cfg: PlatformAdminConfig,
  resolvedLastKnownActivityAt?: string,
): string {
  const p = acc.profile;
  const lastKnown = resolvedLastKnownActivityAt ?? computeAccountLastKnownActivityIso(p, acc.stats);
  return JSON.stringify({
    id: p.id,
    playfabId: p.playfabId,
    nick: p.nick,
    nickNormalized: p.nickNormalized,
    full_name: abbreviateStudentName(p.full_name),
    school: p.school,
    grade: p.grade,
    turma: p.turma ?? null,
    ageStage: p.ageStage ?? stageForProfile(p).id,
    xp: p.xp,
    seasonXp: p.seasonXp,
    level: p.level,
    levelStageProgress: p.levelStageProgress,
    wins: p.wins,
    x1Wins: p.x1Wins ?? 0,
    x1Matches: p.x1Matches ?? 0,
    x1Losses: p.x1Losses ?? 0,
    x1Draws: p.x1Draws ?? 0,
    x1WinStreak: p.x1WinStreak ?? 0,
    x1BestWinStreak: p.x1BestWinStreak ?? 0,
    x1LossStreak: p.x1LossStreak ?? 0,
    x1Comeback3Unlocked: p.x1Comeback3Unlocked,
    x1Comeback5Unlocked: p.x1Comeback5Unlocked,
    x1SameSchoolWins: p.x1SameSchoolWins ?? 0,
    x1OtherSchoolWins: p.x1OtherSchoolWins ?? 0,
    weeklyX1Wins: p.weeklyX1Wins ?? 0,
    weeklyX1WeekKey: p.weeklyX1WeekKey,
    tournamentPoints: p.tournamentPoints ?? 0,
    bestTournamentPoints: p.bestTournamentPoints ?? 0,
    tournamentRankId: p.tournamentRankId ?? "bronze_1",
    rankedSeasonId: p.rankedSeasonId ?? cfg.rankedSeasonId ?? 1,
    tournamentWeekKey: p.tournamentWeekKey,
    matchesPlayed: p.matchesPlayed,
    distinctGamesPlayed: p.distinctGamesPlayed ?? 0,
    dailyXp: p.dailyXp ?? 0,
    dailyX1Xp: p.dailyX1Xp ?? 0,
    dailyXpDate: p.dailyXpDate,
    dailyPostCapMatches: p.dailyPostCapMatches ?? 0,
    dailyPostCapDate: p.dailyPostCapDate,
    dailyMissionsCompleted: p.dailyMissionsCompleted ?? 0,
    weeklyMissionsCompleted: p.weeklyMissionsCompleted ?? 0,
    streakDays: p.streakDays ?? getPlayerStreakDays(p),
    lastActiveDate: p.lastActiveDate,
    activeDates: p.activeDates ?? [],
    tournamentMedals: p.tournamentMedals ?? [],
    unlockedMedals: p.unlockedMedals ?? [],
    badges: p.badges ?? [],
    careerPoints: p.careerPoints ?? 0,
    pointsBalance: p.pointsBalance ?? 0,
    pointsSpentTotal: p.pointsSpentTotal ?? 0,
    coins: p.coins ?? 0,
    lifetimeCoins: Math.max(p.lifetimeCoins ?? 0, (p.coins ?? 0) + (p.coinsSpentTotal ?? 0)),
    peakCoins: Math.max(p.peakCoins ?? 0, p.coins ?? 0),
    coinsSpentTotal: p.coinsSpentTotal ?? 0,
    purchasedCosmeticIds: p.purchasedCosmeticIds ?? [],
    purchasedPackCounts: p.purchasedPackCounts ?? {},
    storeCoinsSpentByItem: p.storeCoinsSpentByItem ?? {},
    storePurchaseHistory: mergeStorePurchaseHistory(p.storePurchaseHistory).slice(0, 15),
    chestsOpenedTotal: p.chestsOpenedTotal ?? 0,
    packsOpenedTotal: p.packsOpenedTotal ?? 0,
    dailyCheckInCount: p.dailyCheckInCount ?? 0,
    lastDailyRewardClaimDate: p.lastDailyRewardClaimDate,
    ...(p.retroactiveMedalCoinsGrantedAt
      ? { retroactiveMedalCoinsGrantedAt: p.retroactiveMedalCoinsGrantedAt }
      : {}),
    ...(p.retroactiveDay1GrantedAt
      ? { retroactiveDay1GrantedAt: p.retroactiveDay1GrantedAt }
      : {}),
    ...(p.coinRewardedMedalIds ? { coinRewardedMedalIds: p.coinRewardedMedalIds } : {}),
    ...(p.seasonMedalBaseline ? { seasonMedalBaseline: p.seasonMedalBaseline } : {}),
    ...(p.dailyMissionProgress ? { dailyMissionProgress: p.dailyMissionProgress } : {}),
    ...(p.weeklyMissionProgress ? { weeklyMissionProgress: p.weeklyMissionProgress } : {}),
    ...(p.equippedAvatar ? { equippedAvatar: p.equippedAvatar } : {}),
    ...(p.level5InitialAvatarGrantedId
      ? { level5InitialAvatarGrantedId: p.level5InitialAvatarGrantedId }
      : {}),
    ...(p.equippedAuraId !== undefined ? { equippedAuraId: p.equippedAuraId } : {}),
    ...(p.unlockedAvatars ? { unlockedAvatars: p.unlockedAvatars } : {}),
    ...(p.unlockedAuras ? { unlockedAuras: p.unlockedAuras } : {}),
    cards: p.cards ?? {},
    unopenedPacks: p.unopenedPacks ?? {},
    unopenedChests: p.unopenedChests ?? {},
    ...(p.dungeonState ? { dungeonState: p.dungeonState } : {}),
    claimedInboxRewardIds: p.claimedInboxRewardIds ?? [],
    claimedInboxRewardTimestamps: p.claimedInboxRewardTimestamps ?? {},
    claimedRankedMilestones: p.claimedRankedMilestones ?? [],
    claimedPromoCodeIds: p.claimedPromoCodeIds ?? [],
    claimedPromoBatchIds: p.claimedPromoBatchIds ?? [],
    claimedEventRewardKeys: p.claimedEventRewardKeys ?? [],
    lastDailyLoginPointsDate: p.lastDailyLoginPointsDate,
    lastDailyFirstGamePointsDate: p.lastDailyFirstGamePointsDate,
    achievedLevelsPoints: p.achievedLevelsPoints ?? [],
    achievedTournamentTiers: p.achievedTournamentTiers ?? [],
    scoreLedger: mergePlayerScoreLedgerEntries(
      [p.scoreLedger, getPlayerRawLedgerEntries(p.id || p.nickNormalized || p.nick, 15)],
      15,
    ),
    eventProgress: p.eventProgress,
    stats: acc.stats ?? [],
    deletedAt: p.deletedAt,
    deleteScheduledPermanentAt: p.deleteScheduledPermanentAt,
    isAdmin: p.isAdmin,
    seasonId: p.seasonId,
    activeSessionId: p.activeSessionId,
    activeSessionUpdatedAt: p.activeSessionUpdatedAt,
    lastKnownActivityAt: lastKnown,
    updatedAt: acc.updatedAt,
  });
}

async function pushRosterUpdatesInBatches(
  updates: Record<string, string>,
): Promise<{
  pushedCount: number;
  failedCount: number;
  pushedKeys: string[];
  failedKeys: string[];
  error?: string;
}> {
  const entries = Object.entries(updates);
  if (entries.length === 0 || !isPlayFabConfigured()) {
    return { pushedCount: 0, failedCount: 0, pushedKeys: [], failedKeys: [] };
  }

  const pickValidTicket = (tk?: string | null): string | null =>
    tk && !tk.startsWith("admin-") ? tk : null;

  const viewerTicket = pickValidTicket(await getViewerPlayFabTicket());
  const adminTicket = pickValidTicket(await getAdminPlayFabTicket());
  const sessionTicket = pickValidTicket(loadStoredSession()?.sessionTicket);
  let activeTicket = viewerTicket ?? adminTicket ?? sessionTicket;
  const fallbackTicket =
    activeTicket === viewerTicket
      ? (adminTicket ?? sessionTicket)
      : (viewerTicket ?? sessionTicket);

  if (!activeTicket) {
    return {
      pushedCount: 0,
      failedCount: entries.length,
      pushedKeys: [],
      failedKeys: entries.map(([k]) => k),
      error: "Sem sessão PlayFab válida para enviar os lotes ao servidor.",
    };
  }

  let pushedCount = 0;
  let failedCount = 0;
  const pushedKeys: string[] = [];
  const failedKeys: string[] = [];
  let lastError: string | undefined;

  for (let i = 0; i < entries.length; i += 10) {
    const chunkEntries = entries.slice(i, i + 10);
    const chunk = Object.fromEntries(chunkEntries);
    const payload = {
      SharedGroupId: ROSTER_SHARED_GROUP_ID,
      Data: chunk,
      Permission: "Public",
    };

    let res = await callPlayFabClient("UpdateSharedGroupData", payload, activeTicket);

    if (
      res.errorCode === "SharedGroupNotFound" ||
      (res.error && /SharedGroupNotFound|not found/i.test(res.error))
    ) {
      await callPlayFabClient("CreateSharedGroup", { SharedGroupId: ROSTER_SHARED_GROUP_ID }, activeTicket);
      res = await callPlayFabClient("UpdateSharedGroupData", payload, activeTicket);
    }

    if (
      (res.errorCode === "NotAuthorized" || (res.error && /NotAuthorized/i.test(res.error))) &&
      fallbackTicket &&
      fallbackTicket !== activeTicket
    ) {
      activeTicket = fallbackTicket;
      res = await callPlayFabClient("UpdateSharedGroupData", payload, activeTicket);
    }

    if (
      res.errorCode === "APIClientRequestRateLimitExceeded" ||
      (res.error && /rate limit|throttl/i.test(res.error))
    ) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      res = await callPlayFabClient("UpdateSharedGroupData", payload, activeTicket);
    }

    if (!res.error) {
      pushedCount += chunkEntries.length;
      for (const [k] of chunkEntries) pushedKeys.push(k);
    } else {
      failedCount += chunkEntries.length;
      for (const [k] of chunkEntries) failedKeys.push(k);
      lastError = res.error;
    }

    if (i + 10 < entries.length) {
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
  }

  return { pushedCount, failedCount, pushedKeys, failedKeys, error: lastError };
}

/** Fuso oficial da rede SEMED Coari/AM (UTC-4 fixo, sem horário de verão) */
const SERVER_CLOCK_SYNC_TTL_MS = 3 * 60_000;

function getMonotonicMs(): number {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

export function formatUtcMsToOfficialDateKey(utcMs: number): string {
  return getCoariDateKey(utcMs);
}

export function createOfficialWallDateFromUtcMs(utcMs: number): Date {
  return new Date(utcMs);
}

export function __setPlayFabServerClockOffsetForTests(offsetMs: number | null): void {
  __setOfficialClockOffsetForTests(offsetMs);
}

export function getAuthoritativeNow(): Date {
  return getOfficialNow();
}

export function getAuthoritativeDateKey(now?: Date): string {
  return getCoariDateKey(now);
}

/**
 * Consulta o horário UTC oficial do servidor PlayFab (`Client/GetTime`) via serviço único
 * ancorado em relógio monotônico (`performance.now()`), impedindo fraude por alteração da
 * data/hora do aparelho mesmo durante uma sessão já aberta.
 */
export async function syncPlayFabServerClock(
  force = false,
  explicitTicket?: string,
): Promise<number | null> {
  if (!isPlayFabConfigured()) return null;

  return syncOfficialClock(
    async () => {
      const pickValidTicket = (tk?: string | null): string | null =>
        tk && !tk.startsWith("admin-") ? tk : null;

      const ticket =
        pickValidTicket(explicitTicket) ??
        pickValidTicket(loadStoredSession()?.sessionTicket) ??
        pickValidTicket(await getViewerPlayFabTicket());
      if (!ticket) return null;

      const p0 = getMonotonicMs();
      const res = await callPlayFabClient<{ Time?: string }>("GetTime", {}, ticket);
      const p1 = getMonotonicMs();
      if (!res.error && res.data?.Time) {
        return { time: res.data.Time, rttMs: Math.max(0, p1 - p0) };
      }
      return null;
    },
    { force, ttlMs: SERVER_CLOCK_SYNC_TTL_MS },
  );
}

if (typeof window !== "undefined") {
  registerOfficialClockWakeHandler(() => {
    void syncPlayFabServerClock(true);
  });
}

const inFlightRoutineClaims = new Set<string>();

/**
 * Reconcilia o perfil do jogador logado com o Roster da nuvem PlayFab (ex.: Retrocoleta do Dia 1,
 * moedas retroativas ou check-in feito em outro dispositivo), atualizando o registro local quando houver mudança.
 */
export async function reconcileCurrentPlayerFromCloudRoster(force = false): Promise<boolean> {
  if (!isPlayFabConfigured()) return false;
  const session = loadStoredSession();
  if (!session?.sessionTicket || session.sessionTicket.startsWith("admin-")) return false;

  const reg = loadRegistry();
  const acc = reg[session.playerId];
  if (!acc || isSpecialAdminAccount(acc.profile)) return false;

  const nowMs = Date.now();
  const lastCheck = lastPushRosterReconcileAt.get(acc.profile.id) ?? 0;
  if (!force && nowMs - lastCheck < 15_000) {
    return false;
  }
  lastPushRosterReconcileAt.set(acc.profile.id, nowMs);

  const beforeSnapshot = JSON.stringify({
    dailyCheckInCount: acc.profile.dailyCheckInCount ?? 0,
    lastDailyRewardClaimDate: acc.profile.lastDailyRewardClaimDate ?? null,
    retroactiveDay1GrantedAt: acc.profile.retroactiveDay1GrantedAt ?? null,
    retroactiveMedalCoinsGrantedAt: acc.profile.retroactiveMedalCoinsGrantedAt ?? null,
    coins: acc.profile.coins ?? 0,
    pointsBalance: acc.profile.pointsBalance ?? 0,
    xp: acc.profile.xp ?? 0,
    dailyMissionProgress: acc.profile.dailyMissionProgress ?? null,
    weeklyMissionProgress: acc.profile.weeklyMissionProgress ?? null,
  });

  const clonedAcc: StoredAccount = {
    ...acc,
    profile: structuredClone(acc.profile),
  };
  await reconcileAccountWithCloudRoster(clonedAcc, session.sessionTicket);

  const afterSnapshot = JSON.stringify({
    dailyCheckInCount: clonedAcc.profile.dailyCheckInCount ?? 0,
    lastDailyRewardClaimDate: clonedAcc.profile.lastDailyRewardClaimDate ?? null,
    retroactiveDay1GrantedAt: clonedAcc.profile.retroactiveDay1GrantedAt ?? null,
    retroactiveMedalCoinsGrantedAt: clonedAcc.profile.retroactiveMedalCoinsGrantedAt ?? null,
    coins: clonedAcc.profile.coins ?? 0,
    pointsBalance: clonedAcc.profile.pointsBalance ?? 0,
    xp: clonedAcc.profile.xp ?? 0,
    dailyMissionProgress: clonedAcc.profile.dailyMissionProgress ?? null,
    weeklyMissionProgress: clonedAcc.profile.weeklyMissionProgress ?? null,
  });

  if (afterSnapshot === beforeSnapshot) return false;

  const liveReg = loadRegistry();
  const liveAcc = liveReg[session.playerId];
  if (!liveAcc) return false;
  liveReg[session.playerId] = {
    ...liveAcc,
    profile: clonedAcc.profile,
  };
  saveRegistry(liveReg);
  return true;
}

/**
 * Resgata a recompensa diária do jogador logado usando o relógio oficial do PlayFab (`Client/GetTime`),
 * trava de acesso `canAccessDailyRoutine`, mutex contra cliques simultâneos e sync estrito no servidor.
 */
export async function claimCurrentPlayerDailyReward(): Promise<ClaimDailyRewardResult & { profile?: PlayerProfile }> {
  const session = loadStoredSession();
  if (!session) {
    return {
      ok: false,
      error: "Faça login para resgatar a recompensa diária.",
      claimedDay: 1,
      pointsAwarded: 0,
      streakBonusPoints: 0,
      xpAwarded: 0,
      streakBonusXp: 0,
      coinsAwarded: 0,
      streakBonusCoins: 0,
    };
  }
  const lockKey = `player_routine:${session.playerId}`;
  if (inFlightRoutineClaims.has(lockKey)) {
    return {
      ok: false,
      error: "Resgate já em andamento. Aguarde um instante.",
      claimedDay: 1,
      pointsAwarded: 0,
      streakBonusPoints: 0,
      xpAwarded: 0,
      streakBonusXp: 0,
      coinsAwarded: 0,
      streakBonusCoins: 0,
    };
  }
  inFlightRoutineClaims.add(lockKey);
  try {
    const initialReg = loadRegistry();
    const initialAcc = initialReg[session.playerId];
    if (!initialAcc) {
      return {
        ok: false,
        error: "Perfil não encontrado.",
        claimedDay: 1,
        pointsAwarded: 0,
        streakBonusPoints: 0,
        xpAwarded: 0,
        streakBonusXp: 0,
        coinsAwarded: 0,
        streakBonusCoins: 0,
      };
    }

    const cfg = loadAdminConfig();
    const isAdminSessionActive = isSpecialAdminAccount(initialAcc.profile) && isAdminUnlockedSession();
    if (!canAccessDailyRoutine(initialAcc.profile, isAdminSessionActive, cfg)) {
      return {
        ok: false,
        error: "A Central Diária ainda não foi liberada para alunos.",
        claimedDay: 1,
        pointsAwarded: 0,
        streakBonusPoints: 0,
        xpAwarded: 0,
        streakBonusXp: 0,
        coinsAwarded: 0,
        streakBonusCoins: 0,
      };
    }

    let authoritativeTodayKey = getAuthoritativeDateKey();
    let authoritativeNow = getAuthoritativeNow();

    if (isPlayFabConfigured()) {
      if (!session.sessionTicket || (session.sessionTicket.startsWith("admin-") && !isAdminSessionActive)) {
        return {
          ok: false,
          error: "Sessão expirada (24h). Renove o login para resgatar sua recompensa diária.",
          claimedDay: 1,
          pointsAwarded: 0,
          streakBonusPoints: 0,
          xpAwarded: 0,
          streakBonusXp: 0,
          coinsAwarded: 0,
          streakBonusCoins: 0,
        };
      }
      const serverUtcMs = await syncPlayFabServerClock(true, session.sessionTicket);
      if (serverUtcMs === null) {
        return {
          ok: false,
          error: "Não foi possível validar a data oficial do servidor. Verifique sua conexão e tente novamente.",
          claimedDay: 1,
          pointsAwarded: 0,
          streakBonusPoints: 0,
          xpAwarded: 0,
          streakBonusXp: 0,
          coinsAwarded: 0,
          streakBonusCoins: 0,
        };
      }
      if (!hasValidCloudSessionTicket(serverUtcMs)) {
        return {
          ok: false,
          error: "Sessão expirada (24h). Renove o login para resgatar sua recompensa diária.",
          claimedDay: 1,
          pointsAwarded: 0,
          streakBonusPoints: 0,
          xpAwarded: 0,
          streakBonusXp: 0,
          coinsAwarded: 0,
          streakBonusCoins: 0,
        };
      }
      authoritativeTodayKey = formatUtcMsToOfficialDateKey(serverUtcMs);
      authoritativeNow = new Date(serverUtcMs);
      if (!isSpecialAdminAccount(initialAcc.profile)) {
        await reconcileCurrentPlayerFromCloudRoster(true);
      }
    }

    // Re-lê registro vivo pós-await para evitar race condition com outra aba ou partida em paralelo
    const liveReg = loadRegistry();
    const acc = liveReg[session.playerId];
    if (!acc) {
      return {
        ok: false,
        error: "Perfil não encontrado.",
        claimedDay: 1,
        pointsAwarded: 0,
        streakBonusPoints: 0,
        xpAwarded: 0,
        streakBonusXp: 0,
        coinsAwarded: 0,
        streakBonusCoins: 0,
      };
    }

    const cloned = structuredClone(acc.profile);
    const res = claimDailyRewardForProfile(cloned, cfg, {
      todayKey: authoritativeTodayKey,
      now: authoritativeNow,
    });
    if (!res.ok) return res;

    syncLevelAndPromotionAfterRoutineXp(cloned, cfg);

    const nextAcc: StoredAccount = {
      ...acc,
      profile: cloned,
      updatedAt: new Date().toISOString(),
    };
    grantPassiveMedalsForAccount(nextAcc);

    if (isPlayFabConfigured()) {
      try {
        await pushProfileToPlayFab(nextAcc, session.sessionTicket, { requireUserDataSync: true });
      } catch (err) {
        return {
          ...res,
          ok: false,
          error:
            err instanceof Error && err.message
              ? err.message
              : "Sem conexão com o servidor. Tente novamente para resgatar.",
        };
      }
    }

    const finalReg = loadRegistry();
    finalReg[session.playerId] = nextAcc;
    saveRegistry(finalReg);
    return { ...res, profile: nextAcc.profile };
  } finally {
    inFlightRoutineClaims.delete(lockKey);
  }
}

/**
 * Resgata uma missão diária concluída do jogador logado usando o relógio oficial do PlayFab (`Client/GetTime`).
 */
export async function claimCurrentPlayerDailyMission(
  missionId: string,
): Promise<ClaimMissionResult & { profile?: PlayerProfile }> {
  const session = loadStoredSession();
  if (!session || (isPlayFabConfigured() && !hasValidCloudSessionTicket())) {
    return {
      ok: false,
      error: session
        ? "Sua sessão expirou (24h). Faça login novamente para resgatar."
        : "Faça login para resgatar.",
      missionId,
      pointsAwarded: 0,
      xpAwarded: 0,
      coinsAwarded: 0,
    };
  }
  const lockKey = `player_routine:${session.playerId}`;
  if (inFlightRoutineClaims.has(lockKey)) {
    return { ok: false, error: "Resgate já em andamento. Aguarde um instante.", missionId, pointsAwarded: 0, xpAwarded: 0, coinsAwarded: 0 };
  }
  inFlightRoutineClaims.add(lockKey);
  try {
    const initialReg = loadRegistry();
    const initialAcc = initialReg[session.playerId];
    if (!initialAcc) {
      return { ok: false, error: "Perfil não encontrado.", missionId, pointsAwarded: 0, xpAwarded: 0, coinsAwarded: 0 };
    }

    const cfg = loadAdminConfig();
    const isAdminSessionActive = isSpecialAdminAccount(initialAcc.profile) && isAdminUnlockedSession();
    if (!canAccessDailyRoutine(initialAcc.profile, isAdminSessionActive, cfg)) {
      return { ok: false, error: "As Missões Diárias ainda não foram liberadas para alunos.", missionId, pointsAwarded: 0, xpAwarded: 0, coinsAwarded: 0 };
    }

    let authoritativeDateKey = getAuthoritativeDateKey();
    let authoritativeNow = getAuthoritativeNow();

    if (isPlayFabConfigured()) {
      if (!session.sessionTicket || (session.sessionTicket.startsWith("admin-") && !isAdminSessionActive)) {
        return {
          ok: false,
          error: "Sessão expirada (24h). Renove o login para resgatar esta missão.",
          missionId,
          pointsAwarded: 0,
          xpAwarded: 0,
          coinsAwarded: 0,
        };
      }
      const serverUtcMs = await syncPlayFabServerClock(true, session.sessionTicket);
      if (serverUtcMs === null) {
        return {
          ok: false,
          error: "Não foi possível validar a data oficial do servidor. Verifique sua conexão e tente novamente.",
          missionId,
          pointsAwarded: 0,
          xpAwarded: 0,
          coinsAwarded: 0,
        };
      }
      authoritativeDateKey = formatUtcMsToOfficialDateKey(serverUtcMs);
      authoritativeNow = new Date(serverUtcMs);
    }

    const liveReg = loadRegistry();
    const acc = liveReg[session.playerId];
    if (!acc) {
      return { ok: false, error: "Perfil não encontrado.", missionId, pointsAwarded: 0, xpAwarded: 0, coinsAwarded: 0 };
    }

    const cloned = structuredClone(acc.profile);
    const res = claimDailyMissionForProfile(cloned, missionId, {
      stats: acc.stats,
      adminConfig: cfg,
      dateKey: authoritativeDateKey,
      now: authoritativeNow,
    });
    if (!res.ok) return res;

    syncLevelAndPromotionAfterRoutineXp(cloned, cfg);

    const nextAcc: StoredAccount = {
      ...acc,
      profile: cloned,
      updatedAt: new Date().toISOString(),
    };
    grantPassiveMedalsForAccount(nextAcc);

    if (isPlayFabConfigured()) {
      try {
        await pushProfileToPlayFab(nextAcc, session.sessionTicket, { requireUserDataSync: true });
      } catch (err) {
        return {
          ...res,
          ok: false,
          error:
            err instanceof Error && err.message
              ? err.message
              : "Sem conexão com o servidor. Tente novamente para resgatar.",
        };
      }
    }

    const finalReg = loadRegistry();
    finalReg[session.playerId] = nextAcc;
    saveRegistry(finalReg);
    return { ...res, profile: nextAcc.profile };
  } finally {
    inFlightRoutineClaims.delete(lockKey);
  }
}

/**
 * Resgata uma missão semanal concluída do jogador logado usando o relógio oficial do PlayFab (`Client/GetTime`).
 */
export async function claimCurrentPlayerWeeklyMission(
  missionId: string,
): Promise<ClaimWeeklyMissionResult & { profile?: PlayerProfile }> {
  const session = loadStoredSession();
  if (!session || (isPlayFabConfigured() && !hasValidCloudSessionTicket())) {
    return {
      ok: false,
      error: session
        ? "Sua sessão expirou (24h). Faça login novamente para resgatar."
        : "Faça login para resgatar.",
      missionId,
      pointsAwarded: 0,
      xpAwarded: 0,
      coinsAwarded: 0,
    };
  }
  const lockKey = `player_routine:${session.playerId}`;
  if (inFlightRoutineClaims.has(lockKey)) {
    return { ok: false, error: "Resgate já em andamento. Aguarde um instante.", missionId, pointsAwarded: 0, xpAwarded: 0, coinsAwarded: 0 };
  }
  inFlightRoutineClaims.add(lockKey);
  try {
    const initialReg = loadRegistry();
    const initialAcc = initialReg[session.playerId];
    if (!initialAcc) {
      return { ok: false, error: "Perfil não encontrado.", missionId, pointsAwarded: 0, xpAwarded: 0, coinsAwarded: 0 };
    }

    const cfg = loadAdminConfig();
    const isAdminSessionActive = isSpecialAdminAccount(initialAcc.profile) && isAdminUnlockedSession();
    if (!canAccessDailyRoutine(initialAcc.profile, isAdminSessionActive, cfg)) {
      return { ok: false, error: "As Missões Semanais ainda não foram liberadas para alunos.", missionId, pointsAwarded: 0, xpAwarded: 0, coinsAwarded: 0 };
    }

    let authoritativeNow = getAuthoritativeNow();

    if (isPlayFabConfigured()) {
      if (!session.sessionTicket || (session.sessionTicket.startsWith("admin-") && !isAdminSessionActive)) {
        return {
          ok: false,
          error: "Sessão expirada (24h). Renove o login para resgatar esta missão semanal.",
          missionId,
          pointsAwarded: 0,
          xpAwarded: 0,
          coinsAwarded: 0,
        };
      }
      const serverUtcMs = await syncPlayFabServerClock(true, session.sessionTicket);
      if (serverUtcMs === null) {
        return {
          ok: false,
          error: "Não foi possível validar a data oficial do servidor. Verifique sua conexão e tente novamente.",
          missionId,
          pointsAwarded: 0,
          xpAwarded: 0,
          coinsAwarded: 0,
        };
      }
      authoritativeNow = new Date(serverUtcMs);
    }

    const liveReg = loadRegistry();
    const acc = liveReg[session.playerId];
    if (!acc) {
      return { ok: false, error: "Perfil não encontrado.", missionId, pointsAwarded: 0, xpAwarded: 0, coinsAwarded: 0 };
    }

    const cloned = structuredClone(acc.profile);
    const res = claimWeeklyMissionForProfile(cloned, missionId, {
      adminConfig: cfg,
      now: authoritativeNow,
    });
    if (!res.ok) return res;

    syncLevelAndPromotionAfterRoutineXp(cloned, cfg);

    const nextAcc: StoredAccount = {
      ...acc,
      profile: cloned,
      updatedAt: new Date().toISOString(),
    };
    grantPassiveMedalsForAccount(nextAcc);

    if (isPlayFabConfigured()) {
      try {
        await pushProfileToPlayFab(nextAcc, session.sessionTicket, { requireUserDataSync: true });
      } catch (err) {
        return {
          ...res,
          ok: false,
          error:
            err instanceof Error && err.message
              ? err.message
              : "Sem conexão com o servidor. Tente novamente para resgatar.",
        };
      }
    }

    const finalReg = loadRegistry();
    finalReg[session.playerId] = nextAcc;
    saveRegistry(finalReg);
    return { ...res, profile: nextAcc.profile };
  } finally {
    inFlightRoutineClaims.delete(lockKey);
  }
}

export interface RetroactiveCoinsAuditStudentSummary {
  playerId: string;
  nick: string;
  fullName: string;
  medalsCount: number;
  coinsBefore: number;
  coinsToAward: number;
  coinsAfter: number;
}

export interface RetroactiveCoinsAuditResult {
  dryRun: boolean;
  scannedCount: number;
  eligibleStudentsCount: number;
  totalCoinsToAward: number;
  cloudPushedCount: number;
  cloudFailedCount?: number;
  cloudSyncError?: string;
  students: RetroactiveCoinsAuditStudentSummary[];
}

/**
 * Audita e (quando `dryRun` é false) retroatribui moedas EXCLUSIVAMENTE com base nas medalhas
 * já conquistadas pelos alunos, enviando os registros atualizados em lotes diretos para o Roster PlayFab.
 */
export async function runRetroactiveCoinsAudit(options?: {
  dryRun?: boolean;
  skipCloudSync?: boolean;
  configOverride?: Partial<PlatformAdminConfig>;
}): Promise<RetroactiveCoinsAuditResult> {
  const dryRun = Boolean(options?.dryRun);
  if (!options?.skipCloudSync && isPlayFabConfigured()) {
    try {
      await syncStudentRosterFromPlayFab(undefined, true);
    } catch {
      /* segue com o cache local mais recente */
    }
  }

  const cfg: PlatformAdminConfig = options?.configOverride
    ? { ...loadAdminConfig(), ...options.configOverride }
    : loadAdminConfig();
  const reg = loadRegistry();
  const customMedalRarities: Record<string, any> = {};
  for (const cm of cfg.customMedals ?? []) {
    if (cm?.id && cm?.rarity) customMedalRarities[cm.id] = cm.rarity;
  }

  const students: RetroactiveCoinsAuditStudentSummary[] = [];
  const cloudRosterUpdates: Record<string, string> = {};
  const pendingLocalCommits: Array<{ regKey: string; cloudKey: string | null; acc: StoredAccount }> = [];
  const seenDedup = new Set<string>();
  let scannedCount = 0;
  let totalCoinsToAward = 0;
  const nowIso = new Date().toISOString();

  for (const [key, acc] of Object.entries(reg)) {
    if (!acc?.profile || acc.profile.deletedAt) continue;
    const dedupId = (acc.profile.nickNormalized || acc.profile.id || key).toLowerCase();
    if (seenDedup.has(dedupId)) continue;
    seenDedup.add(dedupId);
    scannedCount++;
    const coinsBefore = acc.profile.coins ?? 0;

    if (dryRun) {
      const calc = calculateRetroactiveMedalCoins(acc.profile, {
        medalCoinsByRarity: cfg.coinRewardsConfig?.medalCoinsByRarity,
        customMedalRarities,
      });
      if (calc.coinsToAward > 0) {
        totalCoinsToAward += calc.coinsToAward;
        students.push({
          playerId: acc.profile.id,
          nick: acc.profile.nick,
          fullName: acc.profile.full_name,
          medalsCount: calc.breakdown.length,
          coinsBefore,
          coinsToAward: calc.coinsToAward,
          coinsAfter: coinsBefore + calc.coinsToAward,
        });
      }
    } else {
      const clonedAcc: StoredAccount = {
        ...acc,
        profile: structuredClone(acc.profile),
      };
      const prevRewardedCount = Object.keys(clonedAcc.profile.coinRewardedMedalIds ?? {}).length;
      const calc = applyRetroactiveMedalCoins(clonedAcc.profile, {
        medalCoinsByRarity: cfg.coinRewardsConfig?.medalCoinsByRarity,
        customMedalRarities,
        nowIso,
      });
      const nextRewardedCount = Object.keys(clonedAcc.profile.coinRewardedMedalIds ?? {}).length;
      const hasMeaningfulChange = calc.coinsToAward > 0 || nextRewardedCount > prevRewardedCount;
      if (hasMeaningfulChange) {
        clonedAcc.updatedAt = nowIso;
        const cloudKey = !isSpecialAdminAccount(clonedAcc.profile)
          ? getStudentRosterCloudKey(clonedAcc.profile)
          : null;
        if (cloudKey) {
          cloudRosterUpdates[cloudKey] = buildStudentRosterCloudEntry(clonedAcc, cfg);
        }
        pendingLocalCommits.push({ regKey: key, cloudKey, acc: clonedAcc });
      }
      if (calc.coinsToAward > 0) {
        totalCoinsToAward += calc.coinsToAward;
        students.push({
          playerId: clonedAcc.profile.id,
          nick: clonedAcc.profile.nick,
          fullName: clonedAcc.profile.full_name,
          medalsCount: calc.breakdown.length,
          coinsBefore,
          coinsToAward: calc.coinsToAward,
          coinsAfter: clonedAcc.profile.coins ?? coinsBefore + calc.coinsToAward,
        });
      }
    }
  }

  let cloudPushedCount = 0;
  let cloudFailedCount = 0;
  let cloudSyncError: string | undefined;
  if (!dryRun && pendingLocalCommits.length > 0) {
    let failedKeySet = new Set<string>();
    if (!options?.skipCloudSync && isPlayFabConfigured() && Object.keys(cloudRosterUpdates).length > 0) {
      try {
        const pushRes = await pushRosterUpdatesInBatches(cloudRosterUpdates);
        cloudPushedCount = pushRes.pushedCount;
        cloudFailedCount = pushRes.failedCount;
        cloudSyncError = pushRes.error;
        failedKeySet = new Set(pushRes.failedKeys);
      } catch (err) {
        console.warn("[RetroCoinsAudit] Falha ao enviar atualizações em lote para o Roster:", err);
        cloudFailedCount = Object.keys(cloudRosterUpdates).length;
        cloudSyncError = err instanceof Error ? err.message : "Erro ao sincronizar lotes com o PlayFab.";
        failedKeySet = new Set(Object.keys(cloudRosterUpdates));
      }
    }

    // Só grava localmente os alunos cujos lotes na nuvem foram confirmados (permite reenvio seguro dos falhos)
    const freshReg = loadRegistry();
    let committedAny = false;
    for (const item of pendingLocalCommits) {
      if (item.cloudKey && failedKeySet.has(item.cloudKey)) continue;
      freshReg[item.regKey] = item.acc;
      committedAny = true;
    }
    if (committedAny) {
      saveRegistry(freshReg);
    }
  }

  students.sort((a, b) => b.coinsToAward - a.coinsToAward);

  return {
    dryRun,
    scannedCount,
    eligibleStudentsCount: students.length,
    totalCoinsToAward,
    cloudPushedCount,
    cloudFailedCount,
    cloudSyncError,
    students,
  };
}

export interface RetroactiveDay1StudentSummary {
  playerId: string;
  nick: string;
  fullName: string;
  latestActivityDate: string | null;
  day1DateKey: string;
  pointsToAward: number;
  xpToAward: number;
  coinsToAward: number;
}

export interface RetroactiveDay1AuditResult {
  dryRun: boolean;
  scannedCount: number;
  eligibleStudentsCount: number;
  totalPointsToAward: number;
  totalXpToAward: number;
  totalCoinsToAward: number;
  cloudPushedCount: number;
  cloudFailedCount?: number;
  cloudSyncError?: string;
  students: RetroactiveDay1StudentSummary[];
}

/**
 * Audita e (quando `dryRun` é false) aplica a Retrocoleta do Dia 1 (Segunda-feira)
 * para alunos que estiveram ativos/logados nos últimos `daysWindow` dias (padrão: 3),
 * usando o horário oficial UTC-4 do servidor PlayFab e só marcando localmente os lotes confirmados.
 */
export async function runRetroactiveDay1CheckInAudit(options?: {
  dryRun?: boolean;
  skipCloudSync?: boolean;
  todayKey?: string;
  day1DateKey?: string;
  daysWindow?: number;
  grantMissingRewards?: boolean;
  configOverride?: Partial<PlatformAdminConfig>;
}): Promise<RetroactiveDay1AuditResult> {
  const dryRun = Boolean(options?.dryRun);
  let authoritativeTodayKey = options?.todayKey;
  if (!options?.skipCloudSync && isPlayFabConfigured()) {
    try {
      const serverUtcMs = await syncPlayFabServerClock(true);
      if (!authoritativeTodayKey && serverUtcMs !== null) {
        authoritativeTodayKey = formatUtcMsToOfficialDateKey(serverUtcMs);
      }
      await syncStudentRosterFromPlayFab(undefined, true);
    } catch {
      /* segue com o cache local mais recente */
    }
  }
  const resolvedTodayKey = authoritativeTodayKey ?? getAuthoritativeDateKey();

  const cfg: PlatformAdminConfig = options?.configOverride
    ? { ...loadAdminConfig(), ...options.configOverride }
    : loadAdminConfig();
  const reg = loadRegistry();
  const students: RetroactiveDay1StudentSummary[] = [];
  const cloudRosterUpdates: Record<string, string> = {};
  const pendingLocalCommits: Array<{ regKey: string; cloudKey: string | null; acc: StoredAccount }> = [];
  const seenDedup = new Set<string>();
  let scannedCount = 0;
  let totalPointsToAward = 0;
  let totalXpToAward = 0;
  let totalCoinsToAward = 0;
  const nowIso = new Date().toISOString();

  for (const [key, acc] of Object.entries(reg)) {
    if (!acc?.profile || acc.profile.deletedAt) continue;
    const dedupId = (acc.profile.nickNormalized || acc.profile.id || key).toLowerCase();
    if (seenDedup.has(dedupId)) continue;
    seenDedup.add(dedupId);
    scannedCount++;

    if (dryRun) {
      const ev = evaluateRetroactiveDay1CheckIn(acc.profile, cfg, {
        todayKey: resolvedTodayKey,
        day1DateKey: options?.day1DateKey,
        daysWindow: options?.daysWindow ?? 3,
        grantMissingRewards: options?.grantMissingRewards !== false,
      });
      if (ev.eligible) {
        totalPointsToAward += ev.pointsToAward;
        totalXpToAward += ev.xpToAward;
        totalCoinsToAward += ev.coinsToAward;
        students.push({
          playerId: acc.profile.id,
          nick: acc.profile.nick,
          fullName: acc.profile.full_name,
          latestActivityDate: ev.latestActivityDate,
          day1DateKey: ev.day1DateKey,
          pointsToAward: ev.pointsToAward,
          xpToAward: ev.xpToAward,
          coinsToAward: ev.coinsToAward,
        });
      }
    } else {
      const clonedAcc: StoredAccount = {
        ...acc,
        profile: structuredClone(acc.profile),
      };
      const ev = applyRetroactiveDay1CheckIn(clonedAcc.profile, cfg, {
        todayKey: resolvedTodayKey,
        day1DateKey: options?.day1DateKey,
        daysWindow: options?.daysWindow ?? 3,
        grantMissingRewards: options?.grantMissingRewards !== false,
        nowIso,
      });
      if (ev.eligible) {
        if (ev.xpToAward > 0) {
          syncLevelAndPromotionAfterRoutineXp(clonedAcc.profile, cfg);
        }
        clonedAcc.updatedAt = nowIso;
        const cloudKey = !isSpecialAdminAccount(clonedAcc.profile)
          ? getStudentRosterCloudKey(clonedAcc.profile)
          : null;
        if (cloudKey) {
          cloudRosterUpdates[cloudKey] = buildStudentRosterCloudEntry(clonedAcc, cfg);
        }
        pendingLocalCommits.push({ regKey: key, cloudKey, acc: clonedAcc });
        totalPointsToAward += ev.pointsToAward;
        totalXpToAward += ev.xpToAward;
        totalCoinsToAward += ev.coinsToAward;
        students.push({
          playerId: clonedAcc.profile.id,
          nick: clonedAcc.profile.nick,
          fullName: clonedAcc.profile.full_name,
          latestActivityDate: ev.latestActivityDate,
          day1DateKey: ev.day1DateKey,
          pointsToAward: ev.pointsToAward,
          xpToAward: ev.xpToAward,
          coinsToAward: ev.coinsToAward,
        });
      }
    }
  }

  let cloudPushedCount = 0;
  let cloudFailedCount = 0;
  let cloudSyncError: string | undefined;
  if (!dryRun && pendingLocalCommits.length > 0) {
    let failedKeySet = new Set<string>();
    if (!options?.skipCloudSync && isPlayFabConfigured() && Object.keys(cloudRosterUpdates).length > 0) {
      try {
        const pushRes = await pushRosterUpdatesInBatches(cloudRosterUpdates);
        cloudPushedCount = pushRes.pushedCount;
        cloudFailedCount = pushRes.failedCount;
        cloudSyncError = pushRes.error;
        failedKeySet = new Set(pushRes.failedKeys);
      } catch (err) {
        console.warn("[RetroDay1Audit] Falha ao enviar atualizações em lote para o Roster:", err);
        cloudFailedCount = Object.keys(cloudRosterUpdates).length;
        cloudSyncError = err instanceof Error ? err.message : "Erro ao sincronizar lotes com o PlayFab.";
        failedKeySet = new Set(Object.keys(cloudRosterUpdates));
      }
    }

    const freshReg = loadRegistry();
    let committedAny = false;
    for (const item of pendingLocalCommits) {
      if (item.cloudKey && failedKeySet.has(item.cloudKey)) continue;
      freshReg[item.regKey] = item.acc;
      committedAny = true;
    }
    if (committedAny) {
      saveRegistry(freshReg);
    }
  }

  students.sort((a, b) => (b.latestActivityDate ?? "").localeCompare(a.latestActivityDate ?? ""));

  return {
    dryRun,
    scannedCount,
    eligibleStudentsCount: students.length,
    totalPointsToAward,
    totalXpToAward,
    totalCoinsToAward,
    cloudPushedCount,
    cloudFailedCount,
    cloudSyncError,
    students,
  };
}

export { ALL_GAME_IDS };
