/**
 * Lógica pura e browser-safe do jogo Memória das Cores.
 * Mantida em src/lib/ para que UI e testes automatizados compartilhem o mesmo avaliador.
 */

export const COLOR_MEMORY_DURATION = 120;
export const COLOR_MEMORY_POINTS_CORRECT = 10;
export const COLOR_MEMORY_POINTS_WRONG = 5;

export type ColorMemoryDifficulty = "facil" | "normal" | "dificil";

export const COLOR_MEMORY_COLORS = ["green", "red", "blue", "yellow"] as const;
export type ColorMemoryColor = (typeof COLOR_MEMORY_COLORS)[number];

export const COLOR_MEMORY_DIFFICULTY: Record<
  ColorMemoryDifficulty,
  { startLen: number; flash: number; gap: number; label: string; hint: string }
> = {
  facil: { startLen: 2, flash: 780, gap: 380, label: "Fácil", hint: "começa com 2 cores, bem devagar" },
  normal: { startLen: 3, flash: 620, gap: 300, label: "Normal", hint: "começa com 3 cores" },
  dificil: { startLen: 4, flash: 480, gap: 220, label: "Difícil", hint: "começa com 4 cores, mais rápido" },
};

function pickRandomColor(rng: () => number): ColorMemoryColor {
  const raw = rng();
  const safe = Number.isFinite(raw) ? Math.min(0.9999999999, Math.max(0, raw)) : 0;
  return COLOR_MEMORY_COLORS[Math.floor(safe * COLOR_MEMORY_COLORS.length)];
}

/**
 * Gera uma sequência aleatória de cores de tamanho >= 1, tentando evitar repetição exata de `avoid`.
 */
export function generateColorSequence(
  len: number,
  avoid?: readonly ColorMemoryColor[],
  rng: () => number = Math.random,
): ColorMemoryColor[] {
  const safeLen = Math.max(1, Math.floor(Number.isFinite(len) ? len : 1));
  for (let tries = 0; tries < 10; tries++) {
    const seq: ColorMemoryColor[] = Array.from({ length: safeLen }, () => pickRandomColor(rng));
    if (!avoid || avoid.length !== safeLen || seq.some((c, i) => c !== avoid[i])) {
      return seq;
    }
  }
  const fallback: ColorMemoryColor[] = Array.from({ length: safeLen }, () => pickRandomColor(rng));
  if (avoid && avoid.length === safeLen && fallback.every((c, i) => c === avoid[i])) {
    const first = fallback[0];
    const alt = COLOR_MEMORY_COLORS.find((c) => c !== first) ?? first;
    fallback[0] = alt;
  }
  return fallback;
}

/**
 * Calcula a pontuação do jogo com piso zero.
 */
export function computeColorMemoryScore(correct: number, wrong: number): number {
  const safeCorrect = Math.max(0, Math.floor(Number.isFinite(correct) ? correct : 0));
  const safeWrong = Math.max(0, Math.floor(Number.isFinite(wrong) ? wrong : 0));
  return Math.max(0, safeCorrect * COLOR_MEMORY_POINTS_CORRECT - safeWrong * COLOR_MEMORY_POINTS_WRONG);
}

/**
 * Calcula a duração de destaque (`flashMs`) e intervalo (`gapMs`) escalando com o nível.
 */
export function computeColorMemoryTiming(
  difficulty: ColorMemoryDifficulty,
  level: number,
): { flashMs: number; gapMs: number } {
  const d = COLOR_MEMORY_DIFFICULTY[difficulty] ?? COLOR_MEMORY_DIFFICULTY.facil;
  const safeLevel = Math.max(1, Math.floor(Number.isFinite(level) ? level : 1));
  return {
    flashMs: Math.max(300, d.flash - (safeLevel - 1) * 25),
    gapMs: Math.max(140, d.gap - (safeLevel - 1) * 12),
  };
}

/**
 * Avança a contagem de rodadas no tamanho atual e aumenta +1 cor a cada 2 acertos.
 */
export function advanceColorMemoryRound(
  currentLen: number,
  roundAtLen: number,
): { nextLen: number; nextRoundAtLen: number } {
  const safeLen = Math.max(1, Math.floor(Number.isFinite(currentLen) ? currentLen : 1));
  const safeRound = Math.max(0, Math.floor(Number.isFinite(roundAtLen) ? roundAtLen : 0));
  const grow = safeRound >= 1;
  return {
    nextLen: grow ? safeLen + 1 : safeLen,
    nextRoundAtLen: grow ? 0 : safeRound + 1,
  };
}
