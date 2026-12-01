import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calculateMedalProgress,
  getMedalRarityInfo,
  RARITY_INFO,
  type MedalDefinition,
} from "./medals-catalog.ts";
import {
  claimInboxReward,
  clearMemoryInboxMessages,
  clearMemoryStudentClaims,
  createInboxMessage,
} from "./inbox-messages.ts";
import { DEFAULT_ADMIN_CONFIG, saveAdminConfig } from "./game-codes.ts";
import { purchaseStoreCardPack } from "./cosmetics-catalog.ts";
import { calculateDuplicateCosmeticCompensation } from "./chests-catalog.ts";
import { DEFAULT_CARD_PACKS, type CardPackDefinition } from "./cards-catalog.ts";
import type { PlayerProfile } from "./playfab.ts";

class MemoryStorage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  key(index: number) {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value));
  }
}

function makeStudent(overrides: Partial<PlayerProfile> = {}): PlayerProfile {
  return {
    id: "aluno_b7",
    nick: "TesteB7",
    nickNormalized: "testeb7",
    full_name: "ALUNO BLOCO SETE",
    school: "Raimundo Bezerra",
    grade: "5º ano",
    birthdate: "2014-05-15",
    xp: 400,
    seasonXp: 400,
    level: 3,
    wins: 6,
    matchesPlayed: 10,
    pointsBalance: 100,
    careerPoints: 200,
    coins: 300,
    lifetimeCoins: 300,
    badges: [],
    unlockedMedals: [],
    unlockedAvatars: [],
    unlockedAuras: [],
    seasonId: 1,
    createdAt: "2026-10-01T12:00:00.000Z",
    stats: [
      { game_id: "logica", plays: 3, wins: 2, best_score: 50, best_level: 2, flawless_wins: 0 },
    ],
    ...overrides,
  };
}

