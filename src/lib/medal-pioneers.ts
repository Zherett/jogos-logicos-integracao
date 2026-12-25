// Modulo de Deteccao de Pioneiros das Medalhas (Primeiro Aluno a Conquistar)
// Realiza retroverificacao deterministica em toda a base de alunos.
// Regra mandataria: Ignora perfis de teste da administracao (ZHERET e LORD) e contas de administradores.

import { isPioneerExcludedAccount } from "./player-profile.ts";
import type { PlayerProfile } from "./playfab.ts";

export interface MedalPioneer {
  medalId: string;
  studentId: string;
  studentNick: string;
  studentFullName: string;
  studentSchool: string;
  studentGrade?: string | null;
  studentTurma?: string | null;
  unlockedAt: string;
  timestampMs: number;
}

let cachedPioneersMap: Record<string, MedalPioneer> | null = null;
let lastPioneersComputeAt = 0;
let lastPioneersPlayersCount = -1;
let lastPioneersMedalsSignature = -1;
let lastPersistedPioneersCount = -1;

function computePlayersMedalsSignature(players: PlayerProfile[]): number {
  let sig = 0;
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    if (!p || p.deletedAt) continue;
    sig += p.unlockedMedals?.length ?? 0;
  }
  return sig;
}

/**
 * Mescla um mapa de pioneiros persistidos com pioneiros recem-computados.
 * Regra permanente: para cada medalId, o menor timestampMs (quem conquistou primeiro historicamente)
 * SEMPRE prevalece, garantindo que pioneiros nunca sejam perdidos nem sobrescritos apos o reset anual.
 */
export function mergePersistedMedalPioneers(
  existing?: Record<string, MedalPioneer> | null,
  incoming?: Record<string, MedalPioneer> | null,
): Record<string, MedalPioneer> {
  const merged: Record<string, MedalPioneer> = {};
  const sources = [existing, incoming];

  for (const src of sources) {
    if (!src || typeof src !== "object") continue;
    for (const [medalId, candidate] of Object.entries(src)) {
      if (!medalId || !candidate || !candidate.studentId) continue;
      const candidateTs =
        typeof candidate.timestampMs === "number" && Number.isFinite(candidate.timestampMs) && candidate.timestampMs > 0
          ? candidate.timestampMs
          : Date.parse(candidate.unlockedAt);
      if (Number.isNaN(candidateTs) || candidateTs <= 0) continue;

      const current = merged[medalId];
      if (!current || candidateTs < current.timestampMs) {
        merged[medalId] = {
          ...candidate,
          medalId,
          timestampMs: candidateTs,
        };
      }
    }
  }

  return merged;
}

/**
 * Computa de forma pura e deterministica os primeiros alunos a conquistarem cada medalha.
 * Ignora estritamente contas de teste ZHERET e LORD (usadas pelo ADM para testes com jogadores comuns) e ADMs.
 * Quando `persistedPioneers` e informado, preserva os pioneiros historicos mesmo apos medalhas comuns serem revogadas.
 */
export function computeMedalPioneers(
  players: PlayerProfile[],
  persistedPioneers?: Record<string, MedalPioneer> | null,
): Record<string, MedalPioneer> {
  const pioneers: Record<string, MedalPioneer> = mergePersistedMedalPioneers(persistedPioneers, null);

  if (!Array.isArray(players) || players.length === 0) {
    return pioneers;
  }

  for (const player of players) {
    // 1. Ignora contas de teste ZHERET e LORD, alem de administradores
    if (isPioneerExcludedAccount(player)) {
      continue;
    }
    // 2. Ignora contas na lixeira ou suspensas
    if (player.deletedAt) {
      continue;
    }

    const unlocked = player.unlockedMedals;
    if (!Array.isArray(unlocked) || unlocked.length === 0) {
      continue;
    }

    for (const um of unlocked) {
      if (!um.medalId || !um.unlockedAt) continue;

      const timeMs = Date.parse(um.unlockedAt);
      if (Number.isNaN(timeMs) || timeMs <= 0) continue;

      const current = pioneers[um.medalId];
      if (!current || timeMs < current.timestampMs) {
        pioneers[um.medalId] = {
          medalId: um.medalId,
          studentId: player.id,
          studentNick: player.nick,
          studentFullName: player.full_name,
          studentSchool: player.school,
          studentGrade: player.grade,
          studentTurma: player.turma,
          unlockedAt: um.unlockedAt,
          timestampMs: timeMs,
        };
      }
    }
  }

  return pioneers;
}

/**
 * Retorna os pioneiros cacheados ou recalcula se necessario.
 * Aceita opcionalmente `persistedPioneers` (de PlatformAdminConfig) para manter o historico permanente.
 */
export function getCachedMedalPioneers(
  players?: PlayerProfile[],
  persistedPioneers?: Record<string, MedalPioneer> | null,
): Record<string, MedalPioneer> {
  const now = Date.now();
  const persistedCount = persistedPioneers ? Object.keys(persistedPioneers).length : 0;

  if (players && players.length > 0) {
    const sig = computePlayersMedalsSignature(players);
    if (
      cachedPioneersMap &&
      now - lastPioneersComputeAt < 60000 &&
      players.length === lastPioneersPlayersCount &&
      sig === lastPioneersMedalsSignature &&
      persistedCount === lastPersistedPioneersCount
    ) {
      return cachedPioneersMap;
    }
    cachedPioneersMap = computeMedalPioneers(players, persistedPioneers);
    lastPioneersComputeAt = now;
    lastPioneersPlayersCount = players.length;
    lastPioneersMedalsSignature = sig;
    lastPersistedPioneersCount = persistedCount;
    return cachedPioneersMap;
  }

  if (persistedCount > 0) {
    return mergePersistedMedalPioneers(persistedPioneers, cachedPioneersMap);
  }
  return cachedPioneersMap ?? {};
}

/**
 * Invalida cache de pioneiros para forcar novo calculo quando novas medalhas sao salvas
 */
export function invalidatePioneersCache(): void {
  cachedPioneersMap = null;
  lastPioneersComputeAt = 0;
  lastPioneersPlayersCount = -1;
  lastPioneersMedalsSignature = -1;
  lastPersistedPioneersCount = -1;
}

/**
 * Formata texto amigavel para exibicao no tooltip ou modal da medalha
 */
export function formatPioneerLabel(pioneer?: MedalPioneer | null): {
  hasPioneer: boolean;
  title: string;
  description: string;
  dateFormatted?: string;
} {
  if (!pioneer) {
    return {
      hasPioneer: false,
      title: "Medalha Inédita",
      description: "Nenhum aluno da rede conquistou esta medalha ainda. Seja o primeiro!",
    };
  }

  let dateFormatted = pioneer.unlockedAt;
  try {
    const d = new Date(pioneer.timestampMs);
    dateFormatted = d.toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    // fallback
  }

  return {
    hasPioneer: true,
    title: `Pioneiro: ${pioneer.studentNick}`,
    description: `Primeiro a conquistar: ${pioneer.studentFullName} (${pioneer.studentSchool}) em ${dateFormatted}.`,
    dateFormatted,
  };
}
