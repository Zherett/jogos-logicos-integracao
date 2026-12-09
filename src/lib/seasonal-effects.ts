// Regras browser-safe para efeitos sazonais (Neve Curta de Natal)
// e presets determinísticos de flocos com alturas variadas de dissipação.

export type ChristmasSnowMode = "off" | "admin" | "all";

export interface SeasonalSnowConfigSlice {
  rolloutFlags?: {
    christmasSnowMode?: ChristmasSnowMode;
  };
}

export function normalizeChristmasSnowMode(raw: unknown): ChristmasSnowMode {
  if (raw === "admin" || raw === "all") return raw;
  return "off";
}

/**
 * Determina se o efeito de neve curta sazonal deve ser exibido.
 * - Sempre `false` durante partidas (`isInMatch === true`) para zero impacto nos jogos.
 * - `"off"`: desativado para todos.
 * - `"admin"`: prévia exclusiva para o Administrador.
 * - `"all"`: ativo para todos os usuários (alunos + ADM).
 * Independente de o jogador possuir ou equipar a Aura de Natal.
 */
export function shouldShowChristmasSnow(
  config?: SeasonalSnowConfigSlice | null,
  isAdmin = false,
  isInMatch = false,
): boolean {
  if (isInMatch) return false;
  const mode = normalizeChristmasSnowMode(config?.rolloutFlags?.christmasSnowMode);
  if (mode === "all") return true;
  if (mode === "admin") return Boolean(isAdmin);
  return false;
}

export type SnowOverlayVariant = "page" | "card" | "avatar";

export interface SnowFlakeSpec {
  id: string;
  /** Posição horizontal em % (0..100) */
  leftPercent: number;
  /** Diâmetro do floco em px */
  sizePx: number;
  /** Altura onde o floco termina de desaparecer (px ou %) — varia de floco para floco */
  fallDistance: string;
  /** Leve deriva horizontal em px */
  driftPx: number;
  /** Opacidade máxima durante a queda */
  opacity: number;
  /** Duração do ciclo em segundos */
  durationSec: number;
  /** Delay negativo em segundos para início orgânico dessincronizado */
  delaySec: number;
  /** Se true, renderiza um micro-cristal em losango/estrela; caso contrário, floco circular suave */
  crystal?: boolean;
}

/**
 * 18 flocos para o topo da Página Inicial e do Ranking (abaixo do cabeçalho).
 * Cada floco some organicamente em uma altura diferente entre 72px e 184px (nunca desce até o fundo).
 */
export const PAGE_SNOW_FLAKES: readonly SnowFlakeSpec[] = [
  { id: "p1", leftPercent: 4, sizePx: 4, fallDistance: "95px", driftPx: 10, opacity: 0.65, durationSec: 5.4, delaySec: -1.1 },
  { id: "p2", leftPercent: 10, sizePx: 6, fallDistance: "152px", driftPx: -12, opacity: 0.78, durationSec: 7.2, delaySec: -4.2, crystal: true },
  { id: "p3", leftPercent: 16, sizePx: 3.5, fallDistance: "78px", driftPx: 8, opacity: 0.55, durationSec: 4.8, delaySec: -2.6 },
  { id: "p4", leftPercent: 22, sizePx: 5, fallDistance: "130px", driftPx: -9, opacity: 0.72, durationSec: 6.4, delaySec: -0.7 },
  { id: "p5", leftPercent: 28, sizePx: 4.5, fallDistance: "174px", driftPx: 14, opacity: 0.68, durationSec: 7.8, delaySec: -5.1 },
  { id: "p6", leftPercent: 34, sizePx: 6.5, fallDistance: "112px", driftPx: -10, opacity: 0.8, durationSec: 5.9, delaySec: -3.0, crystal: true },
  { id: "p7", leftPercent: 40, sizePx: 3.5, fallDistance: "86px", driftPx: 7, opacity: 0.52, durationSec: 5.1, delaySec: -1.8 },
  { id: "p8", leftPercent: 46, sizePx: 5.5, fallDistance: "162px", driftPx: -13, opacity: 0.75, durationSec: 7.4, delaySec: -6.2 },
  { id: "p9", leftPercent: 52, sizePx: 4, fallDistance: "102px", driftPx: 11, opacity: 0.64, durationSec: 5.6, delaySec: -0.4 },
  { id: "p10", leftPercent: 58, sizePx: 6, fallDistance: "184px", driftPx: -8, opacity: 0.76, durationSec: 8.1, delaySec: -3.7, crystal: true },
  { id: "p11", leftPercent: 64, sizePx: 3.5, fallDistance: "74px", driftPx: 9, opacity: 0.56, durationSec: 4.7, delaySec: -2.1 },
  { id: "p12", leftPercent: 70, sizePx: 5, fallDistance: "138px", driftPx: -11, opacity: 0.7, durationSec: 6.7, delaySec: -5.5 },
  { id: "p13", leftPercent: 76, sizePx: 4.5, fallDistance: "118px", driftPx: 12, opacity: 0.66, durationSec: 6.0, delaySec: -1.3 },
  { id: "p14", leftPercent: 82, sizePx: 6, fallDistance: "166px", driftPx: -14, opacity: 0.78, durationSec: 7.5, delaySec: -4.8, crystal: true },
  { id: "p15", leftPercent: 87, sizePx: 3.5, fallDistance: "84px", driftPx: 6, opacity: 0.54, durationSec: 5.0, delaySec: -2.9 },
  { id: "p16", leftPercent: 92, sizePx: 5, fallDistance: "144px", driftPx: -9, opacity: 0.72, durationSec: 6.9, delaySec: -0.9 },
  { id: "p17", leftPercent: 96, sizePx: 4, fallDistance: "98px", driftPx: -7, opacity: 0.6, durationSec: 5.5, delaySec: -3.4 },
  { id: "p18", leftPercent: 49, sizePx: 4, fallDistance: "126px", driftPx: 9, opacity: 0.62, durationSec: 6.3, delaySec: -4.1 },
] as const;

