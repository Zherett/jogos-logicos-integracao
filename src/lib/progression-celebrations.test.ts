import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  detectLevelUpTransition,
  detectRankUpTransition,
  resolveEffectivePersonalGameStats,
  sortCelebrationsByPriority,
  type ProgressionCelebrationPayload,
} from "./progression-celebrations.ts";
import { evaluateStageGameRecordUpdate } from "./game-records.ts";

describe("Celebrações de Progressão e Estatísticas Consolidadas", () => {
  it("detectLevelUpTransition dispara apenas para o mesmo jogador quando o nível aumenta", () => {
    // Troca de conta (login) não deve disparar
    assert.equal(
      detectLevelUpTransition({
        previousPlayerId: "p1",
        nextPlayerId: "p2",
        previousLevel: 1,
        nextLevel: 5,
        previousXp: 0,
        nextXp: 800,
        newLevelPercent: 40,
      }),
      null,
    );

    // Mesmo nível não dispara
    assert.equal(
      detectLevelUpTransition({
        previousPlayerId: "p1",
        nextPlayerId: "p1",
        previousLevel: 3,
        nextLevel: 3,
        previousXp: 200,
        nextXp: 240,
        newLevelPercent: 55,
      }),
      null,
    );

    // Subida real de nível dispara com XP ganho e porcentagem limitada entre 0..100
    const res = detectLevelUpTransition({
      previousPlayerId: "p1",
      nextPlayerId: "p1",
      previousLevel: 3,
      nextLevel: 4,
      previousXp: 390,
      nextXp: 440,
      newLevelPercent: 18,
    });
    assert.deepEqual(res, {
      kind: "level_up",
      fromLevel: 3,
      toLevel: 4,
      previousXp: 390,
      newXp: 440,
      earnedXp: 50,
      newLevelPercent: 18,
    });
  });

  it("detectRankUpTransition dispara apenas quando o novo rank é superior ao anterior", () => {
    assert.equal(
      detectRankUpTransition({
        previousRankId: "bronze_1",
        nextRankId: "bronze_1",
        previousPoints: 10,
        newPoints: 18,
        earnedRankedPoints: 8,
        earnedXp: 35,
      }),
      null,
    );

    const up = detectRankUpTransition({
      previousRankId: "bronze_1",
      nextRankId: "bronze_2",
      previousPoints: 25,
      newPoints: 35,
      earnedRankedPoints: 10,
      earnedXp: 45,
    });
    assert.deepEqual(up, {
      kind: "rank_up",
      fromRankId: "bronze_1",
      toRankId: "bronze_2",
      previousPoints: 25,
      newPoints: 35,
      earnedRankedPoints: 10,
      earnedXp: 45,
    });
  });

  it("sortCelebrationsByPriority ordena Novo Recorde -> Rank-Up -> Level-Up", () => {
    const items: ProgressionCelebrationPayload[] = [
      {
        kind: "level_up",
        fromLevel: 2,
        toLevel: 3,
        previousXp: 150,
        newXp: 210,
        earnedXp: 60,
        newLevelPercent: 12,
      },
      {
        kind: "rank_up",
        fromRankId: "prata_1",
        toRankId: "prata_2",
        previousPoints: 110,
        newPoints: 120,
        earnedRankedPoints: 10,
        earnedXp: 40,
      },
      {
        kind: "new_record",
        gameId: "logica",
        gameName: "Lógica Matemática",
        previousScore: 120,
        newScore: 180,
        previousHolderNicks: ["rival"],
        playerNick: "heroi",
      },
    ];
    const sorted = sortCelebrationsByPriority(items);
    assert.deepEqual(
      sorted.map((x) => x.kind),
      ["new_record", "rank_up", "level_up"],
    );
  });

  it("resolveEffectivePersonalGameStats soma todas as partidas da nuvem do jogo para bater com o perfil", () => {
    // Cache local zerado (ex.: outro celular), mas PlayFab tem 4 partidas normais + 2 ranqueadas no mesmo jogo
    const merged = resolveEffectivePersonalGameStats(
      "logica",
      { bestScore: 0, bestLevel: 1, plays: 0 },
      [
        { game_id: "logica", plays: 4, best_score: 140, best_level: 5 },
        { game_id: "logica", plays: 2, best_score: 190, best_level: 6 },
        { game_id: "cartesiano", plays: 9, best_score: 500, best_level: 10 },
      ],
    );
    assert.deepEqual(merged, {
      bestScore: 190,
      bestLevel: 6,
      plays: 6,
    });
  });

  it("evaluateStageGameRecordUpdate devolve previousScore e previousHolders ao bater o recorde", () => {
    const current = {
      gameId: "spacequest" as const,
      stage: "etapa_2" as const,
      score: 250,
      holders: [{ playerId: "p1", nick: "ana", achievedAt: 1000 }],
      updatedAt: 1000,
    };
    const res = evaluateStageGameRecordUpdate(current, {
      gameId: "spacequest",
      stage: "etapa_2",
      playerId: "p2",
      nick: "bruno",
      score: 320,
      achievedAt: 2000,
    });
    assert.equal(res.isNewRecord, true);
    assert.equal(res.previousScore, 250);
    assert.deepEqual(
      res.previousHolders.map((h) => h.nick),
      ["ana"],
    );
    assert.equal(res.updatedRecord.score, 320);
    assert.equal(res.updatedRecord.holders[0].nick, "bruno");
  });
});
