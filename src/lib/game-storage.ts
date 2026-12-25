// Storage helpers for best scores per game
import { safeLocalStorageSet } from "./storage-guard.ts";

const KEY = "desafios-logica-stats-v1";
const LAST_KEY = "desafios-logica-last-v1";

export type GameId =
  | "logica"
  | "cartesiano"
  | "robogrid"
  | "rpg"
  | "variaveis"
  | "formas"
  | "memoria"
  | "minado"
  | "porcentagem"
  | "completar"
  | "spacequest";

export const ALL_GAME_IDS: GameId[] = [
  "logica",
  "cartesiano",
  "formas",
  "memoria",
  "variaveis",
  "robogrid",
  "porcentagem",
  "minado",
  "completar",
  "rpg",
  "spacequest",
];

export const GAME_NAMES: Record<GameId, string> = {
  logica: "Lógica Matemática",
  cartesiano: "Plano Cartesiano",
  formas: "Formas e Cores",
  memoria: "Memória das Cores",
  variaveis: "Caça às Variáveis",
  robogrid: "RoboGrid",
  porcentagem: "Desafio das Partes",
  minado: "Campo Minado Lógico",
  completar: "Completando a Lógica",
  rpg: "Batalha de Robôs",
  spacequest: "Space Quest",
};

export interface GameStats {
  bestScore: number;
  bestLevel: number;
  plays?: number;
}

export type AllStats = Record<GameId, GameStats>;

export interface LastMatch {
  score: number;
  correct: number;
  wrong: number;
  level: number;
  at: number; // epoch ms
  /** Optional game mode (games that have more than one). */
  mode?: string;
  /** Explicitly marks whether the player won or lost the duel/match (e.g., in X1 online mode). */
  won?: boolean;
  /** Indicates whether the match was played in local team mode (reduces XP by 4X) */
  isTeam?: boolean;
}

type MatchListener = (id: GameId, match: LastMatch) => void;
let matchListener: MatchListener | null = null;

/** Lets the logged-in profile record every finished match. */
export function onMatchSaved(fn: MatchListener | null) {
  matchListener = fn;
}

export type AllLastMatches = Partial<Record<GameId, LastMatch>>;

export const DEFAULT_STATS: AllStats = {
  logica: { bestScore: 0, bestLevel: 1 },
  cartesiano: { bestScore: 0, bestLevel: 1 },
  robogrid: { bestScore: 0, bestLevel: 1 },
  rpg: { bestScore: 0, bestLevel: 1 },
  variaveis: { bestScore: 0, bestLevel: 1 },
  formas: { bestScore: 0, bestLevel: 1 },
  memoria: { bestScore: 0, bestLevel: 1 },
  minado: { bestScore: 0, bestLevel: 1 },
  porcentagem: { bestScore: 0, bestLevel: 1 },
  completar: { bestScore: 0, bestLevel: 1 },
  spacequest: { bestScore: 0, bestLevel: 1 },
};

function sanitizeNonNegativeInt(val: unknown, fallback = 0): number {
  const n = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(fallback, Math.floor(n));
}

export function loadStats(): AllStats {
  if (typeof window === "undefined") return { ...DEFAULT_STATS };
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_STATS };
    const parsed = JSON.parse(raw) as Record<string, Partial<GameStats> | undefined>;
    const sanitized: AllStats = { ...DEFAULT_STATS };
    if (parsed && typeof parsed === "object") {
      for (const id of ALL_GAME_IDS) {
        const entry = parsed[id];
        if (entry && typeof entry === "object") {
          const plays = entry.plays !== undefined ? sanitizeNonNegativeInt(entry.plays, 0) : undefined;
          sanitized[id] = {
            bestScore: sanitizeNonNegativeInt(entry.bestScore, 0),
            bestLevel: sanitizeNonNegativeInt(entry.bestLevel, 1),
            ...(plays !== undefined ? { plays } : {}),
          };
        }
      }
    }
    return sanitized;
  } catch {
    return { ...DEFAULT_STATS };
  }
}

export function saveStats(stats: AllStats) {
  if (typeof window === "undefined") return;
  safeLocalStorageSet(KEY, JSON.stringify(stats));
}

export function clearLocalStats() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(KEY);
    window.localStorage.removeItem(LAST_KEY);
  } catch {
    /* ignore */
  }
}

export function updateBest(id: GameId, score: number, level: number): AllStats {
  const safeScore = sanitizeNonNegativeInt(score, 0);
  const safeLevel = sanitizeNonNegativeInt(level, 1);
  const cur = loadStats();
  const next: AllStats = {
    ...cur,
    [id]: {
      bestScore: Math.max(cur[id]?.bestScore ?? 0, safeScore),
      bestLevel: Math.max(cur[id]?.bestLevel ?? 1, safeLevel),
      plays: (cur[id]?.plays ?? 0) + 1,
    },
  };
  saveStats(next);
  return next;
}

function loadAllLast(): AllLastMatches {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(LAST_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as AllLastMatches) : {};
  } catch {
    return {};
  }
}

export function loadLastMatch(id: GameId): LastMatch | null {
  return loadAllLast()[id] ?? null;
}

export function clearLastMatch(id: GameId): void {
  if (typeof window === "undefined") return;
  const all = loadAllLast();
  if (!(id in all)) return;
  delete all[id];
  safeLocalStorageSet(LAST_KEY, JSON.stringify(all));
}

export function saveLastMatch(id: GameId, match: Omit<LastMatch, "at"> & { at?: number }) {
  if (typeof window === "undefined") return;
  const all = loadAllLast();
  const full: LastMatch = {
    ...match,
    score: sanitizeNonNegativeInt(match.score, 0),
    correct: sanitizeNonNegativeInt(match.correct, 0),
    wrong: sanitizeNonNegativeInt(match.wrong, 0),
    level: sanitizeNonNegativeInt(match.level, 1),
    at: Number.isFinite(match.at) ? (match.at as number) : Date.now(),
  };
  all[id] = full;
  safeLocalStorageSet(LAST_KEY, JSON.stringify(all));
  try {
    matchListener?.(id, full);
  } catch {
    /* ignore */
  }
}
