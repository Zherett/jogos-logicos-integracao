import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import type { CardDefinition, CardRarity } from "./cards-catalog.ts";
import {
  aggregateDungeonLoadout,
  applyEncounterDamage,
  createDefaultDungeonState,
  generateDungeonInteraction,
  resolveDungeonDefeat,
  startDungeonRun,
} from "./dungeon-engine.ts";
import { makeFractionQuestion } from "./fraction-content.ts";
import { MAX_ALLOWED_RECORD_SCORE_BY_GAME } from "./game-records.ts";
import { ALL_GAME_IDS } from "./game-storage.ts";
import { generateDeterministicQuestionList } from "./x1-challenge.ts";

function makeCard(
  id: string,
  name: string,
  rarity: CardRarity,
  dungeonSkillId: CardDefinition["dungeonSkillId"],
): CardDefinition {
  return {
    id,
    name,
    description: `Carta ${name}`,
    rarity,
    imageUrl: "",
    dungeonSkillId,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function makeDeterministicRng(seed = 1): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe("Bloco 5 — Masmorra, Jogos, Modo Equipes e Geradores", () => {
  it("C-06: resolveDungeonDefeat preserva 30% + Bolso Dimensional mesmo quando hp === 0", () => {
    const equippedCards: CardDefinition[] = [
      makeCard("c_pocket", "Bolso", "rara", "pocket"),
      makeCard("c_shield", "Escudo", "comum", "aegis"),
      makeCard("c_chrono", "Crono", "incomum", "chronomancer"),
    ];
    let st = createDefaultDungeonState("2026-12-01");
    const start = startDungeonRun({
      state: st,
      startFloor: 1,
      level: 8,
      equippedCards,
      rng: makeDeterministicRng(42),
    });
    assert.equal(start.ok, true);
    st = start.state;
    st.currentRun!.tempBackpack = { paper_fragment: 10, arcane_dust: 10 };
    st.currentRun!.tempCoins = 20;

    const bonuses = aggregateDungeonLoadout(equippedCards);
    const shieldHit = applyEncounterDamage(st.currentRun!, 25, bonuses);
    st.currentRun = shieldHit.run;
    const dmg = applyEncounterDamage(st.currentRun, 999, bonuses);
    assert.equal(dmg.run.hp, 0);
    st.currentRun = dmg.run;

    const defeatRes = resolveDungeonDefeat(st, equippedCards);
    assert.ok(defeatRes.retentionRate > 0.3);
    assert.equal(defeatRes.state.currentRun, null);
    assert.ok((defeatRes.keptResources.paper_fragment ?? 0) >= 5);
    assert.ok((defeatRes.keptResources.arcane_dust ?? 0) >= 5);
    assert.ok(defeatRes.keptCoins >= 10);
    assert.ok((defeatRes.state.permanentResources.paper_fragment ?? 0) >= 5);
  });

  it("M-07: generateDungeonInteraction('gear_calibration') sempre gera 4 opções com exatamente 1 múltiplo válido", () => {
    const rng = makeDeterministicRng(777);
    for (let i = 0; i < 60; i++) {
      const inter = generateDungeonInteraction((i % 15) + 1, "gear_calibration", rng);
      assert.equal(inter.kind, "gear_calibration");
      assert.equal(inter.gearOptions.length, 4);
      assert.equal(new Set(inter.gearOptions).size, 4);

      const divisorMatch = /múltiplo exato de (\d+)/i.exec(inter.ruleLabel);
      assert.ok(divisorMatch);
      const divisor = Number(divisorMatch[1]);
      const validIndices = inter.gearOptions
        .map((val, idx) => (val % divisor === 0 ? idx : -1))
        .filter((idx) => idx >= 0);

      assert.deepEqual(validIndices, [inter.correctIndex]);
    }
  });

  it("M-13: makeFractionQuestion('frac-id') inclui 4 opções distintas mesmo para terços (parts === 3)", () => {
    const idQuestions = [];
    for (let i = 0; i < 120; i++) {
      const q = makeFractionQuestion(2);
      if (q.kind === "frac-id" && q.parts === 3) {
        idQuestions.push(q);
        assert.equal(q.options.length, 4);
        assert.equal(new Set(q.options).size, 4);
        assert.ok(q.options.includes(q.answer));

        const targetRatio = q.filled / q.parts;
        const equivalentCount = q.options.filter((opt) => {
          const [n, d] = opt.split("/").map(Number);
          return Math.abs(n / d - targetRatio) < 1e-9;
        }).length;
        assert.equal(equivalentCount, 1);
      }
    }
    assert.ok(idQuestions.length > 0, "Deve gerar ao menos uma questão frac-id de terços no nível 2");
  });

  it("M-13: generateDeterministicQuestionList('formas') descreve Losango sem ambiguidade com Quadrado", () => {
    const questions = generateDeterministicQuestionList(98765, "formas");
    const losangoQs = questions.filter((q) => q.answer === "Losango");
    for (const q of losangoQs) {
      assert.doesNotMatch(q.question ?? "", /^Quadrilátero com lados opostos paralelos e 4 lados iguais$/i);
      assert.match(q.question ?? "", /agudos e obtusos|diamante/i);
    }
  });

  it("A-10: tetos de MAX_ALLOWED_RECORD_SCORE_BY_GAME espelham exatamente MAX_SCORE_BY_GAME do CloudScript", () => {
    const source = readFileSync(resolve(process.cwd(), "playfab/cloudscript.js"), "utf8");
    const sandbox: { handlers: Record<string, unknown>; MAX_SCORE_BY_GAME?: Record<string, number> } = {
      handlers: {},
    };
    vm.createContext(sandbox);
    vm.runInContext(`${source}\nthis.MAX_SCORE_BY_GAME = MAX_SCORE_BY_GAME;`, sandbox);
    assert.ok(sandbox.MAX_SCORE_BY_GAME);

    for (const gameId of ALL_GAME_IDS) {
      assert.equal(
        MAX_ALLOWED_RECORD_SCORE_BY_GAME[gameId],
        sandbox.MAX_SCORE_BY_GAME[gameId],
        `Teto de ${gameId} deve coincidir entre cliente e CloudScript`,
      );
    }
  });
});
