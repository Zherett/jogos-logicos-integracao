import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import { pickRarityWithFallback, type CardDefinition, type CardRarity } from "./cards-catalog.ts";
import { DEFAULT_ADMIN_CONFIG, saveAdminConfig } from "./game-codes.ts";
import { prunePlayerProfileArrays } from "./player-profile.ts";
import {
  claimCurrentPlayerDailyMission,
  claimCurrentPlayerDailyReward,
  deductPaidTournamentPoints,
  ensurePlayerSeasonAligned,
  executeActivitySeasonReset,
  getAuthoritativeDateKey,
  loadRegistry,
  saveRegistry,
  setAdminUnlockedSession,
  setCachedAdminPlayFabTicket,
  clearCachedAdminPlayFabTicket,
  type PlayerProfile,
  type StoredAccount,
} from "./playfab.ts";
import {
  loadLocalPromoCodes,
  saveLocalPromoCodes,
  syncPromoCodesToPlayFab,
  type PromoCodeItem,
} from "./promo-codes.ts";
import { claimRankedMilestoneReward } from "./weekly-tournament.ts";

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null;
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

function makeStudentProfile(overrides: Partial<PlayerProfile> = {}): PlayerProfile {
  return {
    id: "PF_TEST_1",
    playfabId: "PF_TEST_1",
    nick: "AlunoTeste",
    nickNormalized: "alunoteste",
    full_name: "ALUNO T.",
    birthdate: "",
    school: "Raimundo Bezerra",
    grade: "6º ano",
    turma: "A",
    xp: 500,
    seasonXp: 500,
    level: 4,
    wins: 10,
    matchesPlayed: 15,
    distinctGamesPlayed: 4,
    badges: [],
    seasonId: 1,
    rankedSeasonId: 1,
    careerPoints: 200,
    pointsBalance: 120,
    pointsSpentTotal: 80,
    coins: 50,
    lifetimeCoins: 50,
    ...overrides,
  };
}

