/**
 * Módulo de Códigos Promocionais e QR Codes (Promo Codes System)
 * Suporta 6 padrões de máscara de alta entropia, proteção contra brute-force / timing attacks,
 * transações atômicas de resgate e trava de acesso para contas de teste (Zheret & Lord).
 */
import { awardCareerPoints, checkLevelPromotionPoints, creditCoinMetrics } from "./career-points.ts";
import { calculatePlayerLevel, nickSlug, syncLevelStageProgress } from "./player-profile.ts";
import { recordScoreLedgerEntry } from "./score-history-ledger.ts";
import { calculateDuplicateCosmeticCompensation, normalizeCardPackId } from "./chests-catalog.ts";
import {
  ensureLevel5InitialLetterUnlock,
  grantCosmeticToProfile,
  mergeWithDefaultAuras,
  mergeWithDefaultAvatars,
} from "./cosmetics-catalog.ts";
import { ALL_GAME_IDS } from "./game-storage.ts";
import { getEnabledGameIdsSet } from "./medals-catalog.ts";
import {
  acquireCanonicalConfigWriteTicket,
  callPlayFabClient,
  getAdminPlayFabTicket,
  getAuthoritativeNow,
  isPlayFabConfigured,
  loadStoredSession,
  type PlayerProfile,
} from "./playfab.ts";
import { safeLocalStorageSet } from "./storage-guard.ts";

function readCachedAdminLevelConfig(): { maxAvailableGames: number; levelCoinStep: number } {
  const fallback = { maxAvailableGames: ALL_GAME_IDS.length, levelCoinStep: 10 };
  if (typeof window === "undefined") return fallback;
  try {
    for (const key of ["desafios-remote-admin-config-v1", "desafios-logica-admin-config-v1"]) {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const cfg = JSON.parse(raw);
      if (!cfg || typeof cfg !== "object") continue;
      const enabledSet = getEnabledGameIdsSet(cfg.enabledGames);
      const step = Number(cfg?.coinRewardsConfig?.levelCoinStep);
      return {
        maxAvailableGames: Math.max(1, enabledSet.size || ALL_GAME_IDS.length),
        levelCoinStep: Number.isFinite(step) && step >= 0 ? step : 10,
      };
    }
  } catch {
    /* ignore */
  }
  return fallback;
}

export type PromoCodePattern =
  | "padrao_1" // LNNNL-LNNNL (ex: A124C-D123A)
  | "padrao_2" // NNNL-LNNN   (ex: 123A-C121)
  | "padrao_3" // NLLN-NLLN   (ex: 1AV5-4BC1)
  | "padrao_4" // NNLL-LLNN   (ex: 33AA-BB44)
  | "padrao_5" // LLNN-NNLL   (ex: AA55-66BB)
  | "padrao_6"; // LNLNLN-LNLN (ex: G1H2I3-J1K2)

export const PROMO_CODE_PATTERN_NAMES: Record<PromoCodePattern, { name: string; format: string; example: string }> = {
  padrao_1: { name: "Padrão 1 (LNNNL-LNNNL)", format: "Letra, 3 dígitos, Letra - Letra, 3 dígitos, Letra", example: "A124C-D123A" },
  padrao_2: { name: "Padrão 2 (NNNL-LNNN)", format: "3 dígitos, Letra - Letra, 3 dígitos", example: "123A-C121" },
  padrao_3: { name: "Padrão 3 (NLLN-NLLN)", format: "Dígito, 2 Letras, Dígito - Dígito, 2 Letras, Dígito", example: "1AV5-4BC1" },
  padrao_4: { name: "Padrão 4 (NNLL-LLNN)", format: "2 Dígitos, 2 Letras - 2 Letras, 2 Dígitos", example: "33AA-BB44" },
  padrao_5: { name: "Padrão 5 (LLNN-NNLL)", format: "2 Letras, 2 Dígitos - 2 Dígitos, 2 Letras", example: "AA55-66BB" },
  padrao_6: { name: "Padrão 6 (LNLNLN-LNLN)", format: "Alternado 6 chars - Alternado 4 chars", example: "G1H2I3-J1K2" },
};

// Alfabeto sanitizado (sem I, L, O, S para evitar confusão visual)
const SAFE_LETTERS = "ABCDEFGHJKMNPQRTUVWXYZ";
// Dígitos sanitizados (sem 0 e 1)
const SAFE_DIGITS = "23456789";

export type PromoRewardItemCategory = "chest" | "card_pack";

export interface PromoRewardItemPayload {
  category: PromoRewardItemCategory;
  itemId: string;
  label: string;
  quantity: number;
}

export const PROMO_CHEST_PRESETS: readonly { id: string; label: string }[] = [
  { id: "weekly_common", label: "Baú Semanal Comum" },
  { id: "weekly_epic", label: "Grande Baú Semanal" },
  { id: "quantum_logic", label: "Baú de Lógica Quântica" },
  { id: "event_special", label: "Baú Especial de Evento" },
] as const;

export interface PromoCodeRewardPayload {
  xp: number;
  points: number;
  coins?: number;
  chestName?: string;
  chestQuantity?: number;
  rewardItem?: PromoRewardItemPayload;
  cosmeticKind?: "avatar" | "aura";
  cosmeticId?: string;
  avatarPieceId?: string;
}

export interface PromoCodeItem {
  id: string;
  code: string; // formato visual em caixa alta com hífen
  cleanCode: string; // sem traços nem espaços, para busca rápida
  pattern: PromoCodePattern;
  batchId?: string; // ID único do lote daquela leva
  batchName: string;
  allowMultiplePerStudent?: boolean; // se true, aluno pode resgatar vários; se false, 1x por aluno
  status: "active" | "claimed";
  rewards: PromoCodeRewardPayload;
  createdAt: string;
  createdBy: string;
  claimedByStudentId?: string;
  claimedByNick?: string;
  claimedByFullName?: string;
  claimedBySchool?: string;
  claimedAt?: string;
  hiddenForAdmin?: boolean; // Soft Delete
  pendingCloudSync?: boolean; // Preserva lote recém-criado localmente até confirmar upload na nuvem
}

export interface PromoCodeInspectResult {
  valid: boolean;
  status: "active" | "already_claimed" | "invalid" | "rate_limited";
  code?: string;
  rewards?: PromoCodeRewardPayload;
  errorMessage?: string;
  cooldownSeconds?: number;
}

export interface PromoCodeClaimResult {
  success: boolean;
  code: string;
  rewards?: PromoCodeRewardPayload;
  errorMessage?: string;
  updatedProfile?: PlayerProfile;
}