describe("Bloco 7 — Painel ADM, Inbox, Medalhas e Loja", () => {
  const originalWindow = (globalThis as { window?: unknown }).window;
  const originalLocalStorage = (globalThis as { localStorage?: unknown }).localStorage;

  beforeEach(() => {
    const localStorage = new MemoryStorage();
    const sessionStorage = new MemoryStorage();
    (globalThis as { window: unknown }).window = {
      localStorage,
      sessionStorage,
      dispatchEvent: () => true,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    (globalThis as { localStorage: unknown }).localStorage = localStorage;
    clearMemoryInboxMessages();
    clearMemoryStudentClaims();
  });

  afterEach(() => {
    clearMemoryInboxMessages();
    clearMemoryStudentClaims();
    (globalThis as { window: unknown }).window = originalWindow;
    (globalThis as { localStorage: unknown }).localStorage = originalLocalStorage;
  });

  it("M-04: calculateMedalProgress nunca retorna NaN ou Infinity quando threshold === 0", () => {
    const profile = makeStudent({
      x1Wins: 2,
      tournamentPoints: 15,
      stats: [
        {
          game_id: "logica",
          mode: "torneio_semanal",
          plays: 2,
          wins: 1,
          best_score: 50,
          best_level: 2,
          flawless_wins: 0,
        },
      ],
      eventProgress: {
        ev_zero: {
          cycleKey: "2026-W49",
          matchesCount: 3,
          matchesByGame: {},
          xpEarned: 100,
          xpByGame: {},
          bestScoreByGame: {},
          bestLevelByGame: {},
          flawlessCount: 0,
          flawlessByGame: {},
          x1Wins: 0,
          maxCombo: 0,
          dailyCapDaysCount: 0,
          teamMatchesCount: 0,
          distinctGamesPlayed: [],
        },
      },
    });

    const zeroConditionMedals: MedalDefinition[] = [
      {
        id: "m_zero_lvl",
        title: "Nível Zero",
        description: "Teste",
        category: "nivel",
        rarity: "bronze",
        iconName: "Award",
        condition: { type: "player_level", threshold: 0 },
      },
      {
        id: "m_zero_match",
        title: "Partidas Zero",
        description: "Teste",
        category: "jogo_partidas",
        rarity: "prata",
        iconName: "Award",
        condition: { type: "game_match_count", gameId: "logica", threshold: 0 },
      },
      {
        id: "m_zero_flawless",
        title: "Perfeito Zero",
        description: "Teste",
        category: "jogo_perfeito",
        rarity: "ouro",
        iconName: "Award",
        condition: { type: "game_flawless", gameId: "logica", threshold: 0 },
      },
      {
        id: "m_zero_x1",
        title: "X1 Zero",
        description: "Teste",
        category: "x1_vitorias",
        rarity: "platina",
        iconName: "Award",
        condition: { type: "x1_wins_total", threshold: 0 },
      },
      {
        id: "m_zero_tour",
        title: "Torneio Zero",
        description: "Teste",
        category: "ranking",
        rarity: "diamante",
        iconName: "Award",
        condition: { type: "tournament_rank_mastery", threshold: 0 },
      },
      {
        id: "m_zero_event",
        title: "Evento Zero",
        description: "Teste",
        category: "evento",
        rarity: "heroi",
        iconName: "Award",
        eventId: "ev_zero",
        condition: { type: "event_custom" as MedalDefinition["condition"]["type"], threshold: 0 },
        eventRequirement: { type: "event_matches", threshold: 0 },
      },
    ];

    for (const medal of zeroConditionMedals) {
      const progress = calculateMedalProgress(medal, profile, profile.stats ?? []);
      assert.ok(Number.isFinite(progress.percent), `percent deve ser finito para ${medal.id}`);
      assert.ok(!Number.isNaN(progress.percent), `percent não pode ser NaN para ${medal.id}`);
      assert.ok(
        progress.percent >= 0 && progress.percent <= 100,
        `percent fora de 0..100 para ${medal.id}`,
      );
    }
  });

  it("B-02: getMedalRarityInfo aplica fallback seguro para raridades inválidas ou ausentes", () => {
    assert.deepEqual(getMedalRarityInfo("ouro"), RARITY_INFO.ouro);
    assert.deepEqual(getMedalRarityInfo("diamante"), RARITY_INFO.diamante);
    assert.deepEqual(getMedalRarityInfo("mitica_invalida"), RARITY_INFO.bronze);
    assert.deepEqual(getMedalRarityInfo(undefined), RARITY_INFO.bronze);
    assert.deepEqual(getMedalRarityInfo(null), RARITY_INFO.bronze);
    assert.deepEqual(getMedalRarityInfo("__proto__"), RARITY_INFO.bronze);
  });

  it("M-04: claimInboxReward usa o catálogo customizado do ADM ao compensar cosmético duplicado", () => {
    const customAuraPrice = 240;
    saveAdminConfig({
      ...DEFAULT_ADMIN_CONFIG,
      aurasCatalog: [
        {
          id: "aura_adm_custom_240",
          name: "Aura Exclusiva ADM",
          description: "Cosmético criado pelo ADM",
          kind: "pulsing",
          primaryColor: "#fbbf24",
          priceCoins: customAuraPrice,
          enabled: true,
        },
      ],
    });

    const msg = createInboxMessage({
      recipientId: "aluno_b7",
      sender: "adm",
      category: "recompensa_especial",
      title: "Premiação Cosmética",
      body: "Você ganhou uma aura especial!",
      rewards: [
        {
          id: "rew_cos_1",
          type: "cosmetic",
          cosmeticKind: "aura",
          cosmeticId: "aura_adm_custom_240",
          isSecret: false,
          claimed: false,
        },
      ],
    });

    const student = makeStudent({
      coins: 50,
      lifetimeCoins: 50,
      unlockedAuras: ["aura_adm_custom_240"],
    });

    const result = claimInboxReward(msg.id, student, { deferLocalCommit: true });
    assert.equal(result.success, true, result.error);
    const expectedComp = calculateDuplicateCosmeticCompensation(customAuraPrice);
    assert.equal(expectedComp, 120);
    assert.equal(result.profile.coins, 50 + expectedComp);
  });

  it("M-14: purchaseStoreCardPack rejeita pacotes com priceCoins <= 0 sem debitar moedas", () => {
    const student = makeStudent({ coins: 500 });
    const basePack = DEFAULT_CARD_PACKS[0];
    const zeroPricePack: CardPackDefinition = {
      ...basePack,
      id: "pack_zero",
      name: "Pacote Sem Preço",
      description: "Pacote inválido",
      priceCoins: 0,
      enabled: true,
      showInStore: true,
    };
    const negativePricePack: CardPackDefinition = {
      ...zeroPricePack,
      id: "pack_neg",
      priceCoins: -25,
    };

    const resZero = purchaseStoreCardPack(student, zeroPricePack, 1);
    assert.equal(resZero.ok, false);
    assert.equal(resZero.profile.coins, 500);

    const resNeg = purchaseStoreCardPack(student, negativePricePack, 1);
    assert.equal(resNeg.ok, false);
    assert.equal(resNeg.profile.coins, 500);
  });
});
