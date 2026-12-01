import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  COLOR_MEMORY_COLORS,
  COLOR_MEMORY_DIFFICULTY,
  advanceColorMemoryRound,
  computeColorMemoryScore,
  computeColorMemoryTiming,
  generateColorSequence,
  type ColorMemoryColor,
} from "./color-memory-logic.ts";

describe("Memória das Cores — Lógica de Jogo (color-memory-logic)", () => {
  it("generateColorSequence respeita comprimento mínimo e contém apenas cores válidas", () => {
    const seq = generateColorSequence(5);
    assert.equal(seq.length, 5);
    for (const color of seq) {
      assert.ok(COLOR_MEMORY_COLORS.includes(color));
    }
    const minSeq = generateColorSequence(0);
    assert.equal(minSeq.length, 1);
  });

  it("generateColorSequence evita repetir exatamente a sequência anterior mesmo com RNG constante", () => {
    const avoid: ColorMemoryColor[] = ["green", "green", "green"];
    const seq = generateColorSequence(3, avoid, () => 0);
    assert.equal(seq.length, 3);
    assert.ok(seq.some((c, i) => c !== avoid[i]));
  });

  it("computeColorMemoryScore aplica +10/-5 com piso em 0", () => {
    assert.equal(computeColorMemoryScore(4, 1), 35);
    assert.equal(computeColorMemoryScore(1, 5), 0);
    assert.equal(computeColorMemoryScore(-2, -1), 0);
  });

  it("computeColorMemoryTiming reduz gradualmente respeitando os pisos de 300ms e 140ms", () => {
    const lvl1 = computeColorMemoryTiming("facil", 1);
    assert.equal(lvl1.flashMs, COLOR_MEMORY_DIFFICULTY.facil.flash);
    assert.equal(lvl1.gapMs, COLOR_MEMORY_DIFFICULTY.facil.gap);

    const lvl4 = computeColorMemoryTiming("normal", 4);
    assert.equal(lvl4.flashMs, COLOR_MEMORY_DIFFICULTY.normal.flash - 75);
    assert.equal(lvl4.gapMs, COLOR_MEMORY_DIFFICULTY.normal.gap - 36);

    const lvl99 = computeColorMemoryTiming("dificil", 99);
    assert.equal(lvl99.flashMs, 300);
    assert.equal(lvl99.gapMs, 140);
  });

  it("advanceColorMemoryRound aumenta o tamanho em +1 após 2 acertos no mesmo comprimento", () => {
    const r1 = advanceColorMemoryRound(3, 0);
    assert.deepEqual(r1, { nextLen: 3, nextRoundAtLen: 1 });

    const r2 = advanceColorMemoryRound(3, r1.nextRoundAtLen);
    assert.deepEqual(r2, { nextLen: 4, nextRoundAtLen: 0 });
  });
});