// Chaves de armazenamento
const PROMO_CODES_LOCAL_KEY = "desafios_promo_codes_v1";
const PROMO_TOMBSTONES_LOCAL_KEY = "desafios_promo_codes_deleted_v1";
const PROMO_RATE_LIMIT_LOCAL_KEY = "desafios_promo_rate_limit_v1";
export const PROMO_CODES_SHARED_GROUP_ID = "SEMED_PROMO_CODES_V1";

// Cache em memória
let inMemoryPromoCodes: PromoCodeItem[] = [];
let memoryLoaded = false;
const inMemoryDeletedCleanCodes = new Set<string>();
let deletedMemoryLoaded = false;

// Rate limiting de tentativas inválidas por aluno
interface RateLimitTracker {
  failedAttempts: number;
  blockedUntil?: number;
}
const rateLimitMap = new Map<string, RateLimitTracker>();
let rateLimitLoaded = false;

function ensureRateLimitLoaded(): void {
  if (rateLimitLoaded) return;
  rateLimitLoaded = true;
  try {
    if (typeof window === "undefined") return;
    const raw = window.localStorage.getItem(PROMO_RATE_LIMIT_LOCAL_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, RateLimitTracker>;
    if (parsed && typeof parsed === "object") {
      for (const [k, v] of Object.entries(parsed)) {
        if (v && typeof v.failedAttempts === "number") {
          rateLimitMap.set(k, v);
        }
      }
    }
  } catch {
    /* ignore */
  }
}

function saveRateLimitStore(): void {
  try {
    if (typeof window === "undefined") return;
    const obj: Record<string, RateLimitTracker> = {};
    for (const [k, v] of rateLimitMap.entries()) {
      obj[k] = v;
    }
    safeLocalStorageSet(PROMO_RATE_LIMIT_LOCAL_KEY, JSON.stringify(obj));
  } catch {
    /* ignore */
  }
}

export function loadDeletedPromoCleanCodes(): Set<string> {
  if (deletedMemoryLoaded) return inMemoryDeletedCleanCodes;
  deletedMemoryLoaded = true;
  try {
    if (typeof window !== "undefined") {
      const raw = window.localStorage.getItem(PROMO_TOMBSTONES_LOCAL_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (typeof item === "string" && item.trim()) {
              inMemoryDeletedCleanCodes.add(item.trim().toUpperCase());
            }
          }
        }
      }
    }
  } catch {
    /* ignore */
  }
  return inMemoryDeletedCleanCodes;
}

export const MAX_PROMO_TOMBSTONES = 200;

function saveDeletedPromoCleanCodes(set: Set<string>): void {
  deletedMemoryLoaded = true;
  for (const c of set) inMemoryDeletedCleanCodes.add(c);
  if (inMemoryDeletedCleanCodes.size > MAX_PROMO_TOMBSTONES) {
    const trimmed = Array.from(inMemoryDeletedCleanCodes).slice(-MAX_PROMO_TOMBSTONES);
    inMemoryDeletedCleanCodes.clear();
    for (const c of trimmed) inMemoryDeletedCleanCodes.add(c);
  }
  try {
    if (typeof window !== "undefined") {
      safeLocalStorageSet(PROMO_TOMBSTONES_LOCAL_KEY, JSON.stringify(Array.from(inMemoryDeletedCleanCodes)));
    }
  } catch {
    /* ignore */
  }
}

function addDeletedPromoCleanCode(cleanCode: string): void {
  const clean = normalizePromoCodeInput(cleanCode);
  if (!clean) return;
  const set = loadDeletedPromoCleanCodes();
  set.add(clean);
  saveDeletedPromoCleanCodes(set);
}

/** Contas de teste legadas (mantido para compatibilidade de testes/referência) */
export const PROMO_CODE_TESTER_ACCOUNTS = ["zheret", "lord"];

/** Verifica se o perfil atual tem acesso liberado ao resgate de códigos */
export function canAccessPromoCodeRedeem(profile?: Partial<PlayerProfile> | null): boolean {
  if (!profile) return false;
  if (profile.isAdmin) return true;
  return Boolean((profile.id && profile.id.trim()) || (profile.nick && profile.nick.trim()));
}

/** Gera um caractere aleatório usando CSPRNG (crypto.getRandomValues) quando disponível */
function pickRandomChar(chars: string): string {
  const cryptoObj = typeof globalThis !== "undefined" ? globalThis.crypto : undefined;
  if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / chars.length) * chars.length;
    let rand = 0;
    do {
      cryptoObj.getRandomValues(buf);
      rand = buf[0];
    } while (rand >= limit);
    return chars.charAt(rand % chars.length);
  }
  const idx = Math.floor(Math.random() * chars.length);
  return chars.charAt(idx);
}

/** Gera um código individual baseado na regra da máscara */
export function generateSingleCode(pattern: PromoCodePattern): string {
  const L = () => pickRandomChar(SAFE_LETTERS);
  const N = () => pickRandomChar(SAFE_DIGITS);

  switch (pattern) {
    case "padrao_1": // LNNNL-LNNNL
      return `${L()}${N()}${N()}${N()}${L()}-${L()}${N()}${N()}${N()}${L()}`;
    case "padrao_2": // NNNL-LNNN
      return `${N()}${N()}${N()}${L()}-${L()}${N()}${N()}${N()}`;
    case "padrao_3": // NLLN-NLLN
      return `${N()}${L()}${L()}${N()}-${N()}${L()}${L()}${N()}`;
    case "padrao_4": // NNLL-LLNN
      return `${N()}${N()}${L()}${L()}-${L()}${L()}${N()}${N()}`;
    case "padrao_5": // LLNN-NNLL
      return `${L()}${L()}${N()}${N()}-${N()}${N()}${L()}${L()}`;
    case "padrao_6": // LNLNLN-LNLN
      return `${L()}${N()}${L()}${N()}${L()}${N()}-${L()}${N()}${L()}${N()}`;
    default:
      return `${L()}${N()}${N()}${N()}${L()}-${L()}${N()}${N()}${N()}${L()}`;
  }
}

/** Normaliza string de código digitada pelo usuário */
export function normalizePromoCodeInput(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/** Carrega os códigos salvos no armazenamento local */
export function loadLocalPromoCodes(): PromoCodeItem[] {
  if (memoryLoaded) {
    return inMemoryPromoCodes;
  }
  try {
    const raw = typeof window !== "undefined" ? window.localStorage.getItem(PROMO_CODES_LOCAL_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        inMemoryPromoCodes = parsed;
        memoryLoaded = true;
        return inMemoryPromoCodes;
      }
    }
  } catch {
    /* ignore parse error */
  }
  memoryLoaded = true;
  return inMemoryPromoCodes;
}

