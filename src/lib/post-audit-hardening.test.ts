import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeRankedMatchBasePoints,
  getMilestoneRequiredPoints,
  TOURNAMENT_RANKS,
} from "./weekly-tournament.ts";
import { computeElapsedWithSuspendProtection } from "./use-countdown.ts";
import { checkAnswer, generateQuestion, type CQuestion } from "./complete-logic.ts";
import { evaluateClashAnswer, ROBOT_BOSSES } from "./rpg-content.ts";
import { generateSpaceQuestQuestion } from "./space-quest-content.ts";
import {
  advanceToNextDungeonFloor,
  createDefaultDungeonState,
  extractDungeonRun,
  normalizeDungeonState,
  startDungeonRun,
} from "./dungeon-engine.ts";
import { DUNGEON_FALLBACK_TEST_CARDS } from "./dungeon-config.ts";
import { makeRobotQ } from "./robogrid.ts";
import { generateCartQuestion } from "./cart-questions.ts";
import { loadStats, updateBest } from "./game-storage.ts";

describe("Hardening Pós-Auditoria (Ondas A, B e C)", () => {
  it("Ranqueada: 1 acerto + AFK não concede 10/10 e exige >= 5 acertos para pontuação cheia", () => {
    assert.equal(computeRankedMatchBasePoints(0, 0, 0), 0);
    assert.equal(computeRankedMatchBasePoints(0, 12, 0), 1);
    assert.equal(computeRankedMatchBasePoints(1, 0, 10), 2);
    assert.equal(computeRankedMatchBasePoints(2, 0, 20), 4);
    assert.equal(computeRankedMatchBasePoints(4, 0, 40), 8);
    assert.equal(computeRankedMatchBasePoints(5, 0, 50), 10);
    assert.equal(computeRankedMatchBasePoints(10, 2, 100), 8);

    const bronze1 = TOURNAMENT_RANKS.find((r) => r.id === "bronze_1")!;
    assert.equal(getMilestoneRequiredPoints(bronze1), 1);
  });

  it("use-countdown: relógio não congela quando performance.now() pausa durante tela bloqueada no mobile", () => {
    // performance.now() ficou parado em 1000ms, mas Date.now() avançou 45 segundos
    const elapsed = computeElapsedWithSuspendProtection(1000, 1_700_000_000_000, 1000, 1_700_000_045_000);
    assert.equal(elapsed, 45);
  });

  it("CompleteLogic: checkAnswer bloqueia operador fora de q.options", () => {
    const q: CQuestion = {
      key: "12 ? _ = 24",
      kind: 3,
      tokens: [{ t: "num", v: 12 }, { t: "slotOp" }, { t: "slotNum" }],
      result: 24,
      options: ["×", "<", ">", "e"],
      hasNum: true,
      hasOp: true,
    };
    assert.equal(checkAnswer(q, 12, "+"), false, "Não deve aceitar '+' fora de q.options");
    assert.equal(checkAnswer(q, 2, "×"), true, "Deve aceitar '×' listado em q.options");

    // Nível 3 lógica: não deve gerar curto-circuito que aceita qualquer número
    const used = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const gen = generateQuestion(3, used);
      if (gen.options.includes("e") && gen.options.includes("ou") && gen.hasNum) {
        const anyOpAcceptsBothExtremes = gen.options.some(
          (op) => checkAnswer(gen, -999, op) && checkAnswer(gen, 999, op),
        );
        assert.equal(anyOpAcceptsBothExtremes, false, `Curto-circuito trivial detectado em ${gen.key}`);
      }
    }
  });

  it("RPG: Super Golpe (3 de dano) concede 3x pontuação evitando exploit de stalling", () => {
    const boss = ROBOT_BOSSES[0];
    const normal = evaluateClashAnswer({
      question: { text: "2 + 2 = 4", answer: true, category: "matematica", categoryLabel: "Cálculo" },
      chosenAnswer: true,
      currentBlueShare: 50,
      currentEnemyHp: 10,
      boss,
    });
    const superHit = evaluateClashAnswer({
      question: { text: "2 + 2 = 4", answer: true, category: "matematica", categoryLabel: "Cálculo" },
      chosenAnswer: true,
      currentBlueShare: 95,
      currentEnemyHp: 10,
      boss,
    });
    assert.equal(normal.isSuperHit, false);
    assert.equal(superHit.isSuperHit, true);
    assert.equal(superHit.scoreDelta, normal.scoreDelta * 3);
  });

  it("Space Quest: comparações aritméticas não geram números negativos (-1)", () => {
    for (let i = 0; i < 150; i++) {
      const q = generateSpaceQuestQuestion(3, { allowSpecial: false });
      assert.equal(/[<>=]\s*-\d+/.test(q.prompt), false, `Número negativo encontrado: ${q.prompt}`);
    }
  });

  it("Masmorra: normalizeDungeonState aplica tetos de sanidade e bloqueia extração/avanço durante encontro ativo", () => {
    const tampered = normalizeDungeonState({
      permanentResources: { guardian_sigil: 999999 },
      progression: {
        highestFloorReached: 999,
        unlockedCheckpoints: [1],
        totalFloorsCleared: 50000,
        flawlessFloorsCleared: 99999,
        bossesDefeated: [],
      },
      currentRun: {
        active: true,
        currentFloor: 2,
        hp: 100,
        maxHp: 100,
        shieldsRemaining: 999,
        floorProgressIndex: 0,
        encounters: [],
        narrativeLog: [],
        tempBackpack: { logic_ore: 88888 },
        tempCoins: 999999,
        tempXp: 999999,
        equippedCardIds: [],
        activeEncounterId: "enc_boss_1",
      },
    });
    assert.equal(tampered.permanentResources.guardian_sigil, 999);
    assert.equal(tampered.currentRun?.shieldsRemaining, 10);
    assert.equal(tampered.currentRun?.tempCoins, 5000);
    assert.equal(tampered.currentRun?.tempXp, 5000);
    assert.equal(tampered.currentRun?.tempBackpack.logic_ore, 999);
    assert.ok(tampered.progression.flawlessFloorsCleared <= tampered.progression.totalFloorsCleared);

    // Extração e avanço bloqueados enquanto activeEncounterId estiver travado
    const extBlocked = extractDungeonRun(tampered);
    assert.equal(extBlocked.coinsEarned, 0);
    assert.notEqual(extBlocked.state.currentRun, null);

    const cards = DUNGEON_FALLBACK_TEST_CARDS.slice(0, 3);
    const started = startDungeonRun({
      state: createDefaultDungeonState("2026-12-24"),
      startFloor: 1,
      level: 8,
      equippedCards: cards,
    });
    started.state.currentRun!.activeEncounterId = "enc_1";
    const advBlocked = advanceToNextDungeonFloor({
      state: started.state,
      level: 8,
      equippedCards: cards,
    });
    assert.equal(advBlocked.ok, false);
  });

  it("RoboGrid e Plano Cartesiano: opções únicas e pontos espaçados sem sobreposição", () => {
    for (let i = 0; i < 40; i++) {
      const rq = makeRobotQ();
      const labels = new Set(rq.options.map((o) => `${o.col},${o.row}`));
      assert.equal(labels.size, 4);
      assert.ok(rq.correctIndex >= 0 && rq.correctIndex < 4);
    }

    const cq = generateCartQuestion(3, 15);
    for (let i = 0; i < cq.points.length; i++) {
      for (let j = i + 1; j < cq.points.length; j++) {
        const dist = Math.hypot(cq.points[i].x - cq.points[j].x, cq.points[i].y - cq.points[j].y);
        assert.ok(dist >= 3, `Pontos muito próximos no Nível 3: dist=${dist}`);
      }
    }
  });

  it("game-storage: sanitiza NaN e Infinity em updateBest e loadStats", () => {
    const prevWindow = (globalThis as any).window;
    const store = new Map<string, string>();
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
    };
    try {
      const st = updateBest("logica", Number.NaN, Number.POSITIVE_INFINITY);
      assert.equal(st.logica.bestScore, 0);
      assert.equal(st.logica.bestLevel, 1);

      store.set("desafios-logica-stats-v1", JSON.stringify({ logica: { bestScore: "abc", bestLevel: null } }));
      const loaded = loadStats();
      assert.equal(loaded.logica.bestScore, 0);
      assert.equal(loaded.logica.bestLevel, 1);
    } finally {
      (globalThis as any).window = prevWindow;
    }
  });
});