/**
 * 12 flocos internos para o topo do bloco maior do Perfil (próprio e de usuários inspecionados).
 * Variação orgânica entre 42px e 108px — dissipam-se antes da barra de XP.
 */
export const CARD_SNOW_FLAKES: readonly SnowFlakeSpec[] = [
  { id: "c1", leftPercent: 7, sizePx: 3.5, fallDistance: "56px", driftPx: 7, opacity: 0.62, durationSec: 4.6, delaySec: -0.9 },
  { id: "c2", leftPercent: 16, sizePx: 5, fallDistance: "94px", driftPx: -8, opacity: 0.74, durationSec: 6.1, delaySec: -3.3, crystal: true },
  { id: "c3", leftPercent: 25, sizePx: 3, fallDistance: "46px", driftPx: 6, opacity: 0.52, durationSec: 4.2, delaySec: -2.0 },
  { id: "c4", leftPercent: 34, sizePx: 4.5, fallDistance: "82px", driftPx: -7, opacity: 0.68, durationSec: 5.5, delaySec: -1.4 },
  { id: "c5", leftPercent: 43, sizePx: 4, fallDistance: "106px", driftPx: 9, opacity: 0.66, durationSec: 6.6, delaySec: -4.5 },
  { id: "c6", leftPercent: 52, sizePx: 3.5, fallDistance: "52px", driftPx: -6, opacity: 0.56, durationSec: 4.5, delaySec: -2.7 },
  { id: "c7", leftPercent: 61, sizePx: 5, fallDistance: "88px", driftPx: 8, opacity: 0.72, durationSec: 5.8, delaySec: -0.5, crystal: true },
  { id: "c8", leftPercent: 70, sizePx: 3.5, fallDistance: "64px", driftPx: -7, opacity: 0.6, durationSec: 4.9, delaySec: -3.8 },
  { id: "c9", leftPercent: 79, sizePx: 4.5, fallDistance: "102px", driftPx: 8, opacity: 0.7, durationSec: 6.4, delaySec: -1.7 },
  { id: "c10", leftPercent: 87, sizePx: 3, fallDistance: "44px", driftPx: -5, opacity: 0.52, durationSec: 4.1, delaySec: -2.4 },
  { id: "c11", leftPercent: 93, sizePx: 4, fallDistance: "74px", driftPx: -6, opacity: 0.64, durationSec: 5.3, delaySec: -4.0 },
  { id: "c12", leftPercent: 39, sizePx: 3, fallDistance: "68px", driftPx: 5, opacity: 0.58, durationSec: 5.1, delaySec: -3.1 },
] as const;

/**
 * 6 micro-flocos delicados para o quadrado do Perfil (Avatar).
 * Variação orgânica entre 18px e 44px — desaparecem na metade superior sem cobrir o ícone central.
 */
export const AVATAR_SNOW_FLAKES: readonly SnowFlakeSpec[] = [
  { id: "a1", leftPercent: 16, sizePx: 2.6, fallDistance: "24px", driftPx: 4, opacity: 0.7, durationSec: 3.8, delaySec: -0.8 },
  { id: "a2", leftPercent: 32, sizePx: 3.2, fallDistance: "38px", driftPx: -4, opacity: 0.8, durationSec: 4.9, delaySec: -2.4 },
  { id: "a3", leftPercent: 48, sizePx: 2.4, fallDistance: "20px", driftPx: 3, opacity: 0.62, durationSec: 3.5, delaySec: -1.6 },
  { id: "a4", leftPercent: 64, sizePx: 3, fallDistance: "42px", driftPx: -5, opacity: 0.78, durationSec: 5.1, delaySec: -3.2 },
  { id: "a5", leftPercent: 78, sizePx: 2.5, fallDistance: "28px", driftPx: 4, opacity: 0.68, durationSec: 4.1, delaySec: -0.4 },
  { id: "a6", leftPercent: 86, sizePx: 2.8, fallDistance: "33px", driftPx: -3, opacity: 0.72, durationSec: 4.5, delaySec: -2.1 },
] as const;

export function getSnowFlakesForVariant(variant: SnowOverlayVariant): readonly SnowFlakeSpec[] {
  switch (variant) {
    case "avatar":
      return AVATAR_SNOW_FLAKES;
    case "card":
      return CARD_SNOW_FLAKES;
    case "page":
    default:
      return PAGE_SNOW_FLAKES;
  }
}