/** Salva a lista de códigos no armazenamento local */
export function saveLocalPromoCodes(codes: PromoCodeItem[]): void {
  inMemoryPromoCodes = codes;
  memoryLoaded = true;
  try {
    if (typeof window !== "undefined") {
      safeLocalStorageSet(PROMO_CODES_LOCAL_KEY, JSON.stringify(codes));
    }
  } catch {
    /* ignore write error */
  }
}

export function measurePromoCatalogBytes(codes: PromoCodeItem[] = loadLocalPromoCodes()): number {
  const json = JSON.stringify(codes);
  return typeof TextEncoder !== "undefined" ? new TextEncoder().encode(json).length : json.length;
}

/**
 * Remove do catálogo códigos já resgatados/ocultos mais antigos que `maxAgeDays` (padrão: 90 dias)
 * para manter o SharedGroup `SEMED_PROMO_CODES_V1` bem abaixo do limite de 100 KB do PlayFab.
 */
export function archiveOldClaimedPromoCodes(
  codes: PromoCodeItem[],
  options?: { maxAgeDays?: number; nowMs?: number },
): { remaining: PromoCodeItem[]; archivedCount: number } {
  const maxAgeDays = Math.max(7, Math.floor(options?.maxAgeDays ?? 90));
  const nowMs = options?.nowMs ?? Date.now();
  const cutoffMs = nowMs - maxAgeDays * 86_400_000;
  let archivedCount = 0;

  const remaining = codes.filter((item) => {
    if (!item) return false;
    const isTerminal = item.status === "claimed" || Boolean(item.hiddenForAdmin);
    if (!isTerminal) return true;
    const refIso = item.claimedAt || item.createdAt;
    const refMs = Date.parse(refIso || "");
    if (Number.isFinite(refMs) && refMs < cutoffMs) {
      archivedCount += 1;
      return false;
    }
    return true;
  });

  return { remaining, archivedCount };
}

/**
 * Cria um lote de códigos únicos, garantindo que não colidam com códigos existentes.
 */
function generateSecureIdSuffix(len = 6): string {
  const alphabet = "0123456789abcdefghijklmnopqrstuvwxyz";
  const cryptoObj = typeof globalThis !== "undefined" ? globalThis.crypto : undefined;
  let out = "";
  if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
    const buf = new Uint32Array(len);
    cryptoObj.getRandomValues(buf);
    for (let i = 0; i < len; i++) {
      out += alphabet.charAt(buf[i] % alphabet.length);
    }
    return out;
  }
  for (let i = 0; i < len; i++) {
    out += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
  }
  return out;
}

export function generatePromoCodesBatch(options: {
  count: number;
  pattern: PromoCodePattern;
  rewards: PromoCodeRewardPayload;
  batchName: string;
  createdBy: string;
  allowMultiplePerStudent?: boolean;
}): PromoCodeItem[] {
  const currentList = loadLocalPromoCodes();
  const existingCleanCodes = new Set(currentList.map((c) => c.cleanCode));
  const newBatch: PromoCodeItem[] = [];
  const nowIso = new Date().toISOString();
  const batchId = `batch_${Date.now()}_${generateSecureIdSuffix(6)}`;
  const allowMultiple = options.allowMultiplePerStudent ?? false;

  let attempts = 0;
  const maxAttempts = options.count * 50;

  while (newBatch.length < options.count && attempts < maxAttempts) {
    attempts++;
    const formatted = generateSingleCode(options.pattern);
    const clean = normalizePromoCodeInput(formatted);

    if (!existingCleanCodes.has(clean)) {
      existingCleanCodes.add(clean);
      const item: PromoCodeItem = {
        id: `promo_${Date.now()}_${generateSecureIdSuffix(6)}`,
        code: formatted,
        cleanCode: clean,
        pattern: options.pattern,
        batchId,
        batchName: options.batchName || "Lote Padrão",
        allowMultiplePerStudent: allowMultiple,
        status: "active",
        rewards: {
          xp: Math.max(0, Math.floor(Number(options.rewards.xp) || 0)),
          points: Math.max(0, Math.floor(Number(options.rewards.points) || 0)),
          ...(options.rewards.coins && options.rewards.coins > 0
            ? { coins: Math.max(0, Math.floor(Number(options.rewards.coins) || 0)) }
            : {}),
          ...(options.rewards.cosmeticKind ? { cosmeticKind: options.rewards.cosmeticKind } : {}),
          ...(options.rewards.cosmeticId ? { cosmeticId: options.rewards.cosmeticId } : {}),
          ...(options.rewards.avatarPieceId ? { avatarPieceId: options.rewards.avatarPieceId } : {}),
          chestName: options.rewards.chestName,
          chestQuantity: options.rewards.chestQuantity,
          rewardItem: options.rewards.rewardItem
            ? {
                ...options.rewards.rewardItem,
                quantity: Math.max(1, Math.floor(options.rewards.rewardItem.quantity || 1)),
              }
            : undefined,
        },
        createdAt: nowIso,
        createdBy: options.createdBy || "admin",
        pendingCloudSync: true,
      };
      newBatch.push(item);
    }
  }

  const updated = [...newBatch, ...currentList];
  saveLocalPromoCodes(updated);
  return newBatch;
}

/**
 * Exclui um código do sistema:
 * - Se estiver 'active': remove fisicamente da lista (Hard Delete).
 * - Se estiver 'claimed': marca 'hiddenForAdmin: true' (Soft Delete), preservando o histórico contábil.
 */
export function deletePromoCode(codeId: string): { success: boolean; mode: "hard_deleted" | "soft_deleted" } {
  const list = loadLocalPromoCodes();
  const target = list.find((c) => c.id === codeId);
  if (!target) return { success: false, mode: "hard_deleted" };

  if (target.status === "active") {
    addDeletedPromoCleanCode(target.cleanCode);
    const remaining = list.filter((c) => c.id !== codeId);
    saveLocalPromoCodes(remaining);
    return { success: true, mode: "hard_deleted" };
  } else {
    target.hiddenForAdmin = true;
    saveLocalPromoCodes([...list]);
    return { success: true, mode: "soft_deleted" };
  }
}

/**
 * Sistema Anti-Quebra: Verifica se o aluno está sob cooldown por excesso de falhas.
 */
export function checkStudentPromoRateLimit(studentId: string): {
  blocked: boolean;
  remainingSeconds: number;
  failedCount: number;
} {
  ensureRateLimitLoaded();
  const cleanId = nickSlug(studentId);
  const now = getAuthoritativeNow().getTime();
  const tracker = rateLimitMap.get(cleanId);

  if (!tracker) {
    return { blocked: false, remainingSeconds: 0, failedCount: 0 };
  }

  if (tracker.blockedUntil && tracker.blockedUntil > now) {
    const remainingSeconds = Math.ceil((tracker.blockedUntil - now) / 1000);
    return { blocked: true, remainingSeconds, failedCount: tracker.failedAttempts };
  }

  return { blocked: false, remainingSeconds: 0, failedCount: tracker.failedAttempts };
}