describe("Bloco 3 — Integridade da Economia, Temporadas, Promo Codes e Ranqueada", () => {
  const originalWindow = (globalThis as { window?: unknown }).window;
  const originalFetch = globalThis.fetch;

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
  });

  afterEach(() => {
    clearCachedAdminPlayFabTicket();
    globalThis.fetch = originalFetch;
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window: unknown }).window = originalWindow;
    }
  });

  it("C-09: executeActivitySeasonReset zera pointsBalance sem converter em moedas, preserva stats/contadores/pioneiros e revoga medalhas comuns", () => {
    const profile = makeStudentProfile({
      careerPoints: 200,
      pointsBalance: 120,
      pointsSpentTotal: 80,
      coins: 50,
      lifetimeCoins: 50,
      xp: 800,
      seasonXp: 800,
      level: 4,
      wins: 14,
      matchesPlayed: 22,
      distinctGamesPlayed: 3,
      unlockedMedals: [
        { medalId: "lvl_2", unlockedAt: "2026-06-10T12:00:00.000Z" },
        { medalId: "beta_tester_bronze", unlockedAt: "2026-06-05T12:00:00.000Z" },
        { medalId: "custom_evento_coari", unlockedAt: "2026-07-01T12:00:00.000Z" },
      ],
    });
    const reg: Record<string, StoredAccount> = {
      alunoteste: {
        profile,
        passwordHash: "hash",
        unlocked: ["logica"],
        stats: [
          {
            game_id: "logica",
            mode: "solo",
            plays: 22,
            wins: 14,
            best_score: 420,
            best_level: 3,
            flawless_wins: 5,
          },
        ],
        updatedAt: new Date().toISOString(),
      },
    };
    saveRegistry(reg);
    saveAdminConfig({ ...DEFAULT_ADMIN_CONFIG, activitySeasonId: 1, seasonId: 1 });

    const nextCfg = executeActivitySeasonReset({ isBetaEnd: false, newSeasonName: "Temporada 2" });
    const afterAcc = loadRegistry().alunoteste;
    const after = afterAcc.profile;

    // Saldo de pontos zerado SEM conversão em moedas
    assert.equal(after.pointsBalance, 0);
    assert.equal(after.pointsSpentTotal, 80);
    assert.equal(after.coins, 50);
    assert.equal(after.careerPoints, 200);

    // XP e Nível zerados
    assert.equal(after.xp, 0);
    assert.equal(after.seasonXp, 0);
    assert.equal(after.level, 1);

    // Estatísticas por jogo e contadores gerais mantidos
    assert.equal(afterAcc.stats.length, 1);
    assert.equal(afterAcc.stats[0].plays, 22);
    assert.equal(after.wins, 14);
    assert.equal(after.matchesPlayed, 22);
    assert.equal(after.distinctGamesPlayed, 3);

    // Medalha comum revogada; especial + customizada preservadas
    const medalIds = (after.unlockedMedals ?? []).map((m) => m.medalId);
    assert.equal(medalIds.includes("lvl_2"), false);
    assert.equal(medalIds.includes("beta_tester_bronze"), true);
    assert.equal(medalIds.includes("custom_evento_coari"), true);

    // Pioneiro da medalha comum revogada foi persistido permanentemente na config
    assert.equal(nextCfg.persistedMedalPioneers?.["lvl_2"]?.studentId, profile.id);

    // Baseline de temporada gravado para evitar re-desbloqueio fantasma
    assert.equal(after.seasonMedalBaseline?.matchesPlayed, 22);
    assert.equal(after.seasonMedalBaseline?.byGame?.["logica"]?.plays, 22);
  });

  it("C-10: deductPaidTournamentPoints até 0 não sofre estorno para bestTournamentPoints no mesmo dia nem no dia seguinte", async () => {
    const todayKey = getAuthoritativeDateKey();
    const profile = makeStudentProfile({
      tournamentPoints: 5,
      bestTournamentPoints: 95,
      dailyTournamentEntries: 10,
      dailyXpDate: todayKey,
      rankedSeasonId: 1,
    });
    saveRegistry({
      alunoteste: {
        profile,
        passwordHash: "hash",
        unlocked: ["logica"],
        stats: [],
        updatedAt: new Date().toISOString(),
      },
    });
    const cfg = { ...DEFAULT_ADMIN_CONFIG, rankedSeasonId: 1 };
    saveAdminConfig(cfg);

    const res = await deductPaidTournamentPoints("alunoteste", 5);
    assert.equal(res.ok, true);
    assert.equal(res.newPoints, 0);

    // Mesmo dia (antes da 11ª partida concluir, dailyTournamentEntries === 10)
    const accSameDay = loadRegistry().alunoteste;
    assert.equal(accSameDay.profile.tournamentPointsSpentSeason, 5);
    const alignedSameDay = ensurePlayerSeasonAligned(accSameDay, cfg);
    assert.equal(alignedSameDay.profile.tournamentPoints, 0);

    // Dia seguinte (dailyXpDate virou, dailyTournamentEntries resetou para 0)
    alignedSameDay.profile.dailyXpDate = "2020-01-01";
    const alignedNextDay = ensurePlayerSeasonAligned(alignedSameDay, cfg);
    assert.equal(alignedNextDay.profile.dailyTournamentEntries, 0);
    assert.equal(alignedNextDay.profile.tournamentPoints, 0);
  });

  it("C-10: CloudScript RecordRankedMatch bloqueia partida sem acertos/pontos e aplica piso 1 quando há participação", () => {
    const stats = new Map<string, Record<string, number>>();
    const readOnly = new Map<string, Record<string, { Value: string }>>();
    const sandbox = {
      handlers: {} as Record<string, (args?: unknown) => unknown>,
      currentPlayerId: "STU_RNK",
      server: {
        GetTitleInternalData: () => ({ Data: {} }),
        GetUserInternalData: () => ({ Data: {} }),
        UpdateUserInternalData: () => ({}),
        GetUserReadOnlyData: (req: { PlayFabId: string }) => ({
          Data: readOnly.get(req.PlayFabId) ?? {},
        }),
        UpdateUserReadOnlyData: (req: { PlayFabId: string; Data: Record<string, string> }) => {
          const cur = readOnly.get(req.PlayFabId) ?? {};
          for (const [k, v] of Object.entries(req.Data)) cur[k] = { Value: v };
          readOnly.set(req.PlayFabId, cur);
          return {};
        },
        GetPlayerStatistics: (req: { PlayFabId: string }) => {
          const cur = stats.get(req.PlayFabId) ?? {};
          return {
            Statistics: Object.entries(cur).map(([StatisticName, Value]) => ({
              StatisticName,
              Value,
            })),
          };
        },
        UpdatePlayerStatistics: (req: {
          PlayFabId: string;
          Statistics: Array<{ StatisticName: string; Value: number }>;
        }) => {
          const cur = stats.get(req.PlayFabId) ?? {};
          for (const s of req.Statistics) cur[s.StatisticName] = s.Value;
          stats.set(req.PlayFabId, cur);
          return {};
        },
      },
    };
    const code = readFileSync(resolve(process.cwd(), "playfab/cloudscript.js"), "utf8");
    vm.runInNewContext(code, sandbox, { filename: "cloudscript.js" });

    // Exploit com 0 acertos e 0 score não deve ganhar pontos
    const zeroEffort = sandbox.handlers.RecordRankedMatch({
      seasonId: 1,
      gameId: "logica",
      correct: 0,
      wrong: 0,
      score: 0,
      pointsDelta: 30,
    }) as { ok: boolean; pointsDelta: number; tournamentPoints: number };
    assert.equal(zeroEffort.pointsDelta, 0);
    assert.equal(zeroEffort.tournamentPoints, 0);

    // Partida concluída com 12 erros e participação real recebe piso 1 (1..3 com evento)
    const floorRes = sandbox.handlers.RecordRankedMatch({
      seasonId: 1,
      gameId: "logica",
      correct: 2,
      wrong: 12,
      score: 20,
      pointsDelta: 1,
    }) as { ok: boolean; pointsDelta: number; tournamentPoints: number };
    assert.equal(floorRes.pointsDelta, 1);
    assert.equal(floorRes.tournamentPoints, 1);
  });

  it("A-13: claimRankedMilestoneReward bloqueia resgate se perfil ainda está em temporada anterior", () => {
    const staleProfile = makeStudentProfile({
      level: 5,
      rankedSeasonId: 1,
      tournamentPoints: 150,
      bestTournamentPoints: 150,
    });
    const res = claimRankedMilestoneReward({
      profile: staleProfile,
      rankId: "prata_1",
      seasonId: 2,
      reward: { type: "points", quantity: 20 },
      currentPoints: 150,
    });
    assert.equal(res.ok, false);
    assert.match(res.error ?? "", /temporada anterior/i);
  });

  it("A-14: pickRarityWithFallback invoca rng() exatamente 1 vez e trata NaN", () => {
    const dummyCard = (rarity: CardRarity): CardDefinition => ({
      id: `card_${rarity}`,
      name: `Carta ${rarity}`,
      description: "Teste",
      rarity,
      imageUrl: "",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    const availableByRarity = new Map<CardRarity, CardDefinition[]>([
      ["comum", [dummyCard("comum")]],
      ["rara", [dummyCard("rara")]],
    ]);
    const probs = { comum: 50, incomum: 0, rara: 50, epica: 0, lendaria: 0 };

    let calls = 0;
    const chosen = pickRarityWithFallback(
      probs,
      availableByRarity,
      () => {
        calls++;
        return 0.99;
      },
    );
    assert.equal(calls, 1);
    assert.equal(chosen, "rara");

    const nanFallback = pickRarityWithFallback(
      probs,
      availableByRarity,
      () => Number.NaN,
    );
    assert.equal(nanFallback, "comum");
  });

  it("M-12: prunePlayerProfileArrays mantém incremento de totalActiveDaysCount além de 91 dias de forma idempotente", () => {
    const dates: string[] = [];
    for (let i = 0; i < 95; i++) {
      const dt = new Date(Date.UTC(2026, 7, 1 + i));
      dates.push(dt.toISOString().slice(0, 10));
    }
    const prof = prunePlayerProfileArrays(
      {
        activeDates: dates,
        totalActiveDaysCount: 0,
        claimedInboxRewardIds: ["old_msg", "kept_msg"],
        claimedInboxRewardTimestamps: {
          old_msg: "2026-01-01T00:00:00.000Z",
          kept_msg: "2026-11-01T00:00:00.000Z",
        },
      },
      { maxActiveDatesDays: 90, todayKey: dates[dates.length - 1], maxClaimedIds: 50 },
    );
    assert.equal(prof.totalActiveDaysCount, 95);
    assert.equal(prof.activeDates.length, 91);

    // Simula adição de +1 dia novo em um perfil já podado (91 datas + 1 nova = 92)
    const nextDay = "2026-11-04";
    const profNext = prunePlayerProfileArrays(
      {
        ...prof,
        activeDates: [...prof.activeDates, nextDay],
      },
      { maxActiveDatesDays: 90, todayKey: nextDay, maxClaimedIds: 50 },
    );
    assert.equal(profNext.totalActiveDaysCount, 96);

    // Chamada idempotente sem novos dias não infla contador
    const profRepeat = prunePlayerProfileArrays(profNext, {
      maxActiveDatesDays: 90,
      todayKey: nextDay,
      maxClaimedIds: 50,
    });
    assert.equal(profRepeat.totalActiveDaysCount, 96);
  });

  it("C-08: syncPromoCodesToPlayFab preserva lote local pendingCloudSync >15s e mantém códigos da nuvem", async () => {
    setAdminUnlockedSession(true);
    setCachedAdminPlayFabTicket("1B2E1517154B2D49-186F63-ADM", "josiney");

    const oldPendingLocal: PromoCodeItem = {
      id: "loc_1",
      code: "LOCA-2345",
      cleanCode: "LOCA2345",
      pattern: "padrao_5",
      batchName: "Lote Offline",
      status: "active",
      rewards: { xp: 10, points: 10 },
      createdAt: "2026-01-01T00:00:00.000Z", // > 15s atrás
      createdBy: "JOSINEY",
      pendingCloudSync: true,
    };
    const remoteCode: PromoCodeItem = {
      id: "rem_1",
      code: "REMO-6789",
      cleanCode: "REMO6789",
      pattern: "padrao_5",
      batchName: "Lote Nuvem",
      status: "active",
      rewards: { xp: 20, points: 20 },
      createdAt: "2026-11-01T00:00:00.000Z",
      createdBy: "QUEMUEL",
    };

    saveLocalPromoCodes([oldPendingLocal]);
    let uploadedCatalog: PromoCodeItem[] = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      if (url.endsWith("/Client/LoginWithPlayFab")) {
        return new Response(
          JSON.stringify({
            code: 200,
            data: {
              SessionTicket: "1B2E1517154B2D49-186F63-CANONICAL",
              PlayFabId: "1B2E1517154B2D49",
            },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith("/Client/ExecuteCloudScript")) {
        return new Response(
          JSON.stringify({ code: 200, data: { FunctionResult: { ok: false, error: "fallback" } } }),
          { status: 200 },
        );
      }
      if (url.endsWith("/Client/GetSharedGroupData")) {
        return new Response(
          JSON.stringify({
            code: 200,
            data: {
              Data: {
                promo_codes_catalog: { Value: JSON.stringify([remoteCode]) },
              },
            },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith("/Client/UpdateSharedGroupData")) {
        const data = body.Data as Record<string, string> | undefined;
        if (data?.promo_codes_catalog) {
          uploadedCatalog = JSON.parse(data.promo_codes_catalog) as PromoCodeItem[];
        }
        return new Response(JSON.stringify({ code: 200, data: {} }), { status: 200 });
      }
      return new Response(JSON.stringify({ code: 200, data: {} }), { status: 200 });
    }) as typeof fetch;

    const ok = await syncPromoCodesToPlayFab();
    assert.equal(ok, true);
    const localAfter = loadLocalPromoCodes();
    const localCodes = new Set(localAfter.map((c) => c.cleanCode));
    const uploadedCodes = new Set(uploadedCatalog.map((c) => c.cleanCode));

    assert.ok(uploadedCodes.has("LOCA2345"), "Lote local >15s com pendingCloudSync deve subir");
    assert.ok(uploadedCodes.has("REMO6789"), "Código da nuvem deve ser preservado no upload");
    assert.ok(localCodes.has("REMO6789"), "Local pós-sync não deve apagar códigos vindos da nuvem");
    assert.equal(localAfter.some((c) => c.pendingCloudSync), false);
  });

  it("A-05: resgates simultâneos de rotina e missão para o mesmo jogador são serializados por lock por playerId", async () => {
    const profile = makeStudentProfile({
      dailyXpDate: getAuthoritativeDateKey(),
    });
    saveRegistry({
      alunoteste: {
        profile,
        passwordHash: "hash",
        unlocked: ["logica"],
        stats: [],
        updatedAt: new Date().toISOString(),
      },
    });
    window.localStorage.setItem(
      "desafios-playfab-session-v1",
      JSON.stringify({
        playerId: "alunoteste",
        sessionTicket: "PF_TEST_1-186F63-TK",
        playfabId: "PF_TEST_1",
        ticketIssuedAt: Date.now(),
      }),
    );
    saveAdminConfig({
      ...DEFAULT_ADMIN_CONFIG,
      rolloutFlags: {
        enableDailyRoutineForStudents: true,
        enableCoinsWalletForStudents: true,
        enableDefaultAvatarForStudents: true,
        enableShopForStudents: true,
      },
    });

    let releaseGetTime!: () => void;
    const getTimeGate = new Promise<void>((r) => {
      releaseGetTime = r;
    });

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/Client/GetTime")) {
        await getTimeGate;
        return new Response(
          JSON.stringify({ code: 200, data: { Time: new Date().toISOString() } }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ code: 200, data: {} }), { status: 200 });
    }) as typeof fetch;

    const p1 = claimCurrentPlayerDailyReward();
    const p2 = claimCurrentPlayerDailyMission("dm_matches");

    releaseGetTime();
    const [r1, r2] = await Promise.all([p1, p2]);

    assert.equal(r1.ok, true);
    assert.equal(r2.ok, false);
    assert.match(r2.error ?? "", /andamento/i);
  });
});