/** Registra tentativa falha e calcula o cooldown adaptativo */
export function recordFailedPromoAttempt(studentId: string): { blocked: boolean; remainingSeconds: number } {
  ensureRateLimitLoaded();
  const cleanId = nickSlug(studentId);
  const now = getAuthoritativeNow().getTime();
  const tracker = rateLimitMap.get(cleanId) ?? { failedAttempts: 0 };
  tracker.failedAttempts += 1;

  let cooldownMs = 0;
  if (tracker.failedAttempts >= 10) {
    cooldownMs = 60 * 60 * 1000; // 1 hora
  } else if (tracker.failedAttempts >= 6) {
    cooldownMs = 5 * 60 * 1000; // 5 minutos
  } else if (tracker.failedAttempts >= 3) {
    cooldownMs = 60 * 1000; // 60 segundos
  }

  if (cooldownMs > 0) {
    tracker.blockedUntil = now + cooldownMs;
    rateLimitMap.set(cleanId, tracker);
    saveRateLimitStore();
    return { blocked: true, remainingSeconds: Math.ceil(cooldownMs / 1000) };
  }

  rateLimitMap.set(cleanId, tracker);
  saveRateLimitStore();
  return { blocked: false, remainingSeconds: 0 };
}

/** Limpa tentativas falhas após resgate legítimo */
export function resetStudentPromoFailedAttempts(studentId: string): void {
  ensureRateLimitLoaded();
  const cleanId = nickSlug(studentId);
  rateLimitMap.delete(cleanId);
  saveRateLimitStore();
}

/**
 * Etapa 1: Inspeciona a prévia do código sem consumi-lo (apenas leitura segura).
 */
export function inspectPromoCode(
  rawInput: string,
  studentId: string,
  studentProfile?: Pick<PlayerProfile, "claimedPromoCodeIds" | "claimedPromoBatchIds"> | null,
): PromoCodeInspectResult {
  const rateLimit = checkStudentPromoRateLimit(studentId);
  if (rateLimit.blocked) {
    return {
      valid: false,
      status: "rate_limited",
      cooldownSeconds: rateLimit.remainingSeconds,
      errorMessage: `Muitas tentativas inválidas. Aguarde ${rateLimit.remainingSeconds}s antes de tentar novamente.`,
    };
  }

  const clean = normalizePromoCodeInput(rawInput);
  if (!clean || clean.length < 6) {
    return {
      valid: false,
      status: "invalid",
      errorMessage: "Insira um código válido com no mínimo 6 caracteres.",
    };
  }

  if (
    Array.isArray(studentProfile?.claimedPromoCodeIds) &&
    studentProfile.claimedPromoCodeIds.includes(clean)
  ) {
    return {
      valid: false,
      status: "already_claimed",
      errorMessage: "Este código já foi resgatado na sua conta.",
    };
  }

  const list = loadLocalPromoCodes();
  const match = list.find((c) => c.cleanCode === clean);

  if (!match) {
    const penalty = recordFailedPromoAttempt(studentId);
    return {
      valid: false,
      status: penalty.blocked ? "rate_limited" : "invalid",
      cooldownSeconds: penalty.remainingSeconds,
      errorMessage: penalty.blocked
        ? `Tentativas excessivas bloqueadas por segurança. Aguarde ${penalty.remainingSeconds}s.`
        : "Código não encontrado ou inválido. Verifique os caracteres e tente novamente.",
    };
  }

  if (
    Array.isArray(studentProfile?.claimedPromoCodeIds) &&
    studentProfile.claimedPromoCodeIds.includes(match.id)
  ) {
    return {
      valid: false,
      status: "already_claimed",
      errorMessage: "Este código já foi resgatado na sua conta.",
    };
  }

  if (match.status === "claimed") {
    recordFailedPromoAttempt(studentId);
    return {
      valid: false,
      status: "already_claimed",
      errorMessage: "Este código já foi resgatado anteriormente.",
    };
  }

  // Verifica se o lote restringe a 1 resgate por aluno (catálogo + perfil cross-device)
  if (match.allowMultiplePerStudent === false && match.batchId) {
    const cleanStudentId = nickSlug(studentId);
    const claimedInProfileBatch =
      Array.isArray(studentProfile?.claimedPromoBatchIds) &&
      studentProfile.claimedPromoBatchIds.includes(match.batchId);
    const alreadyClaimedFromBatch =
      claimedInProfileBatch ||
      list.some(
        (c) =>
          c.batchId === match.batchId &&
          c.status === "claimed" &&
          (nickSlug(c.claimedByStudentId || "") === cleanStudentId ||
            nickSlug(c.claimedByNick || "") === cleanStudentId),
      );
    if (alreadyClaimedFromBatch) {
      return {
        valid: false,
        status: "already_claimed",
        errorMessage: `Você já resgatou uma recompensa desta mesma leva/lote (${match.batchName}). Limite de 1 resgate por aluno atingido.`,
      };
    }
  }

  return {
    valid: true,
    status: "active",
    code: match.code,
    rewards: match.rewards,
  };
}

/**
 * Etapa 2: Confirmação e Resgate Atômico do Código.
 * Altera status, credita XP/Pontos com registro no livro-razão e impede duplo uso.
 */
export function claimPromoCode(
  rawInput: string,
  student: PlayerProfile,
): PromoCodeClaimResult {
  if (!student || !student.id) {
    return { success: false, code: rawInput, errorMessage: "Sessão de aluno inválida." };
  }

  const rateLimit = checkStudentPromoRateLimit(student.id);
  if (rateLimit.blocked) {
    return {
      success: false,
      code: rawInput,
      errorMessage: `Acesso temporariamente bloqueado. Aguarde ${rateLimit.remainingSeconds}s.`,
    };
  }

  const clean = normalizePromoCodeInput(rawInput);
  const list = loadLocalPromoCodes();
  const target = list.find((c) => c.cleanCode === clean);

  if (!target || target.status !== "active") {
    recordFailedPromoAttempt(student.id);
    return {
      success: false,
      code: rawInput,
      errorMessage: "Código inválido ou já resgatado.",
    };
  }

  // Verifica se o lote restringe a 1 resgate por aluno
  if (target.allowMultiplePerStudent === false && target.batchId) {
    const cleanStudentId = nickSlug(student.id);
    const cleanNick = nickSlug(student.nick);
    const alreadyClaimedFromBatch = list.some(
      (c) =>
        c.batchId === target.batchId &&
        c.status === "claimed" &&
        (nickSlug(c.claimedByStudentId || "") === cleanStudentId ||
          nickSlug(c.claimedByNick || "") === cleanNick),
    );
    if (alreadyClaimedFromBatch) {
      return {
        success: false,
        code: rawInput,
        errorMessage: `Você já resgatou um código desta mesma leva/lote (${target.batchName}). Cada aluno só pode resgatar 1 vez.`,
      };
    }
  }

  // Trava permanente cross-device no próprio perfil do aluno (impede re-resgate limpando localStorage)
  if (
    (Array.isArray(student.claimedPromoCodeIds) &&
      (student.claimedPromoCodeIds.includes(target.cleanCode) ||
        student.claimedPromoCodeIds.includes(target.id))) ||
    (target.allowMultiplePerStudent === false &&
      target.batchId &&
      Array.isArray(student.claimedPromoBatchIds) &&
      student.claimedPromoBatchIds.includes(target.batchId))
  ) {
    return {
      success: false,
      code: rawInput,
      errorMessage:
        target.allowMultiplePerStudent === false
          ? `Você já resgatou um código desta mesma leva/lote (${target.batchName}). Cada aluno só pode resgatar 1 vez.`
          : "Este código já foi resgatado na sua conta.",
    };
  }

  // 1. Marca como resgatado de forma atômica (sem disparar push antecipado antes do savePlayerProfile)
  const nowIso = getAuthoritativeNow().toISOString();
  target.status = "claimed";
  target.claimedByStudentId = student.id;
  target.claimedByNick = student.nick;
  target.claimedByFullName = student.full_name || student.nick;
  target.claimedBySchool = student.school;
  target.claimedAt = nowIso;

  saveLocalPromoCodes(list);

  // Grava trava permanente no PlayerProfile para sincronizar com o PlayFab UserData
  applyPromoRewardsToProfile({
    code: target.code,
    cleanCode: target.cleanCode,
    batchId: target.batchId,
    eventId: target.id,
    rewards: target.rewards,
    student,
  });

  // Limpa as tentativas falhas após o sucesso
  resetStudentPromoFailedAttempts(student.id);

  return {
    success: true,
    code: target.code,
    rewards: target.rewards,
    updatedProfile: student,
  };
}

/**
 * Aplica as recompensas de um código promocional no perfil do aluno e registra no livro-razão.
 */
export function applyPromoRewardsToProfile(args: {
  code: string;
  cleanCode: string;
  batchId?: string;
  eventId?: string;
  rewards: PromoCodeRewardPayload;
  student: PlayerProfile;
}): PlayerProfile {
  const { code, cleanCode, batchId, eventId, rewards, student } = args;

  const prevClaimedCodes = Array.isArray(student.claimedPromoCodeIds) ? student.claimedPromoCodeIds : [];
  if (!prevClaimedCodes.includes(cleanCode)) {
    student.claimedPromoCodeIds = [...prevClaimedCodes, cleanCode];
  }
  if (batchId) {
    const prevBatches = Array.isArray(student.claimedPromoBatchIds) ? student.claimedPromoBatchIds : [];
    if (!prevBatches.includes(batchId)) {
      student.claimedPromoBatchIds = [...prevBatches, batchId];
    }
  }

  // Concede XP se houver
  if (rewards.xp && rewards.xp > 0) {
    const prevLevel = Math.max(1, Math.floor(Number(student.level) || 1));
    student.xp = (student.xp ?? 0) + rewards.xp;
    student.seasonXp = (student.seasonXp ?? 0) + rewards.xp;
    const cfgSlice = readCachedAdminLevelConfig();
    const synced = syncLevelStageProgress({
      xp: student.xp,
      lifetimeMatches: student.matchesPlayed ?? 0,
      lifetimeWins: student.wins ?? 0,
      lifetimeDistinctGames: student.distinctGamesPlayed ?? 0,
      currentLevel: student.level,
      existingStage: student.levelStageProgress ?? null,
      maxAvailableGames: cfgSlice.maxAvailableGames,
    });
    student.level = synced.level || calculatePlayerLevel({
      xp: student.xp,
      matchesPlayed: student.matchesPlayed ?? 0,
      wins: student.wins ?? 0,
      distinctGames: student.distinctGamesPlayed ?? 0,
      currentLevel: student.level,
      stageProgress: student.levelStageProgress,
      maxAvailableGames: cfgSlice.maxAvailableGames,
    });
    student.levelStageProgress = synced.stageProgress;
    if (student.level > prevLevel) {
      if (!Array.isArray(student.achievedLevelsPoints)) {
        const prior: number[] = [];
        for (let lvl = 2; lvl <= prevLevel; lvl++) {
          prior.push(lvl);
        }
        student.achievedLevelsPoints = prior;
      }
      checkLevelPromotionPoints(student.level, student, 1, cfgSlice.levelCoinStep);
      if (student.level >= 5) {
        const l5 = ensureLevel5InitialLetterUnlock(student);
        student.unlockedAvatars = l5.profile.unlockedAvatars;
        student.level5InitialAvatarGrantedId = l5.profile.level5InitialAvatarGrantedId;
      }
    }
    try {
      recordScoreLedgerEntry({
        playerId: student.id,
        playerNick: student.nick,
        type: "xp",
        source: "codigo_promocional",
        amount: rewards.xp,
        balanceAfter: student.xp,
        reason: `Resgate de Código Promocional (${code})`,
        metadata: eventId ? { eventId } : undefined,
      });
    } catch {
      /* ignore */
    }
  }

  // Concede Pontos de Carreira se houver (single ledger write via awardCareerPoints)
  if (rewards.points && rewards.points > 0) {
    awardCareerPoints(student, rewards.points, `Código Promocional: ${code}`, 1, {
      source: "codigo_promocional",
      metadata: eventId ? { eventId } : undefined,
    });
  }

  // Concede Moedas se houver
  if (rewards.coins && rewards.coins > 0) {
    const coinsQty = Math.floor(rewards.coins);
    creditCoinMetrics(student, coinsQty);
    try {
      recordScoreLedgerEntry({
        playerId: student.id,
        playerNick: student.nick,
        type: "coins",
        source: "codigo_promocional",
        amount: coinsQty,
        balanceAfter: student.coins,
        reason: `Resgate de Código: +${coinsQty} Moedas (${code})`,
        metadata: eventId ? { eventId } : undefined,
      });
    } catch {
      /* ignore */
    }
  }

  // Concede Cosmético (Avatar, Peça de Avatar ou Aura) se houver, com compensação por duplicata
  const effectiveCosmeticId = rewards.cosmeticId || rewards.avatarPieceId;
  if (effectiveCosmeticId) {
    const kind: "avatar" | "aura" = rewards.cosmeticKind === "aura" ? "aura" : "avatar";
    const grant = grantCosmeticToProfile(student, kind, effectiveCosmeticId);
    student.unlockedAvatars = grant.profile.unlockedAvatars;
    student.unlockedAuras = grant.profile.unlockedAuras;
    if (grant.alreadyOwned) {
      const defs = kind === "aura" ? mergeWithDefaultAuras() : mergeWithDefaultAvatars();
      const def = defs.find((d) => d.id === effectiveCosmeticId);
      const compCoins = calculateDuplicateCosmeticCompensation(def?.priceCoins);
      if (compCoins > 0) {
        creditCoinMetrics(student, compCoins);
        try {
          recordScoreLedgerEntry({
            playerId: student.id,
            playerNick: student.nick,
            type: "coins",
            source: "codigo_promocional",
            amount: compCoins,
            balanceAfter: student.coins,
            reason: `Compensação cosmético repetido (${def?.name ?? effectiveCosmeticId} · ${code})`,
            metadata: eventId ? { eventId } : undefined,
          });
        } catch {
          /* ignore */
        }
      }
    }
  }

  // Concede Item (Pacote de Cartas OU Baú) se houver
  if (rewards.rewardItem?.category === "card_pack" && rewards.rewardItem.itemId) {
    const qty = Math.max(1, Math.floor(rewards.rewardItem.quantity || 1));
    const normalizedPackId = normalizeCardPackId(rewards.rewardItem.itemId);
    const curPacks = student.unopenedPacks ?? {};
    student.unopenedPacks = {
      ...curPacks,
      [normalizedPackId]: (Number(curPacks[normalizedPackId]) || 0) + qty,
    };
  } else if (rewards.rewardItem?.category === "chest" && rewards.rewardItem.itemId) {
    const qty = Math.max(1, Math.floor(rewards.rewardItem.quantity || 1));
    const curChests = student.unopenedChests ?? {};
    student.unopenedChests = {
      ...curChests,
      [rewards.rewardItem.itemId]: (Number(curChests[rewards.rewardItem.itemId]) || 0) + qty,
    };
  } else if (rewards.chestName && (rewards.chestQuantity ?? 1) > 0) {
    const matchedPreset = PROMO_CHEST_PRESETS.find(
      (p) => p.label.toLowerCase() === rewards.chestName!.toLowerCase() || p.id === rewards.chestName,
    );
    const chestId = matchedPreset?.id ?? "weekly_common";
    const qty = Math.max(1, Math.floor(rewards.chestQuantity || 1));
    const curChests = student.unopenedChests ?? {};
    student.unopenedChests = {
      ...curChests,
      [chestId]: (Number(curChests[chestId]) || 0) + qty,
    };
  }

  return student;
}

/**
 * Captura um snapshot serializado do catálogo atual de códigos promocionais
 * para eventual rollback atômico caso a sincronização com o servidor falhe.
 */
export function getPromoCodesSnapshot(): string | null {
  try {
    if (typeof window !== "undefined") {
      const raw = window.localStorage.getItem(PROMO_CODES_LOCAL_KEY);
      if (raw !== null) return raw;
    }
  } catch {
    /* ignore */
  }
  return memoryLoaded ? JSON.stringify(inMemoryPromoCodes) : null;
}

/**
 * Restaura um snapshot anterior do catálogo local de códigos promocionais em localStorage E memória
 * (usado para rollback atômico caso o savePlayerProfile na nuvem falhe).
 */
export function restorePromoCodesSnapshot(rawSnapshot: string | null): void {
  if (typeof window !== "undefined") {
    try {
      if (rawSnapshot !== null) {
        safeLocalStorageSet(PROMO_CODES_LOCAL_KEY, rawSnapshot);
      } else {
        window.localStorage.removeItem(PROMO_CODES_LOCAL_KEY);
      }
    } catch {
      /* ignore */
    }
  }
  try {
    if (rawSnapshot) {
      const parsed = JSON.parse(rawSnapshot);
      if (Array.isArray(parsed)) {
        inMemoryPromoCodes = parsed as PromoCodeItem[];
        memoryLoaded = true;
        return;
      }
    }
  } catch {
    /* ignore */
  }
  inMemoryPromoCodes = [];
  memoryLoaded = false;
}

/**
 * Garante que o SharedGroup dos Códigos Promocionais exista na PlayFab.
 */
let sharedGroupEnsured = false;
async function ensurePromoCodesSharedGroup(ticket: string): Promise<void> {
  if (sharedGroupEnsured) return;
  try {
    await callPlayFabClient(
      "CreateSharedGroup",
      { SharedGroupId: PROMO_CODES_SHARED_GROUP_ID },
      ticket,
    );
  } catch {
    /* SharedGroup já existe (erro 1085 / SharedGroupAlreadyExists), prossegue normalmente */
  }
  sharedGroupEnsured = true;
}

/**
 * Mescla o catálogo local e da nuvem respeitando tombstones de exclusão e soft-deletes.
 */
export function mergePromoCatalogs(
  cloudList: PromoCodeItem[],
  localList: PromoCodeItem[],
  deletedSet: Set<string>,
  now = Date.now(),
): PromoCodeItem[] {
  const map = new Map<string, PromoCodeItem>();
  for (const item of cloudList) {
    if (!item?.cleanCode || deletedSet.has(item.cleanCode)) continue;
    map.set(item.cleanCode, { ...item });
  }
  for (const item of localList) {
    if (!item?.cleanCode || deletedSet.has(item.cleanCode)) continue;
    const cloudItem = map.get(item.cleanCode);
    if (!cloudItem) {
      // Preserva item local se aguarda upload (pendingCloudSync) ou foi criado nos últimos 15s (fallback legado)
      const ageMs = now - new Date(item.createdAt).getTime();
      if (item.pendingCloudSync === true || (ageMs >= 0 && ageMs < 15_000)) {
        map.set(item.cleanCode, { ...item });
      }
    } else {
      const merged: PromoCodeItem =
        item.status === "claimed" && cloudItem.status !== "claimed"
          ? { ...item }
          : { ...cloudItem };
      delete merged.pendingCloudSync;
      // Preserva soft delete se qualquer um dos lados marcou hiddenForAdmin
      if (item.hiddenForAdmin || cloudItem.hiddenForAdmin) {
        merged.hiddenForAdmin = true;
      }
      map.set(item.cleanCode, merged);
    }
  }
  return Array.from(map.values());
}

/**
 * Remove campos pessoais (nome completo e escola) antes de gravar no fallback SharedGroup público.
 */
function sanitizePromoCatalogForPublicSharedGroup(list: PromoCodeItem[]): PromoCodeItem[] {
  return list.map((item) => {
    if (!item || item.status !== "claimed") return item;
    const { claimedByFullName: _fn, claimedBySchool: _sc, ...rest } = item;
    return rest;
  });
}

/**
 * Sincroniza os códigos com a nuvem PlayFab.
 * Prioriza CloudScript (TitleInternalData privado no servidor) quando disponível para ADM;
 * faz fallback seguro para SharedGroupData (sem PII) se CloudScript não estiver publicado.
 */
export async function syncPromoCodesToPlayFab(): Promise<boolean> {
  if (!isPlayFabConfigured()) return false;
  try {
    const deletedSet = loadDeletedPromoCleanCodes();
    const rawLocalList = loadLocalPromoCodes().filter((item) => !deletedSet.has(item.cleanCode));
    const archived = archiveOldClaimedPromoCodes(rawLocalList);
    const prunedRawList = archived.remaining;
    if (archived.archivedCount > 0) {
      saveLocalPromoCodes(prunedRawList);
    }
    const localList = prunedRawList.map(({ pendingCloudSync: _pending, ...rest }) => rest);

    // 1. Tenta via CloudScript administrativo (TitleInternalData privado no servidor)
    const userTicket = loadStoredSession()?.sessionTicket;
    if (userTicket && !userTicket.startsWith("admin-")) {
      try {
        const csRes = await callPlayFabClient<{
          FunctionResult?: { ok?: boolean; error?: string };
        }>(
          "ExecuteCloudScript",
          {
            FunctionName: "AdminSavePromoCodes",
            FunctionParameter: {
              catalog: localList,
              deletedIds: Array.from(deletedSet),
            },
          },
          userTicket,
        );
        if (!csRes.error && csRes.data?.FunctionResult?.ok === true) {
          if (rawLocalList.some((item) => item.pendingCloudSync)) {
            saveLocalPromoCodes(localList);
          }
          return true;
        }
      } catch {
        /* Fallback para SharedGroup abaixo */
      }
    }

    const ticket = await acquireCanonicalConfigWriteTicket();
    if (!ticket) return false;

    await ensurePromoCodesSharedGroup(ticket);

    // Read-merge antes de gravar: preserva códigos criados em outros aparelhos (e pendentes locais) e impede wipe acidental
    let finalList: PromoCodeItem[] = rawLocalList;
    const remoteRes = await callPlayFabClient<{
      Data?: {
        promo_codes_catalog?: { Value?: string };
        promo_codes_deleted_ids?: { Value?: string };
      };
    }>(
      "GetSharedGroupData",
      {
        SharedGroupId: PROMO_CODES_SHARED_GROUP_ID,
        Keys: ["promo_codes_catalog", "promo_codes_deleted_ids"],
      },
      ticket,
    );
    if (!remoteRes.error && remoteRes.data?.Data) {
      const remDelRaw = remoteRes.data.Data.promo_codes_deleted_ids?.Value;
      if (remDelRaw) {
        try {
          const parsedDel = JSON.parse(remDelRaw);
          if (Array.isArray(parsedDel)) {
            for (const d of parsedDel) {
              if (typeof d === "string" && d.trim()) deletedSet.add(normalizePromoCodeInput(d));
            }
          }
        } catch {
          /* ignore */
        }
      }
      const remCatRaw = remoteRes.data.Data.promo_codes_catalog?.Value;
      if (remCatRaw) {
        try {
          const remCat = JSON.parse(remCatRaw);
          if (Array.isArray(remCat) && remCat.length > 0) {
            finalList = mergePromoCatalogs(remCat as PromoCodeItem[], rawLocalList, deletedSet);
            saveLocalPromoCodes(finalList);
          }
        } catch {
          /* ignore */
        }
      }
    }

    const cleanedFinalList = finalList.map(({ pendingCloudSync: _pending, ...rest }) => rest);
    const sanitizedList = sanitizePromoCatalogForPublicSharedGroup(cleanedFinalList);
    const payload = JSON.stringify(sanitizedList);
    const deletedPayload = JSON.stringify(Array.from(deletedSet));

    const res = await callPlayFabClient(
      "UpdateSharedGroupData",
      {
        SharedGroupId: PROMO_CODES_SHARED_GROUP_ID,
        Data: {
          promo_codes_catalog: payload,
          promo_codes_deleted_ids: deletedPayload,
        },
        Permission: "Public",
      },
      ticket,
    );
    if (res.error) {
      console.warn("[PromoCodes] Erro do PlayFab ao sincronizar códigos:", res.error);
      return false;
    }
    if (finalList.some((item) => item.pendingCloudSync)) {
      saveLocalPromoCodes(cleanedFinalList);
    }
    return true;
  } catch (err) {
    console.warn("[PromoCodes] Falha ao sincronizar códigos com a nuvem:", err);
    return false;
  }
}

/**
 * Baixa os códigos mais recentes da nuvem PlayFab (uso administrativo).
 * Prioriza CloudScript (AdminListPromoCodes -> TitleInternalData); faz fallback para SharedGroupData.
 */
export async function fetchPromoCodesFromPlayFab(): Promise<PromoCodeItem[]> {
  if (!isPlayFabConfigured()) return loadLocalPromoCodes();
  try {
    const userTicket = loadStoredSession()?.sessionTicket;
    if (userTicket && !userTicket.startsWith("admin-")) {
      try {
        const csRes = await callPlayFabClient<{
          FunctionResult?: {
            ok?: boolean;
            catalog?: PromoCodeItem[];
            deletedIds?: string[];
          };
        }>(
          "ExecuteCloudScript",
          { FunctionName: "AdminListPromoCodes", FunctionParameter: {} },
          userTicket,
        );
        if (!csRes.error && csRes.data?.FunctionResult?.ok === true && Array.isArray(csRes.data.FunctionResult.catalog)) {
          const deletedSet = loadDeletedPromoCleanCodes();
          for (const d of csRes.data.FunctionResult.deletedIds ?? []) {
            if (typeof d === "string" && d.trim()) deletedSet.add(normalizePromoCodeInput(d));
          }
          saveDeletedPromoCleanCodes(deletedSet);
          const merged = mergePromoCatalogs(csRes.data.FunctionResult.catalog, loadLocalPromoCodes(), deletedSet);
          saveLocalPromoCodes(merged);
          return merged;
        }
      } catch {
        /* Fallback para SharedGroup abaixo */
      }
    }

    const ticket = (await getAdminPlayFabTicket()) ?? userTicket;
    if (!ticket) return loadLocalPromoCodes();

    const res = await callPlayFabClient<{
      Data?: {
        promo_codes_catalog?: { Value?: string };
        promo_codes_deleted_ids?: { Value?: string };
      };
    }>(
      "GetSharedGroupData",
      {
        SharedGroupId: PROMO_CODES_SHARED_GROUP_ID,
        Keys: ["promo_codes_catalog", "promo_codes_deleted_ids"],
      },
      ticket,
    );

    if (res.error) {
      return loadLocalPromoCodes();
    }

    const deletedSet = loadDeletedPromoCleanCodes();
    const rawDeleted = res?.data?.Data?.promo_codes_deleted_ids?.Value;
    if (rawDeleted) {
      try {
        const parsedDeleted = JSON.parse(rawDeleted);
        if (Array.isArray(parsedDeleted)) {
          for (const d of parsedDeleted) {
            if (typeof d === "string" && d.trim()) {
              deletedSet.add(normalizePromoCodeInput(d));
            }
          }
          saveDeletedPromoCleanCodes(deletedSet);
        }
      } catch {
        /* ignore */
      }
    }

    const raw = res?.data?.Data?.promo_codes_catalog?.Value;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const local = loadLocalPromoCodes();
        const merged = mergePromoCatalogs(parsed, local, deletedSet);
        saveLocalPromoCodes(merged);
        return merged;
      }
    }

    // Somente inicializa o catálogo na nuvem se o servidor respondeu 200 OK com chave realmente inexistente
    const localFallback = loadLocalPromoCodes();
    if (!raw && (localFallback.length > 0 || deletedSet.size > 0)) {
      await syncPromoCodesToPlayFab();
    }
    return localFallback;
  } catch (err) {
    // Nunca faz push cego no catch de leitura (evita sobrescrever a nuvem após erro transitório)
    console.warn("[PromoCodes] Falha ao baixar códigos da nuvem:", err);
    return loadLocalPromoCodes();
  }
}

/**
 * Etapa 1 (Nuvem / Segura): Valida o código via CloudScript no servidor sem baixar o catálogo.
 * Se CloudScript não estiver publicado ainda, faz fallback controlado para o catálogo local/nuvem.
 */
export async function inspectPromoCodeCloud(
  rawInput: string,
  studentId: string,
  studentProfile?: Pick<PlayerProfile, "claimedPromoCodeIds" | "claimedPromoBatchIds"> | null,
): Promise<PromoCodeInspectResult> {
  const clean = normalizePromoCodeInput(rawInput);
  if (!clean || clean.length < 6) {
    return {
      valid: false,
      status: "invalid",
      errorMessage: "Insira um código válido com no mínimo 6 caracteres.",
    };
  }

  if (
    Array.isArray(studentProfile?.claimedPromoCodeIds) &&
    studentProfile.claimedPromoCodeIds.includes(clean)
  ) {
    return {
      valid: false,
      status: "already_claimed",
      errorMessage: "Este código já foi resgatado na sua conta.",
    };
  }

  const sessionTicket = loadStoredSession()?.sessionTicket;
  if (isPlayFabConfigured() && sessionTicket && !sessionTicket.startsWith("admin-")) {
    try {
      const csRes = await callPlayFabClient<{
        FunctionResult?: PromoCodeInspectResult & { ok?: boolean };
      }>(
        "ExecuteCloudScript",
        {
          FunctionName: "InspectPromoCode",
          FunctionParameter: { code: rawInput, studentId },
        },
        sessionTicket,
      );
      const fr = csRes.data?.FunctionResult;
      if (!csRes.error && fr && (fr.ok === true || typeof fr.valid === "boolean")) {
        return {
          valid: Boolean(fr.valid),
          status: fr.status ?? (fr.valid ? "active" : "invalid"),
          code: fr.code,
          rewards: fr.rewards,
          errorMessage: fr.errorMessage,
          cooldownSeconds: fr.cooldownSeconds,
        };
      }
    } catch {
      /* Fallback abaixo se CloudScript não estiver disponível */
    }
  }

  await fetchPromoCodesFromPlayFab();
  return inspectPromoCode(rawInput, studentId, studentProfile);
}

/**
 * Etapa 2 (Nuvem / Atômica): Consome o código via CloudScript no servidor e aplica recompensas no perfil.
 * Retorna `{ usedCloudScript: true }` quando validado autoritativamente no servidor.
 */
export async function claimPromoCodeCloud(
  rawInput: string,
  student: PlayerProfile,
): Promise<PromoCodeClaimResult & { usedCloudScript?: boolean }> {
  if (!student || !student.id) {
    return { success: false, code: rawInput, errorMessage: "Sessão de aluno inválida." };
  }

  const sessionTicket = loadStoredSession()?.sessionTicket;
  if (isPlayFabConfigured() && sessionTicket && !sessionTicket.startsWith("admin-")) {
    try {
      const csRes = await callPlayFabClient<{
        FunctionResult?: {
          ok?: boolean;
          code?: string;
          cleanCode?: string;
          batchId?: string;
          rewards?: PromoCodeRewardPayload;
          errorMessage?: string;
        };
      }>(
        "ExecuteCloudScript",
        {
          FunctionName: "ClaimPromoCode",
          FunctionParameter: {
            code: rawInput,
            studentId: student.id,
            nick: student.nick,
            fullName: student.full_name || student.nick,
            school: student.school || "",
          },
        },
        sessionTicket,
      );
      const fr = csRes.data?.FunctionResult;
      if (!csRes.error && fr && typeof fr.ok === "boolean") {
        if (!fr.ok || !fr.rewards) {
          return {
            success: false,
            code: rawInput,
            errorMessage: fr.errorMessage || "Código inválido ou já resgatado.",
            usedCloudScript: true,
          };
        }
        const resolvedCode = fr.code || rawInput.trim().toUpperCase();
        const resolvedClean = fr.cleanCode || normalizePromoCodeInput(resolvedCode);
        applyPromoRewardsToProfile({
          code: resolvedCode,
          cleanCode: resolvedClean,
          batchId: fr.batchId,
          rewards: fr.rewards,
          student,
        });
        resetStudentPromoFailedAttempts(student.id);
        return {
          success: true,
          code: resolvedCode,
          rewards: fr.rewards,
          updatedProfile: student,
          usedCloudScript: true,
        };
      }
    } catch {
      /* Fallback abaixo se CloudScript não estiver disponível */
    }
  }

  await fetchPromoCodesFromPlayFab();
  const localRes = claimPromoCode(rawInput, student);
  return { ...localRes, usedCloudScript: false };
}
